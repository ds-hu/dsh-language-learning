import assert from 'node:assert/strict'
import test from 'node:test'
import { encodePcm16Wav } from '../src/client/audio.ts'
import {
  createPronunciadaAdapter,
  normalizePronunciadaResult,
} from '../src/host/providers/pronunciada.ts'

test('normalizePronunciadaResult maps 0..1 probabilities, syllables, phones, omissions, and insertions', () => {
  const res = normalizePronunciadaResult(
    {
      lang: 'en',
      text: 'It was a float',
      prob: 0.75,
      fluency: 0.86,
      completeness: 0.75,
      scores: { total: 0.76, accuracy: 0.78, fluency: 0.86, prosodic: 0.81 },
      words: [
        { text: 'It', score: 0.92, start: 0.1, end: 0.25 },
        { text: 'was', omitted: true, prob: 0.04, start: 0.26, end: 0.26 },
        {
          text: 'float',
          score: 0.34,
          mispronounced: true,
          start: 0.4,
          end: 0.9,
          syllables: [{ text: 'float', ipa: 'floʊt', score: 0.34, start: 0.4, end: 0.9 }],
          phones: [
            { ipa: 'f', score: 0.84, start: 0.4, end: 0.5 },
            { ipa: 'l', score: 0.26, start: 0.5, end: 0.6 },
          ],
        },
      ],
      insertions: [{ ipa: 'ə', start: 0.95, end: 1.05 }],
    },
    { referenceText: 'It was a float', language: 'en-US', durationMs: 1200 },
  )

  assert.equal(res.provider, 'pronunciada')
  assert.equal(res.isScripted, true)
  assert.equal(res.pronScore, 76)
  assert.equal(res.accuracyScore, 78)
  assert.equal(res.fluencyScore, 86)
  assert.equal(res.completenessScore, 75)
  assert.equal(res.prosodyScore, 81)
  assert.equal(res.words.length, 4)
  assert.equal(res.words[1].errorType, 'Omission')
  assert.equal(res.words[2].errorType, 'Mispronunciation')
  assert.equal(res.words[2].syllables.length, 1)
  assert.equal(res.words[2].phonemes.length, 2)
  assert.equal(res.words[2].phonemes[1].accuracyScore, 26)
  assert.deepEqual(res.words[2].phonemes[1].nbestPhonemes, [])
  assert.equal(res.words[3].errorType, 'Insertion')
})

test('createPronunciadaAdapter rejects empty referenceText and sends query params on /v1/score', async () => {
  let capturedUrl = ''
  const adapter = createPronunciadaAdapter({
    baseUrl: 'http://127.0.0.1:8765',
    transport: 'http',
    cliPath: 'pronunciada',
    strictness: 0.65,
    fetchImpl: async (input) => {
      capturedUrl = String(input)
      if (capturedUrl.endsWith('/healthz')) {
        return new Response(JSON.stringify({ status: 'ok', version: '1.4.1', azure_compat: false }))
      }
      return new Response(JSON.stringify({
        lang: 'en',
        text: 'hello world',
        prob: 0.95,
        fluency: 0.92,
        words: [{ text: 'hello', score: 0.95 }, { text: 'world', score: 0.94 }],
      }))
    },
  })

  const health = await adapter.testConnection()
  assert.equal(health.ok, true)
  assert.equal(health.version, '1.4.1')

  const wav = encodePcm16Wav(new Float32Array(1600), 16000)
  await assert.rejects(
    () => adapter.assess({ wavBytes: wav, referenceText: '', language: 'en-US', enableProsody: true, phonemeAlphabet: 'IPA' }),
    (err: Error & { code?: string }) => err.code === 'reference_required',
  )

  const result = await adapter.assess({
    wavBytes: wav,
    referenceText: 'hello world',
    language: 'en-US',
    enableProsody: true,
    phonemeAlphabet: 'IPA',
  })
  assert.equal(result.pronScore, 95)
  const parsed = new URL(capturedUrl)
  assert.equal(parsed.pathname, '/v1/score')
  assert.equal(parsed.searchParams.get('text'), 'hello world')
  assert.equal(parsed.searchParams.get('lang'), 'en')
  assert.equal(parsed.searchParams.get('strictness'), '0.65')
})
