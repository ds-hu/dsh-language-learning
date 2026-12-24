export type InputMode = 'voice' | 'text'

export type InputModeBehavior = 'remember' | 'voice' | 'text'

export type ComposerInsertMode = 'append' | 'replace' | 'manual'

export type VoiceCallStrategy = 'single-unscripted' | 'stt-then-parallel'

export type PolishTone = 'natural' | 'concise' | 'casual' | 'formal'

export type ExplanationLanguage = 'zh-CN' | 'en'

export type PhonemeAlphabet = 'IPA' | 'SAPI'

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'

export type AnnotationCategory =
  | 'grammar'
  | 'word_choice'
  | 'naturalness'
  | 'clarity'
  | 'punctuation'
  | 'spelling'

export type AnnotationSeverity = 'minor' | 'important'

export type WordErrorType =
  | 'None'
  | 'Omission'
  | 'Insertion'
  | 'Mispronunciation'
  | 'UnexpectedBreak'
  | 'MissingBreak'
  | 'Monotone'

export type ScoreBand = 'good' | 'fair' | 'poor'

export interface LanguageLearningConfig {
  azureRegion: string
  azureEndpoint: string
  azureLanguage: string
  enableProsody: boolean
  phonemeAlphabet: PhonemeAlphabet
  ttsEnabled: boolean
  ttsVoice: string
  systemPrompt: string
  defaultTone: PolishTone
  explanationLanguage: ExplanationLanguage
  includeCefr: boolean
  includeVocab: boolean
  maxToolSteps: number
  inputModeBehavior: InputModeBehavior
  composerInsertMode: ComposerInsertMode
  voiceCallStrategy: VoiceCallStrategy
  maxRecordingSeconds: number
}

export interface AzureCredentialStatus {
  configured: boolean
  masked?: string
  source?: string
  writable: boolean
}

export interface ModelRef {
  provider: string
  model: string
  reasoningEffort?: string
}

export interface PolishTextPayload {
  polishedText: string
  summary: string
  detectedTone?: PolishTone
  cefrBefore?: CefrLevel
  cefrAfter?: CefrLevel
}

export interface PolishAnnotation {
  original: string
  revised: string
  category: AnnotationCategory
  severity: AnnotationSeverity
  explanation: string
}

export interface VocabularyUpgrade {
  basic: string
  better: string
  note: string
}

export interface PolishReportPayload {
  annotations: PolishAnnotation[]
  vocabularyUpgrades: VocabularyUpgrade[]
  speakingTip?: string
}

export interface PolishResult {
  originalText: string
  polishedText: string
  summary: string
  detectedTone?: PolishTone
  cefrBefore?: CefrLevel
  cefrAfter?: CefrLevel
  annotations: PolishAnnotation[]
  vocabularyUpgrades: VocabularyUpgrade[]
  speakingTip?: string
  fallbackFromPlainText?: boolean
}

export type PolishStreamEvent =
  | { type: 'text_ready'; data: PolishTextPayload; fallbackFromPlainText?: boolean }
  | { type: 'report_ready'; data: PolishReportPayload }
  | { type: 'done'; result: PolishResult }
  | { type: 'error'; code: string; message: string }

export interface PolishRequestBody {
  text: string
  provider: string
  model: string
  reasoningEffort?: string
  tone?: PolishTone
  explanationLanguage?: ExplanationLanguage
  source?: InputMode
}

export interface NBestPhoneme {
  phoneme: string
  score: number
}

export interface PhonemeAssessment {
  phoneme: string
  accuracyScore: number
  offsetMs: number
  durationMs: number
  nbestPhonemes: NBestPhoneme[]
}

export interface SyllableAssessment {
  syllable: string
  grapheme: string
  accuracyScore: number
  offsetMs: number
  durationMs: number
}

export interface ProsodyFeedback {
  breakErrors: string[]
  breakLengthMs?: number
  intonationErrors: string[]
  monotoneConfidence?: number
}

export interface WordAssessment {
  word: string
  accuracyScore: number
  errorType: WordErrorType
  offsetMs: number
  durationMs: number
  syllables: SyllableAssessment[]
  phonemes: PhonemeAssessment[]
  prosody?: ProsodyFeedback
}

export interface PronunciationResult {
  transcript: string
  referenceText: string
  language: string
  isScripted: boolean
  prosodySupported: boolean
  pronScore: number
  accuracyScore: number
  fluencyScore: number
  completenessScore?: number
  prosodyScore?: number
  words: WordAssessment[]
  durationMs: number
  assessedAt: number
}

export interface ShadowAttempt {
  id: string
  result: PronunciationResult
  audioUrl?: string
  deltaPronScore?: number
}

export interface ConfigResponse {
  config: LanguageLearningConfig
  credentialStatus: AzureCredentialStatus
  configWritable: boolean
}

export interface DiffToken {
  kind: 'equal' | 'delete' | 'insert'
  value: string
}

export interface ApiErrorBody {
  code: string
  message: string
}
