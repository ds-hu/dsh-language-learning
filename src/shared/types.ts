export type InputMode = 'voice' | 'text'

export type InputModeBehavior = 'remember' | 'voice' | 'text'

export type ComposerInsertMode = 'append' | 'replace' | 'manual'

export type VoiceCallStrategy = 'single-unscripted' | 'stt-then-parallel'

export type SpeechProviderId =
  | 'azure'
  | 'openpronounce'
  | 'openpronounce-distilled'
  | 'pronunciada'

export type ManagedServiceId =
  | 'openpronounce'
  | 'openpronounce-distilled'
  | 'pronunciada'

export type ProviderTransport = 'http' | 'cli'

export type SttFallbackProvider =
  | 'none'
  | 'azure'
  | 'openpronounce'
  | 'openpronounce-distilled'

export type TtsProviderId =
  | 'auto'
  | 'azure'
  | 'openpronounce'
  | 'openpronounce-distilled'
  | 'browser'

export type PolishTaskType = 'polish' | 'translate'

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
  // Speech provider selection & shared voice settings
  speechProvider: SpeechProviderId
  sttFallback: SttFallbackProvider
  ttsProvider: TtsProviderId
  ttsEnabled: boolean
  ttsVoice: string
  // Azure Speech
  azureRegion: string
  azureEndpoint: string
  azureLanguage: string
  enableProsody: boolean
  phonemeAlphabet: PhonemeAlphabet
  // OpenPronounce (full)
  openPronounceUrl: string
  openPronounceTransport: ProviderTransport
  openPronounceCliPath: string
  // OpenPronounce (distilled)
  openPronounceDistilledUrl: string
  openPronounceDistilledTransport: ProviderTransport
  openPronounceDistilledModel: string
  // Pronunciada (moglearn/pronunciada)
  pronunciadaUrl: string
  pronunciadaTransport: ProviderTransport
  pronunciadaCliPath: string
  pronunciadaStrictness: number
  pronunciadaAllLanguages: boolean
  // Managed local runtime settings
  pythonPath: string
  // Translation & Polish Prompt
  sourceLanguage: string
  targetLanguage: string
  targetLevel: CefrLevel
  systemPrompt: string
  defaultTone: PolishTone
  explanationLanguage: ExplanationLanguage
  includeCefr: boolean
  includeVocab: boolean
  maxToolSteps: number
  // General & Interaction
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

export interface ProviderStatus {
  activeProvider: SpeechProviderId
  supportsFreeSpeech: boolean
  assessReady: boolean
  sttReady: boolean
  sttProvider: SpeechProviderId | null
  ttsProvider: 'azure' | 'openpronounce' | 'openpronounce-distilled' | 'browser'
  reason?: string
}

export type ServiceProcessState = 'stopped' | 'starting' | 'running' | 'error'

export interface LocalServiceStatus {
  id: ManagedServiceId
  installed: boolean
  version?: string
  venvPath: string
  state: ServiceProcessState
  managed: boolean
  url: string
  port: number
  pid?: number
  lastError?: string
  logs: string[]
}

export interface RuntimeEnvironmentStatus {
  pythonFound: boolean
  pythonCommand?: string
  pythonVersion?: string
  ffmpegFound: boolean
  espeakFound: boolean
  dataDir: string
  services: LocalServiceStatus[]
}

export type ServiceInstallEvent =
  | { type: 'log'; line: string; stream?: 'stdout' | 'stderr' | 'info' }
  | { type: 'done'; ok: boolean; status: RuntimeEnvironmentStatus; message?: string }
  | { type: 'error'; message: string }

export interface ModelRef {
  provider: string
  model: string
  reasoningEffort?: string
}

export interface PolishTextPayload {
  polishedText: string
  summary: string
  taskType?: PolishTaskType
  detectedSourceLanguage?: string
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
  taskType?: PolishTaskType
  detectedSourceLanguage?: string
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
  sourceLanguage?: string
  targetLanguage?: string
  targetLevel?: CefrLevel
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
  expectedIpa?: string
  heardIpa?: string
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
  provider?: SpeechProviderId
  reliable?: boolean
  unreliableReasons?: string[]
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
  providerStatus: ProviderStatus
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
