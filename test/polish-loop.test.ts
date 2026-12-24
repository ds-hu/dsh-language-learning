import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONFIG } from '../src/shared/defaults.ts'
import { runPolishLoop, type LlmStreamChunk } from '../src/host/polish-loop.ts'

function streamFrom(chunks: LlmStreamChunk[]): AsyncIterable<LlmStreamChunk> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const c of chunks) yield c
    },
  }
}

test('runPolishLoop renders translation prompt variables and preserves taskType via 2-tool loop', async () => {
  const events: string[] = []
  let capturedSystem = ''
  let step = 0

  const result = await runPolishLoop({
    llm: {
      async prepareCall(cfg) {
        return {
          config: cfg,
          stream(options) {
            // Enforce DSH dsh-llm's callConfigEquals invariant before adapter dispatch.
            assert.equal(options.provider, cfg.provider)
            assert.equal(options.model, cfg.model)
            assert.equal(options.reasoningEffort, cfg.reasoningEffort)
            assert.equal(options.temperature, cfg.temperature)
            step += 1
            if (step === 1) {
              const msgs = options.messages as Array<{ role: string; content: Array<{ text?: string }> }>
              capturedSystem = msgs[0]?.content[0]?.text ?? ''
              return streamFrom([
                {
                  type: 'block-end',
                  index: 0,
                  block: {
                    type: 'tool-call',
                    id: 'call-1',
                    name: 'submit_polished_text',
                    arguments: JSON.stringify({
                      polishedText: 'Could you help me check this pull request?',
                      summary: '将中文请求自然翻译为 B1 英语。',
                      taskType: 'translate',
                      detectedSourceLanguage: 'zh-CN',
                      detectedTone: 'natural',
                      cefrAfter: 'B1',
                    }),
                  },
                },
                { type: 'finish', reason: { kind: 'tool-calls' } },
              ])
            }
            return streamFrom([
              {
                type: 'block-end',
                index: 0,
                block: {
                  type: 'tool-call',
                  id: 'call-2',
                  name: 'submit_polish_report',
                  arguments: JSON.stringify({
                    annotations: [
                      {
                        original: '帮我看看这个 PR',
                        revised: 'Could you help me check this pull request?',
                        category: 'naturalness',
                        severity: 'minor',
                        explanation: '用 Could you 表达协作请求更礼貌自然。',
                      },
                    ],
                    vocabularyUpgrades: [
                      { basic: 'check', better: 'review', note: '代码评审中常用 review。' },
                    ],
                    speakingTip: 'Stress "check" and "pull request".',
                  }),
                },
              },
              { type: 'finish', reason: { kind: 'stop' } },
            ])
          },
        }
      },
    },
    config: DEFAULT_CONFIG,
    text: '帮我看看这个 PR',
    sourceLanguage: 'zh-CN',
    targetLanguage: 'en-US',
    targetLevel: 'B1',
    provider: 'mock',
    model: 'mock-model',
    onTextReady: () => events.push('text_ready'),
    onReportReady: () => events.push('report_ready'),
  })

  assert.ok(capturedSystem.includes('Chinese (Simplified)'))
  assert.ok(capturedSystem.includes('English (US)'))
  assert.ok(capturedSystem.includes('CEFR B1'))
  assert.deepEqual(events, ['text_ready', 'report_ready'])
  assert.equal(result.taskType, 'translate')
  assert.equal(result.detectedSourceLanguage, 'zh-CN')
  assert.equal(result.polishedText, 'Could you help me check this pull request?')
  assert.equal(result.cefrAfter, 'B1')
})

test('runPolishLoop nudges once and falls back cleanly if model skips tools', async () => {
  let calls = 0
  const result = await runPolishLoop({
    llm: {
      async prepareCall(cfg) {
        return {
          config: cfg,
          stream() {
            calls += 1
            return streamFrom([
              { type: 'block-end', index: 0, block: { type: 'text', text: 'This reads much better.' } },
              { type: 'finish', reason: { kind: 'stop' } },
            ])
          },
        }
      },
    },
    config: DEFAULT_CONFIG,
    text: 'This read more better.',
    provider: 'mock',
    model: 'mock-model',
  })

  assert.equal(calls, 2)
  assert.equal(result.polishedText, 'This reads much better.')
  assert.equal(result.fallbackFromPlainText, true)
})
