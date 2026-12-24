import assert from 'node:assert/strict'
import test from 'node:test'
import { encodePcm16Wav } from '../src/client/audio.ts'
import {
  createOpenPronounceAdapter,
  normalizeOpenPronounceResult,
} from '../src/host/providers/openpronounce.ts'

test('normalizeOpenPronounceResult maps scripted differences, extras, and reliability warning', () => {
  const res = normalizeOpenPronounceResult(
    {
      score: 62.4,
      scores: { total: 62.4, accuracy: 58.2, fluency: 71.0, prosodic: 66.5 },
      transcribe: 'Hello I am a developer',
      reliable: false,
      reasons: ['missing_words'],
      differences: {
        words: [
          { word: 'Hello', position: 0, start: 0.1, end: 0.4, mispronounced: false },
          { word: 'good', position: 1, start: 0.45, end: 0.45, missing: true },
          { word: 'designer', position: 2, start: 0.5, end: 1.1, mispronounced: true, expected: 'dɪzaɪnɚ', actual: 'vɛləpɚ', confidence: 0.89 },
        ],
        errors: [
          {
            word: 'designer',
            position: 2,
            expected: 'dɪzaɪnɚ',
            actual: 'vɛləpɚ',
            confidence: 0.89,
            phones: [{ expected: 'd', heard: 'v', confidence: 0.85, start: 0.5, end: 0.65 }],
          },
        ],
        extra: [{ heard: 'ə', start: 1.15, end: 1.25 }],
      },
    },
    { provider: 'openpronounce', referenceText: 'Hello good designer', language: 'en-US', durationMs: 1400 },
  )

  assert.equal(res.provider, 'openpronounce')
  assert.equal(res.isScripted, true)
  assert.equal(res.pronScore, 62.4)
  assert.equal(res.prosodyScore, 66.5)
  assert.equal(res.reliable, false)
  assert.deepEqual(res.unreliableReasons, ['missing_words'])
  assert.equal(res.completenessScore, 66.7)
  assert.equal(res.words.length, 4) // 3 ref words + 1 insertion
  assert.equal(res.words[1].errorType, 'Omission')
  assert.equal(res.words[2].errorType, 'Mispronunciation')
  assert.equal(res.words[2].expectedIpa, 'dɪzaɪnɚ')
  assert.equal(res.words[2].heardIpa, 'vɛləpɚ')
  assert.equal(res.words[2].phonemes[0].nbestPhonemes[0].phoneme, 'v')
  assert.equal(res.words[3].errorType, 'Insertion')
})

test('normalizeOpenPronounceResult handles free speech mode', () => {
  const res = normalizeOpenPronounceResult(
    {
      mode: 'free',
      score: 79.5,
      scores: { total: 79.5, accuracy: 81, fluency: 77, prosodic: 75 },
      transcribe: 'I think this works well',
      duration: 2.3,
      words: [
        { word: 'think', start: 0.2, end: 0.5, unclear: true, confidence: 0.62, expected: 'θɪŋk', heard: 'sɪŋk' },
        { word: 'works', start: 0.9, end: 1.3, unclear: false, confidence: 0.05 },
      ],
    },
    { provider: 'openpronounce-distilled', referenceText: '', language: 'en-US', durationMs: 2300 },
  )

  assert.equal(res.provider, 'openpronounce-distilled')
  assert.equal(res.isScripted, false)
  assert.equal(res.completenessScore, undefined)
  assert.equal(res.words[0].errorType, 'Mispronunciation')
  assert.equal(res.words[1].errorType, 'None')
})

test('createOpenPronounceAdapter routes HTTP free vs scripted endpoints and health check', async () => {
  const calls: Array<{ url: string; method: string }> = []
  const adapter = createOpenPronounceAdapter({
    id: 'openpronounce-distilled',
    baseUrl: 'http://127.0.0.1:8001',
    transport: 'http',
    cliPath: 'openpronounce',
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, method: init?.method ?? 'GET' })
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify({ status: 'ok', version: '1.1.0', model: 'wav2vec2-base-phones-en' }))
      }
      if (url.endsWith('/free')) {
        return new Response(JSON.stringify({
          mode: 'free',
          scores: { total: 82, accuracy: 84, fluency: 80 },
          transcribe: 'testing one two',
          words: [],
        }))
      }
      return new Response(JSON.stringify({
        scores: { total: 88, accuracy: 90, fluency: 86 },
        transcribe: 'hello world',
        differences: { words: [{ word: 'hello', position: 0 }] },
      }))
    },
  })

  const health = await adapter.testConnection()
  assert.equal(health.ok, true)
  assert.equal(health.version, '1.1.0')

  const wav = encodePcm16Wav(new Float32Array(1600), 16000)
  await adapter.assess({ wavBytes: wav, referenceText: '', language: 'en-US', enableProsody: true, phonemeAlphabet: 'IPA' })
  await adapter.assess({ wavBytes: wav, referenceText: 'hello world', language: 'en-US', enableProsody: true, phonemeAlphabet: 'IPA' })

  assert.deepEqual(calls.map(c => c.url), [
    'http://127.0.0.1:8001/health',
    'http://127.0.0.1:8001/free',
    'http://127.0.0.1:8001/pronunciation',
  ])
})
