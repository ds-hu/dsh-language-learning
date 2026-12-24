import assert from 'node:assert/strict'
import test from 'node:test'
import { encodePcm16Wav } from '../src/client/audio.ts'
import {
  buildSsml,
  createAzureSpeechRunner,
  normalizePronunciationPayload,
  resolveSttRestUrl,
  resolveTokenUrl,
  resolveTtsRestUrl,
} from '../src/host/azure-speech.ts'

test('normalizePronunciationPayload maps scores, syllables, IPA phonemes, NBestPhonemes & prosody', () => {
  const res = normalizePronunciationPayload(
    [
      {
        DisplayText: 'Think clearly.',
        NBest: [
          {
            Display: 'Think clearly.',
            PronunciationAssessment: {
              PronScore: 81.4,
              AccuracyScore: 84.0,
              FluencyScore: 79.0,
              CompletenessScore: 100.0,
              ProsodyScore: 76.5,
            },
            Words: [
              {
                Word: 'Think',
                Offset: 1000000,
                Duration: 4200000,
                PronunciationAssessment: {
                  AccuracyScore: 68.0,
                  ErrorType: 'Mispronunciation',
                  Feedback: {
                    Prosody: {
                      Break: { ErrorTypes: ['UnexpectedBreak'], BreakLength: 3500000 },
                      Intonation: { ErrorTypes: ['None'], Monotone: { SyllablePitchDeltaConfidence: 0.25 } },
                    },
                  },
                },
                Syllables: [
                  {
                    Syllable: 'θɪŋk',
                    Grapheme: 'think',
                    Offset: 1000000,
                    Duration: 4200000,
                    PronunciationAssessment: { AccuracyScore: 68.0 },
                  },
                ],
                Phonemes: [
                  {
                    Phoneme: 'θ',
                    Offset: 1000000,
                    Duration: 1200000,
                    PronunciationAssessment: {
                      AccuracyScore: 42.0,
                      NBestPhonemes: [
                        { Phoneme: 's', Score: 78.0 },
                        { Phoneme: 'θ', Score: 42.0 },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    { referenceText: 'Think clearly.', language: 'en-US', durationMs: 1200, prosodyRequested: true },
  )

  assert.equal(res.isScripted, true)
  assert.equal(res.prosodySupported, true)
  assert.equal(res.pronScore, 81.4)
  assert.equal(res.completenessScore, 100)
  assert.equal(res.prosodyScore, 76.5)
  assert.equal(res.words[0]?.errorType, 'Mispronunciation')
  assert.equal(res.words[0]?.syllables[0]?.syllable, 'θɪŋk')
  assert.equal(res.words[0]?.phonemes[0]?.nbestPhonemes[0]?.phoneme, 's')
  assert.deepEqual(res.words[0]?.prosody?.breakErrors, ['UnexpectedBreak'])
})

test('URL resolvers & SSML builder handle standard regions, custom endpoints, and XML escaping', () => {
  assert.equal(
    resolveSttRestUrl('eastasia', '', 'en-US'),
    'https://eastasia.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US',
  )
  assert.equal(
    resolveTtsRestUrl('eastasia', ''),
    'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1',
  )
  assert.equal(
    resolveTokenUrl('eastasia', ''),
    'https://eastasia.api.cognitive.microsoft.com/sts/v1.0/issuetoken',
  )
  assert.equal(
    resolveTtsRestUrl('eastus', 'https://eastus.stt.speech.microsoft.com'),
    'https://eastus.tts.speech.microsoft.com/cognitiveservices/v1',
  )
  assert.equal(
    resolveSttRestUrl('southeastasia', 'https://southeastasia.api.cognitive.microsoft.com/', 'en-US'),
    'https://southeastasia.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US',
  )
  assert.equal(
    resolveTtsRestUrl('southeastasia', 'https://southeastasia.api.cognitive.microsoft.com/'),
    'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1',
  )
  assert.equal(
    resolveTokenUrl('southeastasia', 'https://southeastasia.api.cognitive.microsoft.com/'),
    'https://southeastasia.api.cognitive.microsoft.com/sts/v1.0/issuetoken',
  )
  assert.equal(
    resolveSttRestUrl('chinaeast2', '', 'zh-CN'),
    'https://chinaeast2.stt.speech.azure.cn/speech/recognition/conversation/cognitiveservices/v1?language=zh-CN',
  )
  assert.equal(
    resolveTtsRestUrl('chinaeast2', ''),
    'https://chinaeast2.tts.speech.azure.cn/cognitiveservices/v1',
  )
  assert.equal(
    resolveTokenUrl('chinaeast2', ''),
    'https://chinaeast2.api.cognitive.azure.cn/sts/v1.0/issuetoken',
  )

  const ssml = buildSsml('Use A & B <fast>.', 'en-US-JennyNeural', 'en-US', 1.25)
  assert.ok(ssml.includes('rate="+25%"'))
  assert.ok(ssml.includes('Use A &amp; B &lt;fast&gt;.'))
})

test('createAzureSpeechRunner handles transcribe, synthesize, and testConnection without manual Content-Length', async () => {
  const calls: string[] = []
  let testHeaders: Record<string, string> = {}
  const mockFetch = (async (url: string | URL, init?: RequestInit) => {
    const href = String(url)
    calls.push(href)
    if (href.includes('/issuetoken')) {
      testHeaders = Object.fromEntries(new Headers(init?.headers).entries())
      return new Response('mock-jwt', { status: 200 })
    }
    if (href.includes('/tts') || href.includes('.tts.speech.')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } })
    }
    return new Response(JSON.stringify({ DisplayText: 'Hello from Azure.' }), { status: 200 })
  }) as unknown as typeof fetch

  const runner = createAzureSpeechRunner(mockFetch)
  const wav = encodePcm16Wav(new Float32Array(1600), 16000)

  const testRes = await runner.testConnection({ subscriptionKey: 'k', region: 'eastus', endpoint: '' })
  assert.equal(testRes.ok, true)
  assert.equal(testHeaders['content-length'], undefined)

  const stt = await runner.transcribe({ wavBytes: wav, language: 'en-US', subscriptionKey: 'k', region: 'eastus', endpoint: '' })
  assert.equal(stt.transcript, 'Hello from Azure.')

  const audio = await runner.synthesize({
    text: 'Hello',
    voice: 'en-US-JennyNeural',
    language: 'en-US',
    rate: 1.0,
    subscriptionKey: 'k',
    region: 'eastus',
    endpoint: '',
  })
  assert.deepEqual([...audio], [1, 2, 3, 4])
  assert.equal(calls.length, 3)
})
