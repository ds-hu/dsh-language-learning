import { randomUUID } from 'node:crypto'
import { languageDisplayName, renderSystemPrompt } from '../shared/defaults.ts'
import type {
  CefrLevel,
  ExplanationLanguage,
  LanguageLearningConfig,
  PolishReportPayload,
  PolishResult,
  PolishTextPayload,
  PolishTone,
} from '../shared/types.ts'
import { validatePolishReportArgs, validatePolishTextArgs } from '../shared/validation.ts'
import {
  POLISH_TOOL_SCHEMAS,
  TOOL_SUBMIT_POLISH_REPORT,
  TOOL_SUBMIT_POLISHED_TEXT,
} from './polish-tools.ts'

export interface LlmTextBlock {
  type: 'text'
  text: string
}

export interface LlmToolCallBlock {
  type: 'tool-call'
  id: string
  name: string
  arguments: string
}

export type LlmContentBlock = LlmTextBlock | LlmToolCallBlock | { type: string; text?: string }

export type LlmStreamChunk =
  | { type: 'text-delta'; index: number; text: string }
  | { type: 'tool-call-delta'; index: number; id: string; name?: string; argumentsDelta: string }
  | { type: 'block-end'; index: number; block: LlmContentBlock }
  | {
    type: 'finish'
    reason:
      | { kind: 'stop' }
      | { kind: 'tool-calls' }
      | { kind: 'max-tokens' }
      | { kind: 'aborted'; failure: { code: string; message: string } }
      | { kind: 'error'; failure: { code: string; message: string } }
  }
  | { type: string }

export interface LlmMessageLike {
  readonly id: string
  readonly role: 'system' | 'user' | 'assistant' | 'tool'
  readonly content: readonly LlmContentBlock[]
  readonly source: Record<string, unknown>
  readonly toolCallId?: string
  readonly isError?: boolean
}

export interface LlmCallConfigLike {
  provider: string
  model: string
  reasoningEffort?: string
  temperature?: number
}

export interface PreparedCallLike {
  readonly config: LlmCallConfigLike
  stream(options: Record<string, unknown>): AsyncIterable<LlmStreamChunk>
}

export interface LlmServiceLike {
  prepareCall(config: LlmCallConfigLike, signal?: AbortSignal): Promise<PreparedCallLike>
}

export interface RunPolishLoopInput {
  llm: LlmServiceLike
  config: LanguageLearningConfig
  text: string
  provider: string
  model: string
  reasoningEffort?: string
  sourceLanguage?: string
  targetLanguage?: string
  targetLevel?: CefrLevel
  tone?: PolishTone
  explanationLanguage?: ExplanationLanguage
  signal?: AbortSignal
  onTextReady?: (payload: PolishTextPayload, fallbackFromPlainText?: boolean) => void
  onReportReady?: (payload: PolishReportPayload) => void
}

function makeMessage(
  role: LlmMessageLike['role'],
  content: readonly LlmContentBlock[],
  source: Record<string, unknown>,
  extra?: { toolCallId?: string; isError?: boolean },
): LlmMessageLike {
  return {
    id: randomUUID(),
    role,
    content,
    source,
    ...(extra ?? {}),
  }
}

function parseJsonSafe(raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch (error) {
    return { ok: false, error: `Invalid JSON arguments: ${error instanceof Error ? error.message : String(error)}` }
  }
}

interface AssembledTurn {
  blocks: LlmContentBlock[]
  finishKind: string
  failure?: { code: string; message: string }
}

async function collectTurn(stream: AsyncIterable<LlmStreamChunk>): Promise<AssembledTurn> {
  const byIndex = new Map<number, LlmContentBlock>()
  const textBuffers = new Map<number, string>()
  const toolBuffers = new Map<number, { id: string; name: string; args: string }>()
  let finishKind = 'stop'
  let failure: { code: string; message: string } | undefined

  for await (const chunk of stream) {
    if (chunk.type === 'text-delta' && 'text' in chunk && 'index' in chunk) {
      const idx = chunk.index
      textBuffers.set(idx, (textBuffers.get(idx) ?? '') + chunk.text)
    } else if (chunk.type === 'tool-call-delta' && 'id' in chunk && 'index' in chunk) {
      const idx = chunk.index
      const prev = toolBuffers.get(idx) ?? { id: chunk.id, name: '', args: '' }
      prev.id = chunk.id || prev.id
      if (chunk.name) prev.name += chunk.name
      prev.args += chunk.argumentsDelta
      toolBuffers.set(idx, prev)
    } else if (chunk.type === 'block-end' && 'block' in chunk && 'index' in chunk) {
      byIndex.set(chunk.index, chunk.block)
    } else if (chunk.type === 'finish' && 'reason' in chunk) {
      finishKind = chunk.reason.kind
      if ((chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') && 'failure' in chunk.reason) {
        failure = chunk.reason.failure
      }
    }
  }

  for (const [idx, text] of textBuffers) {
    if (!byIndex.has(idx) && text.length > 0) {
      byIndex.set(idx, { type: 'text', text })
    }
  }
  for (const [idx, tool] of toolBuffers) {
    if (!byIndex.has(idx) && tool.name.length > 0) {
      byIndex.set(idx, { type: 'tool-call', id: tool.id, name: tool.name, arguments: tool.args })
    }
  }

  const ordered = [...byIndex.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, block]) => block)

  return { blocks: ordered, finishKind, failure }
}

function extractPlainText(blocks: readonly LlmContentBlock[]): string {
  return blocks
    .filter((b): b is LlmTextBlock => b.type === 'text' && typeof b.text === 'string')
    .map(b => b.text)
    .join('\n')
    .trim()
}

export async function runPolishLoop(input: RunPolishLoopInput): Promise<PolishResult> {
  const tone = input.tone ?? input.config.defaultTone
  const explanationLanguage = input.explanationLanguage ?? input.config.explanationLanguage
  const sourceLanguage = input.sourceLanguage ?? input.config.sourceLanguage
  const targetLanguage = input.targetLanguage ?? input.config.targetLanguage
  const targetLevel = input.targetLevel ?? input.config.targetLevel

  const systemPrompt = renderSystemPrompt(input.config.systemPrompt, {
    sourceLanguage,
    targetLanguage: languageDisplayName(targetLanguage),
    targetLevel,
    tone,
    explanationLanguage,
    includeCefr: input.config.includeCefr,
    includeVocab: input.config.includeVocab,
  })

  const messages: LlmMessageLike[] = [
    makeMessage('system', [{ type: 'text', text: systemPrompt }], { kind: 'system-prompt' }),
    makeMessage('user', [{ type: 'text', text: input.text }], { kind: 'user' }),
  ]

  let textPayload: PolishTextPayload | undefined
  let reportPayload: PolishReportPayload | undefined
  let fallbackFromPlainText = false
  let nudged = false
  let lastPlainText = ''

  const maxSteps = Math.max(1, Math.min(8, input.config.maxToolSteps))

  for (let step = 0; step < maxSteps; step++) {
    input.signal?.throwIfAborted()

    const callConfig: LlmCallConfigLike = {
      provider: input.provider,
      model: input.model,
      temperature: 0.3,
      ...(input.reasoningEffort ? { reasoningEffort: input.reasoningEffort } : {}),
    }

    const prepared = await input.llm.prepareCall(callConfig, input.signal)
    const options: Record<string, unknown> = {
      ...prepared.config,
      messages,
      tools: POLISH_TOOL_SCHEMAS,
      signal: input.signal,
    }

    const turn = await collectTurn(prepared.stream(options))
    if (turn.finishKind === 'error' || turn.finishKind === 'aborted') {
      const code = turn.failure?.code ?? turn.finishKind.toUpperCase()
      const message = turn.failure?.message ?? 'Model call failed.'
      const err = new Error(message) as Error & { code?: string }
      err.code = code
      throw err
    }

    const plainText = extractPlainText(turn.blocks)
    if (plainText) lastPlainText = plainText

    const toolCalls = turn.blocks.filter(
      (b): b is LlmToolCallBlock => b.type === 'tool-call',
    )

    messages.push(
      makeMessage('assistant', turn.blocks, {
        kind: 'model',
        provider: prepared.config.provider,
        model: prepared.config.model,
      }),
    )

    if (toolCalls.length === 0) {
      if (!textPayload && !nudged && step + 1 < maxSteps) {
        nudged = true
        messages.push(
          makeMessage(
            'user',
            [
              {
                type: 'text',
                text: `Please call \`${TOOL_SUBMIT_POLISHED_TEXT}\` with the final translated or polished text instead of replying with plain prose.`,
              },
            ],
            { kind: 'user' },
          ),
        )
        continue
      }
      break
    }

    for (const call of toolCalls) {
      const parsed = parseJsonSafe(call.arguments)
      if (!parsed.ok) {
        messages.push(
          makeMessage('tool', [{ type: 'text', text: parsed.error }], { kind: 'tool', callId: call.id }, {
            toolCallId: call.id,
            isError: true,
          }),
        )
        continue
      }

      if (call.name === TOOL_SUBMIT_POLISHED_TEXT) {
        const validated = validatePolishTextArgs(parsed.value)
        if (!validated.ok) {
          messages.push(
            makeMessage('tool', [{ type: 'text', text: validated.error }], { kind: 'tool', callId: call.id }, {
              toolCallId: call.id,
              isError: true,
            }),
          )
          continue
        }
        textPayload = validated.value
        input.onTextReady?.(validated.value, false)
        messages.push(
          makeMessage(
            'tool',
            [{ type: 'text', text: JSON.stringify({ accepted: true }) }],
            { kind: 'tool', callId: call.id },
            { toolCallId: call.id, isError: false },
          ),
        )
      } else if (call.name === TOOL_SUBMIT_POLISH_REPORT) {
        const validated = validatePolishReportArgs(parsed.value)
        if (!validated.ok) {
          messages.push(
            makeMessage('tool', [{ type: 'text', text: validated.error }], { kind: 'tool', callId: call.id }, {
              toolCallId: call.id,
              isError: true,
            }),
          )
          continue
        }
        reportPayload = validated.value
        input.onReportReady?.(validated.value)
        messages.push(
          makeMessage(
            'tool',
            [{ type: 'text', text: JSON.stringify({ accepted: true }) }],
            { kind: 'tool', callId: call.id },
            { toolCallId: call.id, isError: false },
          ),
        )
      } else {
        messages.push(
          makeMessage(
            'tool',
            [{ type: 'text', text: `Unknown tool "${call.name}". Only ${TOOL_SUBMIT_POLISHED_TEXT} and ${TOOL_SUBMIT_POLISH_REPORT} are available.` }],
            { kind: 'tool', callId: call.id },
            { toolCallId: call.id, isError: true },
          ),
        )
      }
    }

    if (turn.finishKind !== 'tool-calls') {
      break
    }
  }

  if (!textPayload) {
    if (lastPlainText.length > 0) {
      fallbackFromPlainText = true
      textPayload = {
        polishedText: lastPlainText,
        summary: explanationLanguage === 'zh-CN'
          ? '模型未按工具格式返回，已直接提取文本。'
          : 'The model replied without calling the tool; extracted plain text.',
      }
      input.onTextReady?.(textPayload, true)
    } else {
      const err = new Error('Model did not return a polished result.') as Error & { code?: string }
      err.code = 'EMPTY_RESULT'
      throw err
    }
  }

  return {
    originalText: input.text,
    polishedText: textPayload.polishedText,
    summary: textPayload.summary,
    ...(textPayload.taskType ? { taskType: textPayload.taskType } : {}),
    ...(textPayload.detectedSourceLanguage ? { detectedSourceLanguage: textPayload.detectedSourceLanguage } : {}),
    ...(textPayload.detectedTone ? { detectedTone: textPayload.detectedTone } : {}),
    ...(textPayload.cefrBefore ? { cefrBefore: textPayload.cefrBefore } : {}),
    ...(textPayload.cefrAfter ? { cefrAfter: textPayload.cefrAfter } : {}),
    annotations: reportPayload?.annotations ?? [],
    vocabularyUpgrades: reportPayload?.vocabularyUpgrades ?? [],
    ...(reportPayload?.speakingTip ? { speakingTip: reportPayload.speakingTip } : {}),
    ...(fallbackFromPlainText ? { fallbackFromPlainText: true } : {}),
  }
}
