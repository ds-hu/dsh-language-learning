import type { LanguageLearningConfig, PolishTone } from './types.ts'

export const PLUGIN_ID = '@ds-hu/dsh-language-learning'
export const API_PREFIX = '/api/language-learning'
export const CREDENTIAL_RECORD_KEY = 'language-learning/azure-speech'
export const MAX_TTS_CHARS = 2000
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024 // ~6 minutes of 16 kHz mono PCM16 WAV

export const DEFAULT_SYSTEM_PROMPT = `You are an expert language writing and speaking coach embedded in a developer/work chat assistant.
The user writes or speaks a draft in {{targetLanguage}} (occasionally mixed with native-language placeholders or technical terms).

Your job:
1. Preserve the user's exact intent, technical identifiers, code snippets, file paths, commands, URLs, and requested tone ({{tone}}).
2. Produce natural, idiomatic, clear {{targetLanguage}} that sounds like a thoughtful native speaker.
3. Keep edits proportionate: do not over-rewrite sentences that already read naturally.
4. Write all explanations, summaries, vocabulary notes, and speaking tips in {{explanationLanguage}}.

Output contract (mandatory):
- You MUST deliver your result by calling the provided tools rather than replying with plain prose.
- Step 1: Call \`submit_polished_text\` with the final ready-to-send text (no surrounding quotes or markdown fences), a concise 1-sentence summary, and optional CEFR estimates.
- Step 2: If there are meaningful improvements, call \`submit_polish_report\` once with categorized edit annotations and up to 5 high-value vocabulary/collocation upgrades. If the original text is already native-level, you may skip \`submit_polish_report\`.
- After the tool calls succeed, stop without adding duplicate prose.`

export const DEFAULT_CONFIG: LanguageLearningConfig = {
  azureRegion: 'eastus',
  azureEndpoint: '',
  azureLanguage: 'en-US',
  enableProsody: true,
  phonemeAlphabet: 'IPA',
  ttsEnabled: true,
  ttsVoice: 'en-US-AndrewMultilingualNeural',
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
  labelZh: string
  labelEn: string
  prosodySupported: boolean
  defaultVoice: string
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  {
    code: 'en-US',
    labelZh: '英语（美国）',
    labelEn: 'English (US)',
    prosodySupported: true,
    defaultVoice: 'en-US-AndrewMultilingualNeural',
  },
  {
    code: 'en-GB',
    labelZh: '英语（英国）',
    labelEn: 'English (UK)',
    prosodySupported: false,
    defaultVoice: 'en-GB-SoniaNeural',
  },
  {
    code: 'en-AU',
    labelZh: '英语（澳大利亚）',
    labelEn: 'English (Australia)',
    prosodySupported: false,
    defaultVoice: 'en-AU-NatashaNeural',
  },
  {
    code: 'en-CA',
    labelZh: '英语（加拿大）',
    labelEn: 'English (Canada)',
    prosodySupported: false,
    defaultVoice: 'en-CA-ClaraNeural',
  },
  {
    code: 'en-IN',
    labelZh: '英语（印度）',
    labelEn: 'English (India)',
    prosodySupported: false,
    defaultVoice: 'en-IN-NeerjaNeural',
  },
  {
    code: 'ja-JP',
    labelZh: '日语（日本）',
    labelEn: 'Japanese (Japan)',
    prosodySupported: false,
    defaultVoice: 'ja-JP-NanamiNeural',
  },
  {
    code: 'fr-FR',
    labelZh: '法语（法国）',
    labelEn: 'French (France)',
    prosodySupported: false,
    defaultVoice: 'fr-FR-DeniseNeural',
  },
  {
    code: 'de-DE',
    labelZh: '德语（德国）',
    labelEn: 'German (Germany)',
    prosodySupported: false,
    defaultVoice: 'de-DE-KatjaNeural',
  },
  {
    code: 'es-ES',
    labelZh: '西班牙语（西班牙）',
    labelEn: 'Spanish (Spain)',
    prosodySupported: false,
    defaultVoice: 'es-ES-ElviraNeural',
  },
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
  { id: 'ja-JP-NanamiNeural', label: 'Nanami (JP · Clear)', locale: 'ja-JP' },
  { id: 'fr-FR-DeniseNeural', label: 'Denise (FR · Natural)', locale: 'fr-FR' },
  { id: 'de-DE-KatjaNeural', label: 'Katja (DE · Clear)', locale: 'de-DE' },
  { id: 'es-ES-ElviraNeural', label: 'Elvira (ES · Clear)', locale: 'es-ES' },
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
  const found = SUPPORTED_LANGUAGES.find(lang => lang.code === code)
  return found ? found.labelEn : code
}

export function renderSystemPrompt(
  template: string,
  params: {
    targetLanguage: string
    tone: PolishTone
    explanationLanguage: 'zh-CN' | 'en'
    includeCefr: boolean
    includeVocab: boolean
  },
): string {
  const explanationLabel = params.explanationLanguage === 'zh-CN' ? 'Simplified Chinese' : 'English'
  let prompt = template
    .replaceAll('{{targetLanguage}}', params.targetLanguage)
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
