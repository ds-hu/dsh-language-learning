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
  PolishTaskType,
  PolishTextPayload,
  PolishTone,
  ProviderTransport,
  ScoreBand,
  SpeechProviderId,
  SttFallbackProvider,
  TtsProviderId,
  VocabularyUpgrade,
  VoiceCallStrategy,
} from './types.ts'

const VALID_SPEECH_PROVIDERS = new Set<SpeechProviderId>([
  'azure',
  'openpronounce',
  'openpronounce-distilled',
  'pronunciada',
])
const VALID_TRANSPORTS = new Set<ProviderTransport>(['http', 'cli'])
const VALID_STT_FALLBACKS = new Set<SttFallbackProvider>([
  'none',
  'azure',
  'openpronounce',
  'openpronounce-distilled',
])
const VALID_TTS_PROVIDERS = new Set<TtsProviderId>([
  'auto',
  'azure',
  'openpronounce',
  'openpronounce-distilled',
  'browser',
])
const VALID_TASK_TYPES = new Set<PolishTaskType>(['polish', 'translate'])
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
const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/
const CONTROL_CHAR_PATTERN = /[\p{Cc}\p{Cn}]/u

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function clampFloat(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100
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

export function isValidServiceUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    return parsed.hostname.length > 0
  } catch {
    return false
  }
}

export function isValidCliCommand(cmd: string, allowEmpty = false): boolean {
  const trimmed = cmd.trim()
  if (!trimmed) return allowEmpty
  if (trimmed.length > 260) return false
  return !CONTROL_CHAR_PATTERN.test(trimmed)
}

export function isValidLocaleCode(code: string): boolean {
  return LOCALE_PATTERN.test(code.trim())
}

export function parsePortFromUrl(url: string, fallbackPort: number): number {
  try {
    const parsed = new URL(url)
    if (parsed.port) {
      const p = Number(parsed.port)
      if (Number.isInteger(p) && p >= 1 && p <= 65535) return p
    }
    return parsed.protocol === 'https:' ? 443 : fallbackPort
  } catch {
    return fallbackPort
  }
}

export function normalizeConfigPatch(
  raw: Record<string, unknown>,
  base: LanguageLearningConfig = DEFAULT_CONFIG,
): { ok: true; value: LanguageLearningConfig } | { ok: false; error: string } {
  const next: LanguageLearningConfig = { ...base }

  if ('speechProvider' in raw) {
    if (typeof raw.speechProvider !== 'string' || !VALID_SPEECH_PROVIDERS.has(raw.speechProvider as SpeechProviderId)) {
      return { ok: false, error: 'speechProvider must be azure, openpronounce, openpronounce-distilled, or pronunciada.' }
    }
    next.speechProvider = raw.speechProvider as SpeechProviderId
  }

  if ('sttFallback' in raw) {
    if (typeof raw.sttFallback !== 'string' || !VALID_STT_FALLBACKS.has(raw.sttFallback as SttFallbackProvider)) {
      return { ok: false, error: 'sttFallback must be none, azure, openpronounce, or openpronounce-distilled.' }
    }
    next.sttFallback = raw.sttFallback as SttFallbackProvider
  }

  if ('ttsProvider' in raw) {
    if (typeof raw.ttsProvider !== 'string' || !VALID_TTS_PROVIDERS.has(raw.ttsProvider as TtsProviderId)) {
      return { ok: false, error: 'ttsProvider must be auto, azure, openpronounce, openpronounce-distilled, or browser.' }
    }
    next.ttsProvider = raw.ttsProvider as TtsProviderId
  }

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

  if ('openPronounceUrl' in raw) {
    if (typeof raw.openPronounceUrl !== 'string' || !isValidServiceUrl(raw.openPronounceUrl)) {
      return { ok: false, error: 'openPronounceUrl must be a valid http(s):// URL without embedded credentials.' }
    }
    next.openPronounceUrl = raw.openPronounceUrl.trim().replace(/\/+$/, '')
  }

  if ('openPronounceTransport' in raw) {
    if (typeof raw.openPronounceTransport !== 'string' || !VALID_TRANSPORTS.has(raw.openPronounceTransport as ProviderTransport)) {
      return { ok: false, error: 'openPronounceTransport must be http or cli.' }
    }
    next.openPronounceTransport = raw.openPronounceTransport as ProviderTransport
  }

  if ('openPronounceCliPath' in raw) {
    if (typeof raw.openPronounceCliPath !== 'string' || !isValidCliCommand(raw.openPronounceCliPath)) {
      return { ok: false, error: 'openPronounceCliPath must be a valid executable path or command name.' }
    }
    next.openPronounceCliPath = raw.openPronounceCliPath.trim()
  }

  if ('openPronounceDistilledUrl' in raw) {
    if (typeof raw.openPronounceDistilledUrl !== 'string' || !isValidServiceUrl(raw.openPronounceDistilledUrl)) {
      return { ok: false, error: 'openPronounceDistilledUrl must be a valid http(s):// URL without embedded credentials.' }
    }
    next.openPronounceDistilledUrl = raw.openPronounceDistilledUrl.trim().replace(/\/+$/, '')
  }

  if ('openPronounceDistilledTransport' in raw) {
    if (typeof raw.openPronounceDistilledTransport !== 'string' || !VALID_TRANSPORTS.has(raw.openPronounceDistilledTransport as ProviderTransport)) {
      return { ok: false, error: 'openPronounceDistilledTransport must be http or cli.' }
    }
    next.openPronounceDistilledTransport = raw.openPronounceDistilledTransport as ProviderTransport
  }

  if ('openPronounceDistilledModel' in raw) {
    if (typeof raw.openPronounceDistilledModel !== 'string' || !isValidCliCommand(raw.openPronounceDistilledModel)) {
      return { ok: false, error: 'openPronounceDistilledModel must be a non-empty model identifier.' }
    }
    next.openPronounceDistilledModel = raw.openPronounceDistilledModel.trim()
  }

  if ('pronunciadaUrl' in raw) {
    if (typeof raw.pronunciadaUrl !== 'string' || !isValidServiceUrl(raw.pronunciadaUrl)) {
      return { ok: false, error: 'pronunciadaUrl must be a valid http(s):// URL without embedded credentials.' }
    }
    next.pronunciadaUrl = raw.pronunciadaUrl.trim().replace(/\/+$/, '')
  }

  if ('pronunciadaTransport' in raw) {
    if (typeof raw.pronunciadaTransport !== 'string' || !VALID_TRANSPORTS.has(raw.pronunciadaTransport as ProviderTransport)) {
      return { ok: false, error: 'pronunciadaTransport must be http or cli.' }
    }
    next.pronunciadaTransport = raw.pronunciadaTransport as ProviderTransport
  }

  if ('pronunciadaCliPath' in raw) {
    if (typeof raw.pronunciadaCliPath !== 'string' || !isValidCliCommand(raw.pronunciadaCliPath)) {
      return { ok: false, error: 'pronunciadaCliPath must be a valid executable path or command name.' }
    }
    next.pronunciadaCliPath = raw.pronunciadaCliPath.trim()
  }

  if ('pronunciadaStrictness' in raw) {
    if (typeof raw.pronunciadaStrictness !== 'number' || !Number.isFinite(raw.pronunciadaStrictness)) {
      return { ok: false, error: 'pronunciadaStrictness must be a number between 0 and 1.' }
    }
    next.pronunciadaStrictness = clampFloat(raw.pronunciadaStrictness, 0, 1, DEFAULT_CONFIG.pronunciadaStrictness)
  }

  if ('pronunciadaAllLanguages' in raw) {
    if (typeof raw.pronunciadaAllLanguages !== 'boolean') {
      return { ok: false, error: 'pronunciadaAllLanguages must be a boolean.' }
    }
    next.pronunciadaAllLanguages = raw.pronunciadaAllLanguages
  }

  if ('pythonPath' in raw) {
    if (typeof raw.pythonPath !== 'string' || !isValidCliCommand(raw.pythonPath, true)) {
      return { ok: false, error: 'pythonPath must be empty or a valid executable path.' }
    }
    next.pythonPath = raw.pythonPath.trim()
  }

  if ('sourceLanguage' in raw) {
    if (typeof raw.sourceLanguage !== 'string') {
      return { ok: false, error: 'sourceLanguage must be a string.' }
    }
    const val = raw.sourceLanguage.trim()
    if (val !== 'auto' && !isValidLocaleCode(val)) {
      return { ok: false, error: 'sourceLanguage must be "auto" or a valid locale code (e.g. zh-CN).' }
    }
    next.sourceLanguage = val
  }

  if ('targetLanguage' in raw) {
    if (typeof raw.targetLanguage !== 'string' || !isValidLocaleCode(raw.targetLanguage)) {
      return { ok: false, error: 'targetLanguage must be a valid locale code (e.g. en-US).' }
    }
    next.targetLanguage = raw.targetLanguage.trim()
  }

  if ('targetLevel' in raw) {
    if (typeof raw.targetLevel !== 'string' || !VALID_CEFR.has(raw.targetLevel as CefrLevel)) {
      return { ok: false, error: 'targetLevel must be one of A1, A2, B1, B2, C1, C2.' }
    }
    next.targetLevel = raw.targetLevel as CefrLevel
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
  if (typeof obj.taskType === 'string' && VALID_TASK_TYPES.has(obj.taskType as PolishTaskType)) {
    value.taskType = obj.taskType as PolishTaskType
  }
  if (typeof obj.detectedSourceLanguage === 'string' && obj.detectedSourceLanguage.trim().length > 0) {
    value.detectedSourceLanguage = obj.detectedSourceLanguage.trim().slice(0, 40)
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
