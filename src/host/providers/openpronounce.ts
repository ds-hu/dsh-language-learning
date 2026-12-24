import { toIsoLanguageCode } from '../../shared/defaults.ts'
import type {
  PhonemeAssessment,
  PronunciationResult,
  ProviderTransport,
  SpeechProviderId,
  WordAssessment,
} from '../../shared/types.ts'
import { clampScore } from '../../shared/validation.ts'
import { parseWav } from '../azure-speech.ts'
import {
  SpeechProviderError,
  extractJsonFromStdout,
  isAbortError,
  runCliWithTempWav,
  type ProviderHealthResult,
  type SpeechProviderAdapter,
} from './types.ts'

export interface OpenPronounceRawPhone {
  expected?: string
  heard?: string
  phoneme?: string
  confidence?: number
  score?: number
  start?: number
  end?: number
}

export interface OpenPronounceRawWord {
  word?: string
  position?: number
  expected?: string
  actual?: string
  heard?: string
  confidence?: number
  mispronounced?: boolean
  missing?: boolean
  unclear?: boolean
  start?: number
  end?: number
  phones?: OpenPronounceRawPhone[]
}

export interface OpenPronounceRawExtra {
  heard?: string | string[]
  start?: number
  end?: number
}

export interface OpenPronounceRawResult {
  mode?: string
  score?: number | null
  scores?: {
    total?: number | null
    accuracy?: number | null
    fluency?: number | null
    prosodic?: number | null
  } | null
  transcribe?: string
  transcript?: string
  duration?: number
  reliable?: boolean
  reasons?: string[]
  audio_quality?: { duration?: number }
  differences?: {
    words?: OpenPronounceRawWord[]
    errors?: OpenPronounceRawWord[]
    extra?: OpenPronounceRawExtra[]
  }
  words?: OpenPronounceRawWord[]
}

export interface OpenPronounceAdapterOptions {
  id: 'openpronounce' | 'openpronounce-distilled'
  baseUrl: string
  transport: ProviderTransport
  cliPath: string
  distilledModel?: string
  fetchImpl?: typeof fetch
}

function secToMs(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.max(0, Math.round(value * 1000))
}

function confidenceToAccuracy(raw: OpenPronounceRawWord | OpenPronounceRawPhone): number {
  if (typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)) {
    // OpenPronounce confidence represents rejection probability (0..1 or 0..100).
    const prob = raw.confidence > 1 ? raw.confidence / 100 : raw.confidence
    return clampScore((1 - prob) * 100)
  }
  return 100
}

function mapPhones(phones: readonly OpenPronounceRawPhone[] | undefined): PhonemeAssessment[] {
  if (!Array.isArray(phones)) return []
  return phones.map((p) => {
    const startMs = secToMs(p.start)
    const endMs = secToMs(p.end)
    const accuracyScore = typeof p.score === 'number'
      ? clampScore(p.score <= 1 ? p.score * 100 : p.score)
      : confidenceToAccuracy(p)
    const expected = (p.expected ?? p.phoneme ?? '').trim()
    const heard = (p.heard ?? '').trim()
    return {
      phoneme: expected || heard || '?',
      accuracyScore,
      offsetMs: startMs,
      durationMs: Math.max(0, endMs - startMs),
      nbestPhonemes: heard ? [{ phoneme: heard, score: accuracyScore }] : [],
    }
  })
}

export function normalizeOpenPronounceResult(
  raw: OpenPronounceRawResult,
  meta: {
    provider: SpeechProviderId
    referenceText: string
    language: string
    durationMs: number
  },
): PronunciationResult {
  const isFree = raw.mode === 'free' || meta.referenceText.trim().length === 0
  const scores = raw.scores ?? {}
  const overallRaw = typeof raw.score === 'number' ? raw.score : scores.total
  const pronScore = clampScore(overallRaw ?? scores.accuracy ?? 0)
  const accuracyScore = clampScore(scores.accuracy ?? pronScore)
  const fluencyScore = clampScore(scores.fluency ?? pronScore)
  const hasProsody = typeof scores.prosodic === 'number' && Number.isFinite(scores.prosodic)

  const words: WordAssessment[] = []
  let omittedCount = 0

  if (isFree) {
    const rawWords = Array.isArray(raw.words) ? raw.words : []
    for (const w of rawWords) {
      const startMs = secToMs(w.start)
      const endMs = secToMs(w.end)
      const isUnclear = Boolean(w.unclear)
      const accuracy = isUnclear ? Math.min(68, confidenceToAccuracy(w)) : confidenceToAccuracy(w)
      words.push({
        word: (w.word ?? '').trim(),
        accuracyScore: accuracy,
        errorType: isUnclear ? 'Mispronunciation' : 'None',
        offsetMs: startMs,
        durationMs: Math.max(0, endMs - startMs),
        syllables: [],
        phonemes: mapPhones(w.phones),
        ...(w.expected ? { expectedIpa: w.expected } : {}),
        ...(w.heard || w.actual ? { heardIpa: (w.heard ?? w.actual)! } : {}),
      })
    }
  } else {
    const diffWords = Array.isArray(raw.differences?.words) ? raw.differences!.words! : []
    const diffErrors = Array.isArray(raw.differences?.errors) ? raw.differences!.errors! : []
    const errorByPos = new Map<number, OpenPronounceRawWord>()
    for (const err of diffErrors) {
      if (typeof err.position === 'number') errorByPos.set(err.position, err)
    }

    for (let i = 0; i < diffWords.length; i++) {
      const w = diffWords[i]
      if (!w) continue
      const err = (typeof w.position === 'number' ? errorByPos.get(w.position) : undefined) ?? w
      const startMs = secToMs(w.start)
      const endMs = secToMs(w.end)
      const isMissing = Boolean(w.missing || err.missing)
      const isMispronounced = !isMissing && Boolean(w.mispronounced || err.mispronounced)
      if (isMissing) omittedCount += 1

      const accuracy = isMissing
        ? 0
        : isMispronounced
          ? Math.min(72, confidenceToAccuracy(err))
          : Math.max(82, confidenceToAccuracy(w))

      words.push({
        word: (w.word ?? '').trim(),
        accuracyScore: clampScore(accuracy),
        errorType: isMissing ? 'Omission' : isMispronounced ? 'Mispronunciation' : 'None',
        offsetMs: startMs,
        durationMs: Math.max(0, endMs - startMs),
        syllables: [],
        phonemes: mapPhones(err.phones ?? w.phones),
        ...(err.expected || w.expected ? { expectedIpa: (err.expected ?? w.expected)! } : {}),
        ...(err.actual || err.heard ? { heardIpa: (err.actual ?? err.heard)! } : {}),
      })
    }

    const extras = Array.isArray(raw.differences?.extra) ? raw.differences!.extra! : []
    for (const ex of extras) {
      const heard = Array.isArray(ex.heard) ? ex.heard.join(' ') : (ex.heard ?? '').trim()
      if (!heard) continue
      const startMs = secToMs(ex.start)
      const endMs = secToMs(ex.end)
      words.push({
        word: heard,
        accuracyScore: 0,
        errorType: 'Insertion',
        offsetMs: startMs,
        durationMs: Math.max(0, endMs - startMs),
        syllables: [],
        phonemes: [],
        heardIpa: heard,
      })
    }
  }

  const totalRefWords = isFree ? 0 : (raw.differences?.words?.length ?? 0)
  const completenessScore = !isFree && totalRefWords > 0
    ? clampScore(((totalRefWords - omittedCount) / totalRefWords) * 100)
    : undefined

  const transcript = (raw.transcribe ?? raw.transcript ?? '').trim()
  const durationMs = meta.durationMs > 0
    ? meta.durationMs
    : secToMs(raw.duration ?? raw.audio_quality?.duration)

  const reasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : undefined

  return {
    transcript,
    referenceText: meta.referenceText.trim(),
    language: meta.language,
    isScripted: !isFree,
    prosodySupported: hasProsody,
    pronScore,
    accuracyScore,
    fluencyScore,
    ...(completenessScore !== undefined ? { completenessScore } : {}),
    ...(hasProsody ? { prosodyScore: clampScore(scores.prosodic) } : {}),
    words,
    durationMs,
    assessedAt: Date.now(),
    provider: meta.provider,
    ...(typeof raw.reliable === 'boolean' ? { reliable: raw.reliable } : {}),
    ...(reasons && reasons.length > 0 ? { unreliableReasons: reasons } : {}),
  }
}

export function createOpenPronounceAdapter(options: OpenPronounceAdapterOptions): SpeechProviderAdapter {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = options.baseUrl.replace(/\/+$/, '')

  const buildForm = (wavBytes: Uint8Array, fields: Record<string, string>): FormData => {
    const form = new FormData()
    const bytes = new Uint8Array(wavBytes.byteLength)
    bytes.set(wavBytes)
    form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'recording.wav')
    for (const [key, val] of Object.entries(fields)) {
      form.append(key, val)
    }
    return form
  }

  return {
    id: options.id,

    async assess(params) {
      const wav = parseWav(params.wavBytes)
      const shortLang = toIsoLanguageCode(params.language)
      const refText = params.referenceText.trim()

      if (options.transport === 'cli') {
        const env: NodeJS.ProcessEnv = {}
        if (options.id === 'openpronounce-distilled' && options.distilledModel) {
          env.OPENPRONOUNCE_PHONEME_MODEL = options.distilledModel
        }
        const { stdout } = await runCliWithTempWav({
          command: options.cliPath || 'openpronounce',
          wavBytes: params.wavBytes,
          env,
          signal: params.signal,
          args: (wavPath) => [
            wavPath,
            ...(refText ? [refText] : []),
            '--lang',
            shortLang,
            ...(options.id === 'openpronounce-distilled' ? ['--fast'] : []),
            '--json',
          ],
        })
        const parsed = extractJsonFromStdout(stdout) as OpenPronounceRawResult
        return normalizeOpenPronounceResult(parsed, {
          provider: options.id,
          referenceText: refText,
          language: params.language,
          durationMs: wav.durationMs,
        })
      }

      const endpoint = refText ? `${baseUrl}/pronunciation` : `${baseUrl}/free`
      const fields: Record<string, string> = { lang: shortLang }
      if (refText) fields.expected_text = refText

      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          body: buildForm(params.wavBytes, fields),
          signal: params.signal,
        })
        if (!response.ok) {
          const text = await response.text().catch(() => '')
          throw new SpeechProviderError(
            'openpronounce_error',
            `OpenPronounce failed (${response.status}): ${text.slice(0, 240)}`,
            response.status,
          )
        }
        const data = await response.json() as OpenPronounceRawResult
        return normalizeOpenPronounceResult(data, {
          provider: options.id,
          referenceText: refText,
          language: params.language,
          durationMs: wav.durationMs,
        })
      } catch (error) {
        if (error instanceof SpeechProviderError) throw error
        if (isAbortError(error)) throw new SpeechProviderError('cancelled', 'OpenPronounce request cancelled.')
        throw new SpeechProviderError(
          'openpronounce_unreachable',
          `Cannot reach OpenPronounce at ${baseUrl}. Start it from Settings or verify the URL.`,
          502,
        )
      }
    },

    async transcribe(params) {
      const wav = parseWav(params.wavBytes)
      const shortLang = toIsoLanguageCode(params.language)
      if (options.transport === 'cli') {
        const assessed = await this.assess({
          wavBytes: params.wavBytes,
          referenceText: '',
          language: params.language,
          enableProsody: false,
          phonemeAlphabet: 'IPA',
          signal: params.signal,
        })
        if (!assessed.transcript) {
          throw new SpeechProviderError('no_match', 'OpenPronounce did not detect recognizable speech.', 422)
        }
        return { transcript: assessed.transcript, durationMs: wav.durationMs }
      }

      try {
        const response = await fetchImpl(`${baseUrl}/speech2text`, {
          method: 'POST',
          body: buildForm(params.wavBytes, { lang: shortLang }),
          signal: params.signal,
        })
        if (!response.ok) {
          const text = await response.text().catch(() => '')
          throw new SpeechProviderError(
            'openpronounce_error',
            `OpenPronounce STT failed (${response.status}): ${text.slice(0, 200)}`,
            response.status,
          )
        }
        const data = await response.json() as { transcript?: string; transcribe?: string }
        const transcript = (data.transcript ?? data.transcribe ?? '').trim()
        if (!transcript) {
          throw new SpeechProviderError('no_match', 'No recognizable speech detected.', 422)
        }
        return { transcript, durationMs: wav.durationMs }
      } catch (error) {
        if (error instanceof SpeechProviderError) throw error
        if (isAbortError(error)) throw new SpeechProviderError('cancelled', 'OpenPronounce STT cancelled.')
        throw new SpeechProviderError(
          'openpronounce_unreachable',
          `Cannot reach OpenPronounce STT at ${baseUrl}.`,
          502,
        )
      }
    },

    async synthesize(params) {
      if (options.transport === 'cli') {
        throw new SpeechProviderError('tts_unsupported', 'OpenPronounce TTS requires HTTP server mode.', 400)
      }
      const shortLang = toIsoLanguageCode(params.language)
      const form = new FormData()
      form.append('text', params.text)
      form.append('lang', shortLang)
      const response = await fetchImpl(`${baseUrl}/tts`, {
        method: 'POST',
        body: form,
        signal: params.signal,
      })
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new SpeechProviderError(
          'openpronounce_tts_error',
          `OpenPronounce TTS failed (${response.status}): ${text.slice(0, 200)}`,
          response.status,
        )
      }
      return {
        audio: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get('content-type') || 'audio/wav',
      }
    },

    async testConnection(signal): Promise<ProviderHealthResult> {
      const start = Date.now()
      if (options.transport === 'cli') {
        const { execFile } = await import('node:child_process')
        return await new Promise<ProviderHealthResult>((resolve, reject) => {
          execFile(
            options.cliPath || 'openpronounce',
            ['--help'],
            { timeout: 10_000, signal, windowsHide: true },
            (error) => {
              if (error) {
                reject(new SpeechProviderError('cli_not_found', `CLI "${options.cliPath || 'openpronounce'}" not found or failed.`, 404))
                return
              }
              resolve({ ok: true, latencyMs: Date.now() - start, detail: 'CLI executable ready' })
            },
          )
        })
      }

      try {
        const response = await fetchImpl(`${baseUrl}/health`, { method: 'GET', signal })
        if (!response.ok) {
          throw new SpeechProviderError('openpronounce_error', `Health check failed (HTTP ${response.status}).`, response.status)
        }
        const data = await response.json().catch(() => ({})) as { version?: string; model?: string; status?: string }
        return {
          ok: true,
          latencyMs: Date.now() - start,
          ...(data.version ? { version: data.version } : {}),
          ...(data.model ? { detail: data.model } : data.status ? { detail: data.status } : {}),
        }
      } catch (error) {
        if (error instanceof SpeechProviderError) throw error
        if (isAbortError(error)) throw new SpeechProviderError('cancelled', 'Health check cancelled.')
        throw new SpeechProviderError(
          'openpronounce_unreachable',
          `Cannot reach OpenPronounce at ${baseUrl}.`,
          502,
        )
      }
    },
  }
}
