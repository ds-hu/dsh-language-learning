import { DEFAULT_CONFIG } from './defaults.ts'
import type {
  AnnotationCategory,
  AnnotationSeverity,
  CefrLevel,
  ComposerInsertMode,
  ExplanationLanguage,
  InputModeBehavior,
  LanguageLearningConfig,
  PhonemeAlphabet,
  PolishAnnotation,
  PolishReportPayload,
  PolishTextPayload,
  PolishTone,
  ScoreBand,
  VocabularyUpgrade,
  VoiceCallStrategy,
} from './types.ts'

const VALID_TONES = new Set<PolishTone>(['natural', 'concise', 'casual', 'formal'])
const VALID_LANGS = new Set<ExplanationLanguage>(['zh-CN', 'en'])
const VALID_ALPHABETS = new Set<PhonemeAlphabet>(['IPA', 'SAPI'])
const VALID_INPUT_BEHAVIORS = new Set<InputModeBehavior>(['remember', 'voice', 'text'])
const VALID_INSERT_MODES = new Set<ComposerInsertMode>(['append', 'replace', 'manual'])
const VALID_VOICE_STRATEGIES = new Set<VoiceCallStrategy>(['single-unscripted', 'stt-then-parallel'])
const VALID_CEFR = new Set<CefrLevel>(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
const VALID_CATEGORIES = new Set<AnnotationCategory>([
  'grammar',
  'word_choice',
  'naturalness',
  'clarity',
  'punctuation',
  'spelling',
])
const VALID_SEVERITIES = new Set<AnnotationSeverity>(['minor', 'important'])

const REGION_PATTERN = /^[a-z0-9-]{2,40}$/
const LOCALE_PATTERN = /^[a-z]{2,3}-[A-Z]{2}$/

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function clampScore(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.round(Math.min(100, Math.max(0, num)) * 10) / 10
}

export function scoreBand(score: number): ScoreBand {
  if (score >= 80) return 'good'
  if (score >= 60) return 'fair'
  return 'poor'
}

export function isValidAzureRegion(region: string): boolean {
  return REGION_PATTERN.test(region.trim())
}

export function isValidAzureEndpoint(endpoint: string): boolean {
  const trimmed = endpoint.trim()
  if (trimmed === '') return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' && parsed.hostname.length > 0
  } catch {
    return false
  }
}

export function isValidLocaleCode(code: string): boolean {
  return LOCALE_PATTERN.test(code.trim())
}

export function normalizeConfigPatch(
  raw: Record<string, unknown>,
  base: LanguageLearningConfig = DEFAULT_CONFIG,
): { ok: true; value: LanguageLearningConfig } | { ok: false; error: string } {
  const next: LanguageLearningConfig = { ...base }

  if ('azureRegion' in raw) {
    if (typeof raw.azureRegion !== 'string' || !isValidAzureRegion(raw.azureRegion)) {
      return { ok: false, error: 'Invalid Azure region (expected lowercase alphanumeric/hyphen, e.g. eastus).' }
    }
    next.azureRegion = raw.azureRegion.trim()
  }

  if ('azureEndpoint' in raw) {
    if (typeof raw.azureEndpoint !== 'string' || !isValidAzureEndpoint(raw.azureEndpoint)) {
      return { ok: false, error: 'Invalid custom Azure endpoint (must be empty or a valid https:// URL).' }
    }
    next.azureEndpoint = raw.azureEndpoint.trim().replace(/\/+$/, '')
  }

  if ('azureLanguage' in raw) {
    if (typeof raw.azureLanguage !== 'string' || !isValidLocaleCode(raw.azureLanguage)) {
      return { ok: false, error: 'Invalid language locale code (expected format like en-US).' }
    }
    next.azureLanguage = raw.azureLanguage.trim()
  }

  if ('enableProsody' in raw) {
    if (typeof raw.enableProsody !== 'boolean') {
      return { ok: false, error: 'enableProsody must be a boolean.' }
    }
    next.enableProsody = raw.enableProsody
  }

  if ('phonemeAlphabet' in raw) {
    if (typeof raw.phonemeAlphabet !== 'string' || !VALID_ALPHABETS.has(raw.phonemeAlphabet as PhonemeAlphabet)) {
      return { ok: false, error: 'phonemeAlphabet must be IPA or SAPI.' }
    }
    next.phonemeAlphabet = raw.phonemeAlphabet as PhonemeAlphabet
  }

  if ('ttsEnabled' in raw) {
    if (typeof raw.ttsEnabled !== 'boolean') {
      return { ok: false, error: 'ttsEnabled must be a boolean.' }
    }
    next.ttsEnabled = raw.ttsEnabled
  }

  if ('ttsVoice' in raw) {
    if (typeof raw.ttsVoice !== 'string' || raw.ttsVoice.trim().length === 0 || raw.ttsVoice.length > 100) {
      return { ok: false, error: 'ttsVoice must be a non-empty voice identifier.' }
    }
    next.ttsVoice = raw.ttsVoice.trim()
  }

  if ('systemPrompt' in raw) {
    if (typeof raw.systemPrompt !== 'string' || raw.systemPrompt.trim().length === 0) {
      return { ok: false, error: 'systemPrompt must be a non-empty string.' }
    }
    if (raw.systemPrompt.length > 16000) {
      return { ok: false, error: 'systemPrompt cannot exceed 16000 characters.' }
    }
    next.systemPrompt = raw.systemPrompt
  }

  if ('defaultTone' in raw) {
    if (typeof raw.defaultTone !== 'string' || !VALID_TONES.has(raw.defaultTone as PolishTone)) {
      return { ok: false, error: 'defaultTone must be natural, concise, casual, or formal.' }
    }
    next.defaultTone = raw.defaultTone as PolishTone
  }

  if ('explanationLanguage' in raw) {
    if (typeof raw.explanationLanguage !== 'string' || !VALID_LANGS.has(raw.explanationLanguage as ExplanationLanguage)) {
      return { ok: false, error: 'explanationLanguage must be zh-CN or en.' }
    }
    next.explanationLanguage = raw.explanationLanguage as ExplanationLanguage
  }

  if ('includeCefr' in raw) {
    if (typeof raw.includeCefr !== 'boolean') return { ok: false, error: 'includeCefr must be a boolean.' }
    next.includeCefr = raw.includeCefr
  }

  if ('includeVocab' in raw) {
    if (typeof raw.includeVocab !== 'boolean') return { ok: false, error: 'includeVocab must be a boolean.' }
    next.includeVocab = raw.includeVocab
  }

  if ('maxToolSteps' in raw) {
    if (typeof raw.maxToolSteps !== 'number' || !Number.isFinite(raw.maxToolSteps)) {
      return { ok: false, error: 'maxToolSteps must be a number between 1 and 8.' }
    }
    next.maxToolSteps = clampNumber(raw.maxToolSteps, 1, 8, DEFAULT_CONFIG.maxToolSteps)
  }

  if ('inputModeBehavior' in raw) {
    if (typeof raw.inputModeBehavior !== 'string' || !VALID_INPUT_BEHAVIORS.has(raw.inputModeBehavior as InputModeBehavior)) {
      return { ok: false, error: 'inputModeBehavior must be remember, voice, or text.' }
    }
    next.inputModeBehavior = raw.inputModeBehavior as InputModeBehavior
  }

  if ('composerInsertMode' in raw) {
    if (typeof raw.composerInsertMode !== 'string' || !VALID_INSERT_MODES.has(raw.composerInsertMode as ComposerInsertMode)) {
      return { ok: false, error: 'composerInsertMode must be append, replace, or manual.' }
    }
    next.composerInsertMode = raw.composerInsertMode as ComposerInsertMode
  }

  if ('voiceCallStrategy' in raw) {
    if (typeof raw.voiceCallStrategy !== 'string' || !VALID_VOICE_STRATEGIES.has(raw.voiceCallStrategy as VoiceCallStrategy)) {
      return { ok: false, error: 'voiceCallStrategy must be single-unscripted or stt-then-parallel.' }
    }
    next.voiceCallStrategy = raw.voiceCallStrategy as VoiceCallStrategy
  }

  if ('maxRecordingSeconds' in raw) {
    if (typeof raw.maxRecordingSeconds !== 'number' || !Number.isFinite(raw.maxRecordingSeconds)) {
      return { ok: false, error: 'maxRecordingSeconds must be a number between 15 and 180.' }
    }
    next.maxRecordingSeconds = clampNumber(raw.maxRecordingSeconds, 15, 180, DEFAULT_CONFIG.maxRecordingSeconds)
  }

  return { ok: true, value: next }
}

export function validatePolishTextArgs(
  input: unknown,
): { ok: true; value: PolishTextPayload } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: 'Arguments must be a JSON object.' }
  }
  const obj = input as Record<string, unknown>
  if (typeof obj.polishedText !== 'string' || obj.polishedText.trim().length === 0) {
    return { ok: false, error: 'polishedText must be a non-empty string.' }
  }
  if (typeof obj.summary !== 'string' || obj.summary.trim().length === 0) {
    return { ok: false, error: 'summary must be a non-empty string.' }
  }
  const value: PolishTextPayload = {
    polishedText: obj.polishedText.trim(),
    summary: obj.summary.trim(),
  }
  if (typeof obj.detectedTone === 'string' && VALID_TONES.has(obj.detectedTone as PolishTone)) {
    value.detectedTone = obj.detectedTone as PolishTone
  }
  if (typeof obj.cefrBefore === 'string' && VALID_CEFR.has(obj.cefrBefore as CefrLevel)) {
    value.cefrBefore = obj.cefrBefore as CefrLevel
  }
  if (typeof obj.cefrAfter === 'string' && VALID_CEFR.has(obj.cefrAfter as CefrLevel)) {
    value.cefrAfter = obj.cefrAfter as CefrLevel
  }
  return { ok: true, value }
}

export function validatePolishReportArgs(
  input: unknown,
): { ok: true; value: PolishReportPayload } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: 'Arguments must be a JSON object.' }
  }
  const obj = input as Record<string, unknown>

  const annotations: PolishAnnotation[] = []
  if (Array.isArray(obj.annotations)) {
    for (const item of obj.annotations) {
      if (typeof item !== 'object' || item === null) continue
      const row = item as Record<string, unknown>
      if (typeof row.original !== 'string' || typeof row.revised !== 'string' || typeof row.explanation !== 'string') {
        continue
      }
      const category = typeof row.category === 'string' && VALID_CATEGORIES.has(row.category as AnnotationCategory)
        ? (row.category as AnnotationCategory)
        : 'naturalness'
      const severity = typeof row.severity === 'string' && VALID_SEVERITIES.has(row.severity as AnnotationSeverity)
        ? (row.severity as AnnotationSeverity)
        : 'minor'
      annotations.push({
        original: row.original,
        revised: row.revised,
        category,
        severity,
        explanation: row.explanation,
      })
    }
  }

  const vocabularyUpgrades: VocabularyUpgrade[] = []
  if (Array.isArray(obj.vocabularyUpgrades)) {
    for (const item of obj.vocabularyUpgrades) {
      if (typeof item !== 'object' || item === null) continue
      const row = item as Record<string, unknown>
      if (typeof row.basic !== 'string' || typeof row.better !== 'string' || typeof row.note !== 'string') {
        continue
      }
      vocabularyUpgrades.push({
        basic: row.basic.trim(),
        better: row.better.trim(),
        note: row.note.trim(),
      })
    }
  }

  const value: PolishReportPayload = { annotations, vocabularyUpgrades }
  if (typeof obj.speakingTip === 'string' && obj.speakingTip.trim().length > 0) {
    value.speakingTip = obj.speakingTip.trim()
  }
  return { ok: true, value }
}

export function decodeBase64Utf8(value: string): string {
  const bytes = typeof Buffer !== 'undefined'
    ? Buffer.from(value, 'base64')
    : Uint8Array.from(atob(value), ch => ch.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
}

export function encodeBase64Utf8(value: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(value, 'utf-8').toString('base64')
  }
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
