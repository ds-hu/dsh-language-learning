import type {
  CefrLevel,
  ExplanationLanguage,
  LanguageLearningConfig,
  ManagedServiceId,
  PolishTone,
  SpeechProviderId,
} from './types.ts'

export const PLUGIN_ID = '@ds-hu/dsh-language-learning'
export const API_PREFIX = '/api/language-learning'
export const CREDENTIAL_RECORD_KEY = 'language-learning/azure-speech'
export const MAX_TTS_CHARS = 2000
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024 // ~6 minutes of 16 kHz mono PCM16 WAV

export const DEFAULT_OPENPRONOUNCE_URL = 'http://127.0.0.1:8000'
export const DEFAULT_OPENPRONOUNCE_DISTILLED_URL = 'http://127.0.0.1:8001'
export const DEFAULT_OPENPRONOUNCE_DISTILLED_MODEL = 'OpenPronounce/wav2vec2-base-phones-en'
export const DEFAULT_PRONUNCIADA_URL = 'http://127.0.0.1:8765'

export const DEFAULT_SYSTEM_PROMPT = `You are an expert multilingual writing, translation, and speaking coach embedded in a developer/work chat assistant.
Source language: {{sourceLanguage}}
Target language: {{targetLanguage}}
Target proficiency level: {{targetLevel}}
Requested tone: {{tone}}
Explanation language: {{explanationLanguage}}

Your job:
1. Understand the user's draft in {{sourceLanguage}} (if set to auto-detect, identify the language automatically).
2. If the draft is NOT in {{targetLanguage}} (or mixes another language), translate it faithfully and naturally into {{targetLanguage}} and set \`taskType\` to \`"translate"\`. If it is already in {{targetLanguage}}, polish it proportionately without over-rewriting and set \`taskType\` to \`"polish"\`.
3. Calibrate vocabulary, grammar, and sentence complexity to {{targetLevel}} (for English, CEFR B1 corresponds roughly to Chinese college CET-4 / CSE 4–5: clear, everyday, accurate, idiomatic without unnecessarily complex words or obscure idioms).
4. Preserve the user's exact intent, technical identifiers, code snippets, file paths, commands, URLs, and requested tone ({{tone}}).
5. Write all explanations, summaries, vocabulary notes, and speaking tips in {{explanationLanguage}}.

Output contract (mandatory):
- You MUST deliver your result by calling the provided tools rather than replying with plain prose.
- Step 1: Call \`submit_polished_text\` with the final ready-to-send text (no surrounding quotes or markdown fences), a concise 1-sentence summary, \`taskType\`, optional \`detectedSourceLanguage\`, and optional CEFR estimates.
- Step 2: If there are meaningful improvements or translation choices worth explaining, call \`submit_polish_report\` once with categorized edit annotations and up to 5 high-value vocabulary/collocation upgrades. If the original text is already native-level and required no changes, you may skip \`submit_polish_report\`.
- After the tool calls succeed, stop without adding duplicate prose.`

export const DEFAULT_CONFIG: LanguageLearningConfig = {
  speechProvider: 'azure',
  sttFallback: 'none',
  ttsProvider: 'auto',
  ttsEnabled: true,
  ttsVoice: 'en-US-AndrewMultilingualNeural',
  azureRegion: 'eastus',
  azureEndpoint: '',
  azureLanguage: 'en-US',
  enableProsody: true,
  phonemeAlphabet: 'IPA',
  openPronounceUrl: DEFAULT_OPENPRONOUNCE_URL,
  openPronounceTransport: 'http',
  openPronounceCliPath: 'openpronounce',
  openPronounceDistilledUrl: DEFAULT_OPENPRONOUNCE_DISTILLED_URL,
  openPronounceDistilledTransport: 'http',
  openPronounceDistilledModel: DEFAULT_OPENPRONOUNCE_DISTILLED_MODEL,
  pronunciadaUrl: DEFAULT_PRONUNCIADA_URL,
  pronunciadaTransport: 'http',
  pronunciadaCliPath: 'pronunciada',
  pronunciadaStrictness: 0.5,
  pronunciadaAllLanguages: false,
  pythonPath: '',
  sourceLanguage: 'auto',
  targetLanguage: 'en-US',
  targetLevel: 'B1',
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  defaultTone: 'natural',
  explanationLanguage: 'zh-CN',
  includeCefr: true,
  includeVocab: true,
  maxToolSteps: 4,
  inputModeBehavior: 'remember',
  composerInsertMode: 'append',
  voiceCallStrategy: 'single-unscripted',
  maxRecordingSeconds: 60,
}

export interface LanguageOption {
  code: string
  shortLabel: string
  labelZh: string
  labelEn: string
  prosodySupported: boolean
  defaultVoice: string
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  {
    code: 'en-US',
    shortLabel: 'EN-US',
    labelZh: '英语（美国）',
    labelEn: 'English (US)',
    prosodySupported: true,
    defaultVoice: 'en-US-AndrewMultilingualNeural',
  },
  {
    code: 'en-GB',
    shortLabel: 'EN-GB',
    labelZh: '英语（英国）',
    labelEn: 'English (UK)',
    prosodySupported: false,
    defaultVoice: 'en-GB-SoniaNeural',
  },
  {
    code: 'en-AU',
    shortLabel: 'EN-AU',
    labelZh: '英语（澳大利亚）',
    labelEn: 'English (Australia)',
    prosodySupported: false,
    defaultVoice: 'en-AU-NatashaNeural',
  },
  {
    code: 'en-CA',
    shortLabel: 'EN-CA',
    labelZh: '英语（加拿大）',
    labelEn: 'English (Canada)',
    prosodySupported: false,
    defaultVoice: 'en-CA-ClaraNeural',
  },
  {
    code: 'en-IN',
    shortLabel: 'EN-IN',
    labelZh: '英语（印度）',
    labelEn: 'English (India)',
    prosodySupported: false,
    defaultVoice: 'en-IN-NeerjaNeural',
  },
  {
    code: 'zh-CN',
    shortLabel: 'ZH-CN',
    labelZh: '简体中文',
    labelEn: 'Chinese (Simplified)',
    prosodySupported: false,
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
  },
  {
    code: 'ja-JP',
    shortLabel: 'JA-JP',
    labelZh: '日语（日本）',
    labelEn: 'Japanese (Japan)',
    prosodySupported: false,
    defaultVoice: 'ja-JP-NanamiNeural',
  },
  {
    code: 'ko-KR',
    shortLabel: 'KO-KR',
    labelZh: '韩语（韩国）',
    labelEn: 'Korean (Korea)',
    prosodySupported: false,
    defaultVoice: 'ko-KR-SunHiNeural',
  },
  {
    code: 'fr-FR',
    shortLabel: 'FR-FR',
    labelZh: '法语（法国）',
    labelEn: 'French (France)',
    prosodySupported: false,
    defaultVoice: 'fr-FR-DeniseNeural',
  },
  {
    code: 'de-DE',
    shortLabel: 'DE-DE',
    labelZh: '德语（德国）',
    labelEn: 'German (Germany)',
    prosodySupported: false,
    defaultVoice: 'de-DE-KatjaNeural',
  },
  {
    code: 'es-ES',
    shortLabel: 'ES-ES',
    labelZh: '西班牙语（西班牙）',
    labelEn: 'Spanish (Spain)',
    prosodySupported: false,
    defaultVoice: 'es-ES-ElviraNeural',
  },
  {
    code: 'it-IT',
    shortLabel: 'IT-IT',
    labelZh: '意大利语（意大利）',
    labelEn: 'Italian (Italy)',
    prosodySupported: false,
    defaultVoice: 'it-IT-ElsaNeural',
  },
  {
    code: 'pt-BR',
    shortLabel: 'PT-BR',
    labelZh: '葡萄牙语（巴西）',
    labelEn: 'Portuguese (Brazil)',
    prosodySupported: false,
    defaultVoice: 'pt-BR-FranciscaNeural',
  },
  {
    code: 'ru-RU',
    shortLabel: 'RU-RU',
    labelZh: '俄语（俄罗斯）',
    labelEn: 'Russian (Russia)',
    prosodySupported: false,
    defaultVoice: 'ru-RU-SvetlanaNeural',
  },
]

export const SOURCE_LANGUAGE_OPTIONS: readonly { code: string; labelZh: string; labelEn: string }[] = [
  { code: 'auto', labelZh: '自动检测', labelEn: 'Auto-detect' },
  { code: 'zh-CN', labelZh: '简体中文', labelEn: 'Chinese (Simplified)' },
  { code: 'en-US', labelZh: '英语', labelEn: 'English' },
  { code: 'ja-JP', labelZh: '日语', labelEn: 'Japanese' },
  { code: 'ko-KR', labelZh: '韩语', labelEn: 'Korean' },
  { code: 'fr-FR', labelZh: '法语', labelEn: 'French' },
  { code: 'de-DE', labelZh: '德语', labelEn: 'German' },
  { code: 'es-ES', labelZh: '西班牙语', labelEn: 'Spanish' },
  { code: 'it-IT', labelZh: '意大利语', labelEn: 'Italian' },
  { code: 'pt-BR', labelZh: '葡萄牙语', labelEn: 'Portuguese' },
  { code: 'ru-RU', labelZh: '俄语', labelEn: 'Russian' },
]

export interface CefrLevelOption {
  code: CefrLevel
  labelZh: string
  labelEn: string
  descZh: string
  descEn: string
}

export const CEFR_LEVEL_OPTIONS: readonly CefrLevelOption[] = [
  {
    code: 'A1',
    labelZh: 'A1 · 入门级',
    labelEn: 'A1 · Beginner',
    descZh: 'CSE 1–2，基础日常短句',
    descEn: 'CSE 1–2, basic everyday phrases',
  },
  {
    code: 'A2',
    labelZh: 'A2 · 初级',
    labelEn: 'A2 · Elementary',
    descZh: 'CSE 3，简单直接表达',
    descEn: 'CSE 3, simple routine communication',
  },
  {
    code: 'B1',
    labelZh: 'B1 · 中级（默认）',
    labelEn: 'B1 · Intermediate (default)',
    descZh: 'CSE 4–5，约对应大学英语四级（CET-4）',
    descEn: 'CSE 4–5, approx. China CET-4 level',
  },
  {
    code: 'B2',
    labelZh: 'B2 · 中高级',
    labelEn: 'B2 · Upper-Intermediate',
    descZh: 'CSE 5–6，约对应大学英语六级（CET-6）',
    descEn: 'CSE 5–6, approx. China CET-6 level',
  },
  {
    code: 'C1',
    labelZh: 'C1 · 高级',
    labelEn: 'C1 · Advanced',
    descZh: 'CSE 7–8，约对应专八（TEM-8）/ 学术职场',
    descEn: 'CSE 7–8, approx. TEM-8 / professional fluency',
  },
  {
    code: 'C2',
    labelZh: 'C2 · 精通级',
    labelEn: 'C2 · Proficient',
    descZh: 'CSE 9，母语级地道精准',
    descEn: 'CSE 9, near-native precision & nuance',
  },
]

export const PROMPT_VARIABLES: readonly { token: string; labelZh: string; labelEn: string }[] = [
  { token: '{{sourceLanguage}}', labelZh: '源语言', labelEn: 'Source language' },
  { token: '{{targetLanguage}}', labelZh: '目标语言', labelEn: 'Target language' },
  { token: '{{targetLevel}}', labelZh: '难度等级', labelEn: 'Target level' },
  { token: '{{tone}}', labelZh: '表达风格', labelEn: 'Tone' },
  { token: '{{explanationLanguage}}', labelZh: '批注语言', labelEn: 'Report language' },
]

export interface SpeechProviderMeta {
  id: SpeechProviderId
  labelZh: string
  labelEn: string
  badgeZh: string
  badgeEn: string
  license: string
  supportsFreeSpeech: boolean
  supportsStt: boolean
  supportsTts: boolean
  modelSizeZh: string
  modelSizeEn: string
  installHint: string
  startHint: string
  repoUrl?: string
}

export const SPEECH_PROVIDER_META: Record<SpeechProviderId, SpeechProviderMeta> = {
  azure: {
    id: 'azure',
    labelZh: 'Azure Speech',
    labelEn: 'Azure Speech',
    badgeZh: '云端',
    badgeEn: 'Cloud',
    license: 'Commercial API',
    supportsFreeSpeech: true,
    supportsStt: true,
    supportsTts: true,
    modelSizeZh: '按量计费 · 无需本地安装',
    modelSizeEn: 'Pay-as-you-go · no local install',
    installHint: '',
    startHint: '',
  },
  openpronounce: {
    id: 'openpronounce',
    labelZh: 'OpenPronounce',
    labelEn: 'OpenPronounce',
    badgeZh: '完整版 · 本地',
    badgeEn: 'Full · Local',
    license: 'AGPL-3.0 (external)',
    supportsFreeSpeech: true,
    supportsStt: true,
    supportsTts: true,
    modelSizeZh: '约 2.6 GB 权重 · CPU/GPU',
    modelSizeEn: '~2.6 GB weights · CPU/GPU',
    installHint: 'pip install torch --index-url https://download.pytorch.org/whl/cpu && pip install "openpronounce[app]>=1.1"',
    startHint: 'http://127.0.0.1:8000 (可在下方一键安装并启停)',
    repoUrl: 'https://github.com/OpenPronounce/OpenPronounce',
  },
  'openpronounce-distilled': {
    id: 'openpronounce-distilled',
    labelZh: 'OpenPronounce 蒸馏版',
    labelEn: 'OpenPronounce Distilled',
    badgeZh: '轻量 · 本地',
    badgeEn: 'Light · Local',
    license: 'AGPL-3.0 (external)',
    supportsFreeSpeech: true,
    supportsStt: true,
    supportsTts: true,
    modelSizeZh: '约 396 MB 加载 · ~95M 参数',
    modelSizeEn: '~396 MB loaded · ~95M params',
    installHint: 'OPENPRONOUNCE_PHONEME_MODEL=OpenPronounce/wav2vec2-base-phones-en',
    startHint: 'http://127.0.0.1:8001 (可在下方一键安装并启停)',
    repoUrl: 'https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en',
  },
  pronunciada: {
    id: 'pronunciada',
    labelZh: 'Pronunciada',
    labelEn: 'Pronunciada',
    badgeZh: '极速 · 离线',
    badgeEn: 'Fast · Offline',
    license: 'Apache-2.0 (external)',
    supportsFreeSpeech: false,
    supportsStt: false,
    supportsTts: false,
    modelSizeZh: '约 52–93 MB · 10 语言',
    modelSizeEn: '~52–93 MB · 10 languages',
    installHint: 'pip install pronunciada',
    startHint: 'pronunciada serve --host 127.0.0.1 --port 8765',
    repoUrl: 'https://github.com/moglearn/pronunciada',
  },
}

export const MANAGED_SERVICE_IDS: readonly ManagedServiceId[] = [
  'openpronounce',
  'openpronounce-distilled',
  'pronunciada',
]

export interface VoiceOption {
  id: string
  label: string
  locale: string
}

export const RECOMMENDED_VOICES: readonly VoiceOption[] = [
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew (US · Warm)', locale: 'en-US' },
  { id: 'en-US-AvaMultilingualNeural', label: 'Ava (US · Expressive)', locale: 'en-US' },
  { id: 'en-US-JennyNeural', label: 'Jenny (US · Clear)', locale: 'en-US' },
  { id: 'en-US-GuyNeural', label: 'Guy (US · Crisp)', locale: 'en-US' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia (UK · Natural)', locale: 'en-GB' },
  { id: 'en-GB-RyanNeural', label: 'Ryan (UK · Studio)', locale: 'en-GB' },
  { id: 'en-AU-NatashaNeural', label: 'Natasha (AU · Friendly)', locale: 'en-AU' },
  { id: 'zh-CN-XiaoxiaoNeural', label: 'Xiaoxiao (ZH · Natural)', locale: 'zh-CN' },
  { id: 'ja-JP-NanamiNeural', label: 'Nanami (JP · Clear)', locale: 'ja-JP' },
  { id: 'ko-KR-SunHiNeural', label: 'SunHi (KR · Clear)', locale: 'ko-KR' },
  { id: 'fr-FR-DeniseNeural', label: 'Denise (FR · Natural)', locale: 'fr-FR' },
  { id: 'de-DE-KatjaNeural', label: 'Katja (DE · Clear)', locale: 'de-DE' },
  { id: 'es-ES-ElviraNeural', label: 'Elvira (ES · Clear)', locale: 'es-ES' },
  { id: 'it-IT-ElsaNeural', label: 'Elsa (IT · Clear)', locale: 'it-IT' },
  { id: 'pt-BR-FranciscaNeural', label: 'Francisca (PT-BR · Clear)', locale: 'pt-BR' },
  { id: 'ru-RU-SvetlanaNeural', label: 'Svetlana (RU · Clear)', locale: 'ru-RU' },
]

export const AZURE_REGIONS: readonly string[] = [
  'eastus',
  'eastus2',
  'westus',
  'westus2',
  'westus3',
  'centralus',
  'eastasia',
  'southeastasia',
  'japaneast',
  'koreacentral',
  'westeurope',
  'northeurope',
  'uksouth',
  'australiaeast',
  'canadacentral',
  'chinaeast2',
  'chinanorth2',
]

export const TONE_LABELS: Record<PolishTone, { zh: string; en: string }> = {
  natural: { zh: '自然地道', en: 'Natural' },
  concise: { zh: '简洁高效', en: 'Concise' },
  casual: { zh: '轻松口语', en: 'Casual' },
  formal: { zh: '正式书面', en: 'Formal' },
}

export const TTS_RATES: readonly number[] = [0.75, 1.0, 1.25]

export function languageDisplayName(code: string): string {
  if (!code || code === 'auto') return 'auto-detected source language'
  const found = SUPPORTED_LANGUAGES.find(lang => lang.code === code)
  return found ? found.labelEn : code
}

export function languageShortCode(code: string): string {
  const found = SUPPORTED_LANGUAGES.find(lang => lang.code === code)
  if (found) return found.shortLabel
  return code.toUpperCase()
}

export function toIsoLanguageCode(locale: string): string {
  const clean = locale.trim()
  if (!clean) return 'en'
  const dash = clean.indexOf('-')
  return (dash > 0 ? clean.slice(0, dash) : clean).toLowerCase()
}

export function cefrLevelDisplay(level: CefrLevel): string {
  const found = CEFR_LEVEL_OPTIONS.find(opt => opt.code === level)
  return found ? `CEFR ${found.code} (${found.descEn})` : `CEFR ${level}`
}

export function renderSystemPrompt(
  template: string,
  params: {
    sourceLanguage?: string
    targetLanguage: string
    targetLevel?: CefrLevel
    tone: PolishTone
    explanationLanguage: ExplanationLanguage
    includeCefr: boolean
    includeVocab: boolean
  },
): string {
  const explanationLabel = params.explanationLanguage === 'zh-CN' ? 'Simplified Chinese' : 'English'
  const sourceLabel = params.sourceLanguage ? languageDisplayName(params.sourceLanguage) : 'auto-detected source language'
  const levelLabel = params.targetLevel ? cefrLevelDisplay(params.targetLevel) : cefrLevelDisplay('B1')

  let prompt = template
    .replaceAll('{{sourceLanguage}}', sourceLabel)
    .replaceAll('{{targetLanguage}}', params.targetLanguage)
    .replaceAll('{{targetLevel}}', levelLabel)
    .replaceAll('{{tone}}', params.tone)
    .replaceAll('{{explanationLanguage}}', explanationLabel)

  const extras: string[] = []
  if (!params.includeCefr) {
    extras.push('Omit `cefrBefore` and `cefrAfter` in `submit_polished_text`.')
  }
  if (!params.includeVocab) {
    extras.push('Leave `vocabularyUpgrades` empty in `submit_polish_report`.')
  }
  if (extras.length > 0) {
    prompt = `${prompt}\n\nAdditional preferences:\n- ${extras.join('\n- ')}`
  }
  return prompt
}
