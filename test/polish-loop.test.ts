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

test('runPolishLoop emits polished text early and collects report annotations via 2-tool loop', async () => {
  const events: string[] = []
  let step = 0

  const result = await runPolishLoop({
    llm: {
      async prepareCall(cfg) {
        return {
          config: cfg,
          stream() {
            step += 1
            if (step === 1) {
              return streamFrom([
                {
                  type: 'block-end',
                  index: 0,
                  block: {
                    type: 'tool-call',
                    id: 'call-1',
                    name: 'submit_polished_text',
                    arguments: JSON.stringify({
                      polishedText: 'I strongly agree with your approach.',
                      summary: '用 strongly agree 替换中式表达。',
                      detectedTone: 'natural',
                      cefrBefore: 'B1',
                      cefrAfter: 'B2',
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
                        original: 'very agree',
                        revised: 'strongly agree',
                        category: 'naturalness',
                        severity: 'important',
                        explanation: 'agree 不能用 very 修饰，地道搭配是 strongly agree。',
                      },
                    ],
                    vocabularyUpgrades: [
                      { basic: 'idea', better: 'approach', note: '技术讨论中更精确。' },
                    ],
                    speakingTip: 'Stress "strongly" and "agree".',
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
    text: 'I am very agree with your idea.',
    provider: 'mock',
    model: 'mock-model',
    onTextReady: () => events.push('text_ready'),
    onReportReady: () => events.push('report_ready'),
  })

  assert.deepEqual(events, ['text_ready', 'report_ready'])
  assert.equal(result.polishedText, 'I strongly agree with your approach.')
  assert.equal(result.annotations.length, 1)
  assert.equal(result.vocabularyUpgrades.length, 1)
  assert.equal(result.cefrAfter, 'B2')
  assert.equal(result.fallbackFromPlainText, undefined)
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
