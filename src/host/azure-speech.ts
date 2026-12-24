import type {
  PhonemeAlphabet,
  PhonemeAssessment,
  PronunciationResult,
  ProsodyFeedback,
  SyllableAssessment,
  WordAssessment,
  WordErrorType,
} from '../shared/types.ts'
import { clampScore, escapeXml } from '../shared/validation.ts'

export interface WavMetadata {
  sampleRate: number
  channels: number
  bitsPerSample: number
  pcmBytes: Uint8Array
  durationMs: number
}

export interface AssessAudioParams {
  wavBytes: Uint8Array
  referenceText: string
  language: string
  enableProsody: boolean
  phonemeAlphabet: PhonemeAlphabet
  subscriptionKey: string
  region: string
  endpoint: string
  signal?: AbortSignal
}

export interface TranscribeParams {
  wavBytes: Uint8Array
  language: string
  subscriptionKey: string
  region: string
  endpoint: string
  signal?: AbortSignal
}

export interface SynthesizeParams {
  text: string
  voice: string
  language: string
  rate: number
  subscriptionKey: string
  region: string
  endpoint: string
  signal?: AbortSignal
}

export interface ConnectionTestParams {
  subscriptionKey: string
  region: string
  endpoint: string
  signal?: AbortSignal
}

export interface RawAzureJsonResult {
  DisplayText?: string
  Offset?: number
  Duration?: number
  NBest?: Array<{
    Display?: string
    Lexical?: string
    Confidence?: number
    PronScore?: number
    AccuracyScore?: number
    FluencyScore?: number
    CompletenessScore?: number
    ProsodyScore?: number
    PronunciationAssessment?: {
      AccuracyScore?: number
      FluencyScore?: number
      CompletenessScore?: number
      ProsodyScore?: number
      PronScore?: number
    }
    Words?: Array<{
      Word?: string
      Offset?: number
      Duration?: number
      PronunciationAssessment?: {
        AccuracyScore?: number
        ErrorType?: string
        Feedback?: {
          Prosody?: {
            Break?: {
              ErrorTypes?: string[]
              BreakLength?: number
            }
            Intonation?: {
              ErrorTypes?: string[]
              Monotone?: {
                SyllablePitchDeltaConfidence?: number
              }
            }
          }
        }
      }
      Syllables?: Array<{
        Syllable?: string
        Grapheme?: string
        Offset?: number
        Duration?: number
        PronunciationAssessment?: { AccuracyScore?: number }
      }>
      Phonemes?: Array<{
        Phoneme?: string
        Offset?: number
        Duration?: number
        PronunciationAssessment?: {
          AccuracyScore?: number
          NBestPhonemes?: Array<{ Phoneme?: string; Score?: number }>
        }
      }>
    }>
  }>
}

export class AzureSpeechError extends Error {
  readonly code: string
  readonly status?: number

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.name = 'AzureSpeechError'
    this.code = code
    this.status = status
  }
}

/**
 * Parse a standard RIFF PCM WAV container and return raw PCM payload plus duration.
 * Handles extra metadata chunks (LIST/JUNK/etc.) before `data`.
 */
export function parseWav(wavBytes: Uint8Array): WavMetadata {
  if (wavBytes.byteLength < 44) {
    throw new AzureSpeechError('invalid_wav', 'Audio buffer is too small to be a valid WAV file.')
  }
  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength)
  const tag = (offset: number): string =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    )

  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
    throw new AzureSpeechError('invalid_wav', 'Audio must be a RIFF/WAVE file.')
  }

  let offset = 12
  let sampleRate = 0
  let channels = 0
  let bitsPerSample = 0
  let audioFormat = 0
  let pcmStart = -1
  let pcmSize = 0

  while (offset + 8 <= wavBytes.byteLength) {
    const chunkId = tag(offset)
    const chunkSize = view.getUint32(offset + 4, true)
    const bodyStart = offset + 8
    if (chunkId === 'fmt ' && chunkSize >= 16 && bodyStart + 16 <= wavBytes.byteLength) {
      audioFormat = view.getUint16(bodyStart, true)
      channels = view.getUint16(bodyStart + 2, true)
      sampleRate = view.getUint32(bodyStart + 4, true)
      bitsPerSample = view.getUint16(bodyStart + 14, true)
    } else if (chunkId === 'data') {
      pcmStart = bodyStart
      pcmSize = Math.min(chunkSize, wavBytes.byteLength - bodyStart)
      break
    }
    offset = bodyStart + chunkSize + (chunkSize % 2)
  }

  if (audioFormat !== 1) {
    throw new AzureSpeechError('invalid_wav', 'WAV audio must use uncompressed PCM encoding.')
  }
  if (channels !== 1 || bitsPerSample !== 16 || (sampleRate !== 16000 && sampleRate !== 8000)) {
    throw new AzureSpeechError(
      'invalid_wav',
      `Unsupported WAV format (${sampleRate} Hz, ${bitsPerSample}-bit, ${channels}ch). Expected 16 kHz mono 16-bit PCM.`,
    )
  }
  if (pcmStart < 0 || pcmSize <= 0) {
    throw new AzureSpeechError('invalid_wav', 'WAV file contains no audio data chunk.')
  }

  const pcmBytes = wavBytes.subarray(pcmStart, pcmStart + pcmSize)
  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8)
  const durationMs = Math.round((pcmSize / bytesPerSecond) * 1000)
  return { sampleRate, channels, bitsPerSample, pcmBytes, durationMs }
}

const KNOWN_ERROR_TYPES = new Set<WordErrorType>([
  'None',
  'Omission',
  'Insertion',
  'Mispronunciation',
  'UnexpectedBreak',
  'MissingBreak',
  'Monotone',
])

function toMs(ticks100ns: number | undefined): number {
  if (typeof ticks100ns !== 'number' || !Number.isFinite(ticks100ns)) return 0
  return Math.max(0, Math.round(ticks100ns / 10_000))
}

function normalizeErrorType(raw: string | undefined): WordErrorType {
  if (raw && KNOWN_ERROR_TYPES.has(raw as WordErrorType)) return raw as WordErrorType
  return 'None'
}

export function normalizePronunciationPayload(
  payloads: readonly RawAzureJsonResult[],
  meta: { referenceText: string; language: string; durationMs: number; prosodyRequested: boolean },
): PronunciationResult {
  const transcriptParts: string[] = []
  const words: WordAssessment[] = []
  let weightSum = 0
  let accuracyWeighted = 0
  let fluencyWeighted = 0
  let completenessWeighted = 0
  let hasCompleteness = false
  let prosodyWeighted = 0
  let hasProsody = false
  let pronWeighted = 0

  for (const payload of payloads) {
    const best = payload.NBest?.[0]
    if (!best) continue
    const text = (best.Display ?? payload.DisplayText ?? '').trim()
    if (text) transcriptParts.push(text)

    const assessment = best.PronunciationAssessment ?? best
    const segWords = best.Words ?? []
    const weight = Math.max(1, segWords.length)
    weightSum += weight

    accuracyWeighted += clampScore(assessment.AccuracyScore) * weight
    fluencyWeighted += clampScore(assessment.FluencyScore) * weight
    if (typeof assessment.CompletenessScore === 'number' && Number.isFinite(assessment.CompletenessScore)) {
      completenessWeighted += clampScore(assessment.CompletenessScore) * weight
      hasCompleteness = true
    }
    if (typeof assessment.ProsodyScore === 'number' && Number.isFinite(assessment.ProsodyScore)) {
      prosodyWeighted += clampScore(assessment.ProsodyScore) * weight
      hasProsody = true
    }
    const segPron = typeof assessment.PronScore === 'number'
      ? clampScore(assessment.PronScore)
      : clampScore(assessment.AccuracyScore)
    pronWeighted += segPron * weight

    for (const w of segWords) {
      const wpa = w.PronunciationAssessment
      const rawProsody = wpa?.Feedback?.Prosody
      let prosody: ProsodyFeedback | undefined
      if (rawProsody) {
        const breakErrors = (rawProsody.Break?.ErrorTypes ?? []).filter(e => e && e !== 'None')
        const intonationErrors = (rawProsody.Intonation?.ErrorTypes ?? []).filter(e => e && e !== 'None')
        const breakLengthMs = typeof rawProsody.Break?.BreakLength === 'number'
          ? toMs(rawProsody.Break.BreakLength)
          : undefined
        const monotoneConfidence = typeof rawProsody.Intonation?.Monotone?.SyllablePitchDeltaConfidence === 'number'
          ? Math.round(rawProsody.Intonation.Monotone.SyllablePitchDeltaConfidence * 100) / 100
          : undefined
        if (breakErrors.length > 0 || intonationErrors.length > 0 || breakLengthMs !== undefined || monotoneConfidence !== undefined) {
          prosody = {
            breakErrors,
            intonationErrors,
            ...(breakLengthMs !== undefined ? { breakLengthMs } : {}),
            ...(monotoneConfidence !== undefined ? { monotoneConfidence } : {}),
          }
        }
      }

      const syllables: SyllableAssessment[] = (w.Syllables ?? []).map(s => ({
        syllable: s.Syllable ?? '',
        grapheme: s.Grapheme ?? '',
        accuracyScore: clampScore(s.PronunciationAssessment?.AccuracyScore),
        offsetMs: toMs(s.Offset),
        durationMs: toMs(s.Duration),
      }))

      const phonemes: PhonemeAssessment[] = (w.Phonemes ?? []).map(p => ({
        phoneme: p.Phoneme ?? '',
        accuracyScore: clampScore(p.PronunciationAssessment?.AccuracyScore),
        offsetMs: toMs(p.Offset),
        durationMs: toMs(p.Duration),
        nbestPhonemes: (p.PronunciationAssessment?.NBestPhonemes ?? [])
          .filter(nb => typeof nb.Phoneme === 'string' && nb.Phoneme.length > 0)
          .slice(0, 5)
          .map(nb => ({
            phoneme: nb.Phoneme!,
            score: clampScore(nb.Score),
          })),
      }))

      words.push({
        word: w.Word ?? '',
        accuracyScore: clampScore(wpa?.AccuracyScore),
        errorType: normalizeErrorType(wpa?.ErrorType),
        offsetMs: toMs(w.Offset),
        durationMs: toMs(w.Duration),
        syllables,
        phonemes,
        ...(prosody ? { prosody } : {}),
      })
    }
  }

  const denom = Math.max(1, weightSum)
  const isScripted = meta.referenceText.trim().length > 0
  return {
    transcript: transcriptParts.join(' ').trim(),
    referenceText: meta.referenceText.trim(),
    language: meta.language,
    isScripted,
    prosodySupported: meta.prosodyRequested && hasProsody,
    pronScore: Math.round((pronWeighted / denom) * 10) / 10,
    accuracyScore: Math.round((accuracyWeighted / denom) * 10) / 10,
    fluencyScore: Math.round((fluencyWeighted / denom) * 10) / 10,
    ...(hasCompleteness && isScripted ? { completenessScore: Math.round((completenessWeighted / denom) * 10) / 10 } : {}),
    ...(hasProsody ? { prosodyScore: Math.round((prosodyWeighted / denom) * 10) / 10 } : {}),
    words,
    durationMs: meta.durationMs,
    assessedAt: Date.now(),
  }
}

export function buildSsml(text: string, voice: string, language: string, rate: number): string {
  const safeRate = Math.min(2.0, Math.max(0.5, Number.isFinite(rate) ? rate : 1.0))
  const ratePercent = Math.round((safeRate - 1) * 100)
  const rateAttr = ratePercent >= 0 ? `+${ratePercent}%` : `${ratePercent}%`
  return [
    `<speak version="1.0" xml:lang="${escapeXml(language)}">`,
    `<voice name="${escapeXml(voice)}">`,
    `<prosody rate="${rateAttr}">${escapeXml(text)}</prosody>`,
    `</voice>`,
    `</speak>`,
  ].join('')
}

function defaultCloudDomain(region: string): 'microsoft.com' | 'azure.cn' {
  return region.trim().toLowerCase().startsWith('china') ? 'azure.cn' : 'microsoft.com'
}

export function parseRegionalCognitiveEndpoint(
  endpoint: string,
): { region: string; domain: 'microsoft.com' | 'azure.cn' } | null {
  const clean = endpoint.trim().replace(/\/+$/, '')
  const match = clean.match(/^https:\/\/([a-z0-9-]+)\.(?:api\.cognitive|stt\.speech|tts\.speech)\.(microsoft\.com|azure\.cn)$/i)
  if (!match || !match[1] || !match[2]) return null
  return {
    region: match[1].toLowerCase(),
    domain: match[2].toLowerCase() === 'azure.cn' ? 'azure.cn' : 'microsoft.com',
  }
}

export function resolveSttRestUrl(region: string, endpoint: string, language: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, '')
  const regional = trimmed ? parseRegionalCognitiveEndpoint(trimmed) : null
  const base = regional
    ? `https://${regional.region}.stt.speech.${regional.domain}`
    : trimmed || `https://${region}.stt.speech.${defaultCloudDomain(region)}`
  return `${base}/speech/recognition/conversation/cognitiveservices/v1?language=${encodeURIComponent(language)}`
}

export function resolveTtsRestUrl(region: string, endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, '')
  if (trimmed) {
    const regional = parseRegionalCognitiveEndpoint(trimmed)
    if (regional) {
      return `https://${regional.region}.tts.speech.${regional.domain}/cognitiveservices/v1`
    }
    return `${trimmed}/tts/cognitiveservices/v1`
  }
  return `https://${region}.tts.speech.${defaultCloudDomain(region)}/cognitiveservices/v1`
}

export function resolveTokenUrl(region: string, endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, '')
  if (trimmed) {
    const regional = parseRegionalCognitiveEndpoint(trimmed)
    if (regional) {
      return `https://${regional.region}.api.cognitive.${regional.domain}/sts/v1.0/issuetoken`
    }
    return `${trimmed}/sts/v1.0/issuetoken`
  }
  return `https://${region}.api.cognitive.${defaultCloudDomain(region)}/sts/v1.0/issuetoken`
}

export interface AzureSpeechRunner {
  assess(params: AssessAudioParams): Promise<PronunciationResult>
  transcribe(params: TranscribeParams): Promise<{ transcript: string; durationMs: number }>
  synthesize(params: SynthesizeParams): Promise<Uint8Array>
  testConnection(params: ConnectionTestParams): Promise<{ ok: true; latencyMs: number }>
}

function isProsodyUnsupportedError(message: string): boolean {
  const lower = message.toLowerCase()
  return lower.includes('prosody') && (
    lower.includes('not support')
    || lower.includes('unsupported')
    || lower.includes('invalid')
  )
}

async function runSdkAssessmentOnce(
  params: AssessAudioParams,
  wav: WavMetadata,
  enableProsody: boolean,
): Promise<RawAzureJsonResult[]> {
  const sdk = await import('microsoft-cognitiveservices-speech-sdk')
  const trimmedEndpoint = params.endpoint.trim().replace(/\/+$/, '')
  const regional = trimmedEndpoint ? parseRegionalCognitiveEndpoint(trimmedEndpoint) : null
  const speechConfig = trimmedEndpoint && !regional
    ? sdk.SpeechConfig.fromEndpoint(new URL(trimmedEndpoint), params.subscriptionKey)
    : sdk.SpeechConfig.fromSubscription(params.subscriptionKey, regional?.region ?? params.region)
  speechConfig.speechRecognitionLanguage = params.language

  const format = sdk.AudioStreamFormat.getWaveFormatPCM(wav.sampleRate, wav.bitsPerSample, wav.channels)
  const pushStream = sdk.AudioInputStream.createPushStream(format)
  const audioConfig = sdk.AudioConfig.fromStreamInput(pushStream)
  const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig)

  const refText = params.referenceText.trim()
  const paConfig = new sdk.PronunciationAssessmentConfig(
    refText,
    sdk.PronunciationAssessmentGradingSystem.HundredMark,
    sdk.PronunciationAssessmentGranularity.Phoneme,
    refText.length > 0,
  )
  paConfig.phonemeAlphabet = params.phonemeAlphabet
  paConfig.nbestPhonemeCount = 5
  paConfig.enableProsodyAssessment = enableProsody
  paConfig.applyTo(recognizer)

  const arrayBuffer = wav.pcmBytes.buffer.slice(
    wav.pcmBytes.byteOffset,
    wav.pcmBytes.byteOffset + wav.pcmBytes.byteLength,
  ) as ArrayBuffer

  const parseJson = (jsonText: string): RawAzureJsonResult | undefined => {
    if (!jsonText) return undefined
    try {
      return JSON.parse(jsonText) as RawAzureJsonResult
    } catch {
      return undefined
    }
  }

  return await new Promise<RawAzureJsonResult[]>((resolve, reject) => {
    let settled = false
    const results: RawAzureJsonResult[] = []

    const finish = (err?: Error): void => {
      if (settled) return
      settled = true
      params.signal?.removeEventListener('abort', onAbort)
      try {
        recognizer.close()
      } catch {
        // Ignore SDK close errors during teardown.
      }
      if (err) reject(err)
      else resolve(results)
    }

    const onAbort = (): void => {
      finish(new AzureSpeechError('cancelled', 'Pronunciation assessment cancelled.'))
    }
    if (params.signal?.aborted) {
      onAbort()
      return
    }
    params.signal?.addEventListener('abort', onAbort, { once: true })

    // Use continuous recognition for recordings longer than 25s so Azure does not truncate at ~30s.
    if (wav.durationMs > 25_000) {
      recognizer.recognized = (_s, event) => {
        if (event.result.reason === sdk.ResultReason.RecognizedSpeech) {
          const parsed = parseJson(event.result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult))
          if (parsed) results.push(parsed)
        }
      }
      recognizer.canceled = (_s, event) => {
        if (event.reason === sdk.CancellationReason.Error) {
          finish(new AzureSpeechError('azure_error', event.errorDetails || 'Azure Speech canceled with error.'))
        } else {
          finish()
        }
      }
      recognizer.sessionStopped = () => {
        recognizer.stopContinuousRecognitionAsync(
          () => finish(),
          () => finish(),
        )
      }
      recognizer.startContinuousRecognitionAsync(
        () => {
          pushStream.write(arrayBuffer)
          pushStream.close()
        },
        err => finish(new AzureSpeechError('azure_error', String(err))),
      )
    } else {
      recognizer.recognizeOnceAsync(
        (result) => {
          if (result.reason === sdk.ResultReason.RecognizedSpeech) {
            const parsed = parseJson(result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult))
            if (parsed) results.push(parsed)
            finish()
          } else if (result.reason === sdk.ResultReason.NoMatch) {
            finish(new AzureSpeechError('no_match', 'No recognizable speech detected in the recording.'))
          } else {
            const details = sdk.CancellationDetails.fromResult(result)
            finish(new AzureSpeechError('azure_error', details.errorDetails || 'Azure Speech assessment failed.'))
          }
        },
        err => finish(new AzureSpeechError('azure_error', String(err))),
      )
      pushStream.write(arrayBuffer)
      pushStream.close()
    }
  })
}

export function createAzureSpeechRunner(fetchImpl: typeof fetch = fetch): AzureSpeechRunner {
  return {
    async assess(params) {
      const wav = parseWav(params.wavBytes)
      const tryProsody = params.enableProsody
      let payloads: RawAzureJsonResult[]
      let prosodyUsed = tryProsody

      try {
        payloads = await runSdkAssessmentOnce(params, wav, tryProsody)
      } catch (error) {
        if (tryProsody && error instanceof AzureSpeechError && isProsodyUnsupportedError(error.message)) {
          prosodyUsed = false
          payloads = await runSdkAssessmentOnce(params, wav, false)
        } else {
          throw error
        }
      }

      const normalized = normalizePronunciationPayload(payloads, {
        referenceText: params.referenceText,
        language: params.language,
        durationMs: wav.durationMs,
        prosodyRequested: prosodyUsed,
      })

      if (!normalized.transcript && normalized.words.length === 0) {
        throw new AzureSpeechError('no_match', 'No recognizable speech detected in the recording.')
      }
      return normalized
    },

    async transcribe(params) {
      const wav = parseWav(params.wavBytes)
      const url = resolveSttRestUrl(params.region, params.endpoint, params.language)
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': params.subscriptionKey,
          'Content-Type': `audio/wav; codecs=audio/pcm; samplerate=${wav.sampleRate}`,
          Accept: 'application/json',
        },
        body: params.wavBytes as unknown as BodyInit,
        signal: params.signal,
      })
      if (!response.ok) {
        const body = await response.text().catch(() => '')
        throw new AzureSpeechError(
          response.status === 401 || response.status === 403 ? 'azure_auth' : 'azure_error',
          `Azure STT failed (${response.status}): ${body.slice(0, 200)}`,
          response.status,
        )
      }
      const data = await response.json() as { DisplayText?: string; RecognitionStatus?: string }
      const transcript = (data.DisplayText ?? '').trim()
      if (!transcript) {
        throw new AzureSpeechError('no_match', 'No recognizable speech detected in the recording.')
      }
      return { transcript, durationMs: wav.durationMs }
    },

    async synthesize(params) {
      const url = resolveTtsRestUrl(params.region, params.endpoint)
      const ssml = buildSsml(params.text, params.voice, params.language, params.rate)
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': params.subscriptionKey,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
          'User-Agent': 'dsh-language-learning',
        },
        body: ssml,
        signal: params.signal,
      })
      if (!response.ok) {
        const body = await response.text().catch(() => '')
        throw new AzureSpeechError(
          response.status === 401 || response.status === 403 ? 'azure_auth' : 'azure_tts_error',
          `Azure TTS failed (${response.status}): ${body.slice(0, 200)}`,
          response.status,
        )
      }
      return new Uint8Array(await response.arrayBuffer())
    },

    async testConnection(params) {
      const start = Date.now()
      const url = resolveTokenUrl(params.region, params.endpoint)
      // Do NOT pass a manual Content-Length header: under DSH's undici ProxyAgent dispatcher,
      // globalThis.fetch throws UND_ERR_INVALID_ARG ("invalid content-length header").
      let response: Response
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'Ocp-Apim-Subscription-Key': params.subscriptionKey,
          },
          body: '',
          signal: params.signal,
        })
      } catch (error) {
        const cause = error instanceof Error ? (error as Error & { cause?: { message?: string; code?: string } }).cause : undefined
        const detail = cause?.message || cause?.code
        const base = error instanceof Error ? error.message : String(error)
        throw new AzureSpeechError(
          'azure_network',
          detail ? `${base} (${detail})` : base,
          502,
        )
      }
      if (!response.ok) {
        throw new AzureSpeechError(
          response.status === 401 || response.status === 403 ? 'azure_auth' : 'azure_error',
          response.status === 401 || response.status === 403
            ? 'Invalid Azure Speech subscription key or region mismatch.'
            : `Azure connection test failed (HTTP ${response.status}).`,
          response.status,
        )
      }
      return { ok: true, latencyMs: Date.now() - start }
    },
  }
}
