import { toIsoLanguageCode } from '../../shared/defaults.ts'
import type {
  PhonemeAssessment,
  PronunciationResult,
  ProviderTransport,
  SyllableAssessment,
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

export interface PronunciadaRawPhone {
  ipa?: string
  phone?: string
  symbol?: string
  prob?: number
  score?: number
  start?: number
  end?: number
}

export interface PronunciadaRawSyllable {
  text?: string
  ipa?: string
  score?: number
  prob?: number
  start?: number
  end?: number
  phones?: PronunciadaRawPhone[]
}

export interface PronunciadaRawWord {
  text?: string
  word?: string
  prob?: number
  score?: number
  omitted?: boolean
  mispronounced?: boolean
  start?: number
  end?: number
  syllables?: PronunciadaRawSyllable[]
  phones?: PronunciadaRawPhone[]
}

export interface PronunciadaRawResult {
  lang?: string
  text?: string
  prob?: number
  fluency?: number
  completeness?: number
  scores?: {
    total?: number
    accuracy?: number
    fluency?: number
    prosodic?: number
  }
  words?: PronunciadaRawWord[]
  insertions?: Array<{ ipa?: string; phones?: string; start?: number; end?: number }>
}

export interface PronunciadaAdapterOptions {
  baseUrl: string
  transport: ProviderTransport
  cliPath: string
  strictness: number
  fetchImpl?: typeof fetch
}

function toPct(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  // Pronunciada emits probabilities / scores on 0..1 (older/compat paths may emit 0..100).
  return clampScore(value <= 1 ? value * 100 : value)
}

function secToMs(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.max(0, Math.round(value * 1000))
}

export function normalizePronunciadaResult(
  raw: PronunciadaRawResult,
  meta: {
    referenceText: string
    language: string
    durationMs: number
  },
): PronunciationResult {
  const wordsRaw = Array.isArray(raw.words) ? raw.words : []
  const words: WordAssessment[] = []
  let scoreSum = 0
  let scoreCount = 0

  for (const w of wordsRaw) {
    const startMs = secToMs(w.start)
    const endMs = secToMs(w.end)
    const wordScore = toPct(w.score) ?? toPct(w.prob) ?? 0
    if (!w.omitted) {
      scoreSum += wordScore
      scoreCount += 1
    }

    const syllables: SyllableAssessment[] = (Array.isArray(w.syllables) ? w.syllables : []).map((s) => {
      const sStart = secToMs(s.start)
      const sEnd = secToMs(s.end)
      return {
        syllable: (s.ipa ?? '').trim(),
        grapheme: (s.text ?? '').trim(),
        accuracyScore: toPct(s.score) ?? toPct(s.prob) ?? wordScore,
        offsetMs: sStart,
        durationMs: Math.max(0, sEnd - sStart),
      }
    })

    const phonesRaw = Array.isArray(w.phones)
      ? w.phones
      : (Array.isArray(w.syllables) ? w.syllables.flatMap(s => s.phones ?? []) : [])

    const phonemes: PhonemeAssessment[] = phonesRaw.map((p) => {
      const pStart = secToMs(p.start)
      const pEnd = secToMs(p.end)
      const ipa = (p.ipa ?? p.phone ?? p.symbol ?? '').trim()
      const pScore = toPct(p.score) ?? toPct(p.prob) ?? wordScore
      return {
        phoneme: ipa || '?',
        accuracyScore: pScore,
        offsetMs: pStart,
        durationMs: Math.max(0, pEnd - pStart),
        // Pronunciada does not output alternative NBest candidate phonemes.
        nbestPhonemes: [],
      }
    })

    const errorType = w.omitted
      ? 'Omission'
      : w.mispronounced
        ? 'Mispronunciation'
        : 'None'

    words.push({
      word: (w.text ?? w.word ?? '').trim(),
      accuracyScore: w.omitted ? 0 : wordScore,
      errorType,
      offsetMs: startMs,
      durationMs: Math.max(0, endMs - startMs),
      syllables,
      phonemes,
    })
  }

  for (const ins of (Array.isArray(raw.insertions) ? raw.insertions : [])) {
    const label = (ins.ipa ?? ins.phones ?? '').trim()
    if (!label) continue
    const startMs = secToMs(ins.start)
    const endMs = secToMs(ins.end)
    words.push({
      word: label,
      accuracyScore: 0,
      errorType: 'Insertion',
      offsetMs: startMs,
      durationMs: Math.max(0, endMs - startMs),
      syllables: [],
      phonemes: [],
      heardIpa: label,
    })
  }

  const scores = raw.scores ?? {}
  const meanWordScore = scoreCount > 0 ? clampScore(scoreSum / scoreCount) : 0
  const pronScore = toPct(scores.total) ?? toPct(raw.prob) ?? meanWordScore
  const accuracyScore = toPct(scores.accuracy) ?? meanWordScore
  const fluencyScore = toPct(scores.fluency) ?? toPct(raw.fluency) ?? pronScore
  const completenessScore = toPct(raw.completeness)
  const prosodyScore = toPct(scores.prosodic)

  return {
    transcript: (raw.text ?? meta.referenceText).trim(),
    referenceText: meta.referenceText.trim(),
    language: meta.language,
    isScripted: true,
    prosodySupported: prosodyScore !== undefined,
    pronScore,
    accuracyScore,
    fluencyScore,
    ...(completenessScore !== undefined ? { completenessScore } : {}),
    ...(prosodyScore !== undefined ? { prosodyScore } : {}),
    words,
    durationMs: meta.durationMs,
    assessedAt: Date.now(),
    provider: 'pronunciada',
  }
}

export function createPronunciadaAdapter(options: PronunciadaAdapterOptions): SpeechProviderAdapter {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const strictness = Math.min(1, Math.max(0, Number.isFinite(options.strictness) ? options.strictness : 0.5))

  return {
    id: 'pronunciada',

    async assess(params) {
      const refText = params.referenceText.trim()
      if (!refText) {
        throw new SpeechProviderError(
          'reference_required',
          'Pronunciada requires a reference text. Configure an STT fallback in Settings for free-speech voice input, or use shadowing / text mode.',
          400,
        )
      }
      const wav = parseWav(params.wavBytes)
      const shortLang = toIsoLanguageCode(params.language)

      if (options.transport === 'cli') {
        const { stdout } = await runCliWithTempWav({
          command: options.cliPath || 'pronunciada',
          wavBytes: params.wavBytes,
          signal: params.signal,
          args: (wavPath) => [
            'check',
            wavPath,
            refText,
            '--lang',
            shortLang,
            '--strictness',
            String(strictness),
            '--json',
          ],
        })
        const parsed = extractJsonFromStdout(stdout) as PronunciadaRawResult
        return normalizePronunciadaResult(parsed, {
          referenceText: refText,
          language: params.language,
          durationMs: wav.durationMs,
        })
      }

      const url = new URL(`${baseUrl}/v1/score`)
      url.searchParams.set('text', refText)
      url.searchParams.set('lang', shortLang)
      url.searchParams.set('strictness', String(strictness))

      try {
        const response = await fetchImpl(url.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body: params.wavBytes as unknown as BodyInit,
          signal: params.signal,
        })
        if (!response.ok) {
          const errJson = await response.json().catch(() => null) as { error?: string } | null
          const detail = errJson?.error ?? (await response.text().catch(() => '')).slice(0, 200)
          throw new SpeechProviderError(
            'pronunciada_error',
            `Pronunciada failed (${response.status}): ${detail}`,
            response.status,
          )
        }
        const data = await response.json() as PronunciadaRawResult
        return normalizePronunciadaResult(data, {
          referenceText: refText,
          language: params.language,
          durationMs: wav.durationMs,
        })
      } catch (error) {
        if (error instanceof SpeechProviderError) throw error
        if (isAbortError(error)) throw new SpeechProviderError('cancelled', 'Pronunciada request cancelled.')
        throw new SpeechProviderError(
          'pronunciada_unreachable',
          `Cannot reach Pronunciada at ${baseUrl}. Start it from Settings or verify the URL.`,
          502,
        )
      }
    },

    async testConnection(signal): Promise<ProviderHealthResult> {
      const start = Date.now()
      if (options.transport === 'cli') {
        const { execFile } = await import('node:child_process')
        return await new Promise<ProviderHealthResult>((resolve, reject) => {
          execFile(
            options.cliPath || 'pronunciada',
            ['--help'],
            { timeout: 10_000, signal, windowsHide: true },
            (error) => {
              if (error) {
                reject(new SpeechProviderError('cli_not_found', `CLI "${options.cliPath || 'pronunciada'}" not found or failed.`, 404))
                return
              }
              resolve({ ok: true, latencyMs: Date.now() - start, detail: 'CLI executable ready' })
            },
          )
        })
      }

      try {
        const response = await fetchImpl(`${baseUrl}/healthz`, { method: 'GET', signal })
        if (!response.ok) {
          throw new SpeechProviderError('pronunciada_error', `Health check failed (HTTP ${response.status}).`, response.status)
        }
        const data = await response.json().catch(() => ({})) as { version?: string; azure_compat?: boolean }
        return {
          ok: true,
          latencyMs: Date.now() - start,
          ...(data.version ? { version: data.version } : {}),
          detail: data.azure_compat ? 'azure-compat enabled' : 'native /v1/score',
        }
      } catch (error) {
        if (error instanceof SpeechProviderError) throw error
        if (isAbortError(error)) throw new SpeechProviderError('cancelled', 'Health check cancelled.')
        throw new SpeechProviderError(
          'pronunciada_unreachable',
          `Cannot reach Pronunciada at ${baseUrl}.`,
          502,
        )
      }
    },
  }
}
