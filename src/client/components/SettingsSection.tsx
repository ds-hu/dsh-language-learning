import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AZURE_REGIONS,
  CEFR_LEVEL_OPTIONS,
  DEFAULT_CONFIG,
  DEFAULT_SYSTEM_PROMPT,
  PROMPT_VARIABLES,
  RECOMMENDED_VOICES,
  SOURCE_LANGUAGE_OPTIONS,
  SPEECH_PROVIDER_META,
  SUPPORTED_LANGUAGES,
  TONE_LABELS,
  languageDisplayName,
  renderSystemPrompt,
} from '../../shared/defaults.ts'
import type {
  AzureCredentialStatus,
  CefrLevel,
  ComposerInsertMode,
  ExplanationLanguage,
  InputModeBehavior,
  LanguageLearningConfig,
  PhonemeAlphabet,
  PolishTone,
  ProviderTransport,
  SpeechProviderId,
  SttFallbackProvider,
  TtsProviderId,
  VoiceCallStrategy,
} from '../../shared/types.ts'
import {
  clearAzureKey,
  fetchConfig,
  saveAzureKey,
  saveConfig,
  testProviderConnection,
} from '../api.ts'
import { notifyConfigUpdated } from '../config-events.ts'
import type { TranslateFn } from '../locales.ts'
import { readStorage, removeStorage, writeStorage } from '../storage.ts'
import { ServiceManagerCard } from './ServiceManagerCard.tsx'

export interface SettingsSectionProps {
  t: TranslateFn
  lang?: 'zh' | 'en'
}

type SettingsTab = 'speech' | 'prompt' | 'general'

const MIC_STORAGE_KEY = 'dsh.language-learning.micId'
const PROVIDER_ORDER: readonly SpeechProviderId[] = [
  'azure',
  'openpronounce',
  'openpronounce-distilled',
  'pronunciada',
]

export function SettingsSection({ t, lang = 'zh' }: SettingsSectionProps) {
  const [tab, setTab] = useState<SettingsTab>('speech')
  const [config, setConfig] = useState<LanguageLearningConfig>({ ...DEFAULT_CONFIG })
  const [credStatus, setCredStatus] = useState<AzureCredentialStatus>({ configured: false, writable: true })
  const [configWritable, setConfigWritable] = useState(true)
  const [keyInput, setKeyInput] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [keyNotice, setKeyNotice] = useState<{ tone: 'good' | 'error'; text: string } | null>(null)
  const [testNotice, setTestNotice] = useState<{ tone: 'good' | 'error'; text: string } | null>(null)
  const [testing, setTesting] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState('')
  const [resetHint, setResetHint] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [mics, setMics] = useState<Array<{ deviceId: string; label: string }>>([])
  const [micId, setMicId] = useState(() => readStorage(MIC_STORAGE_KEY) ?? '')
  const promptRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    fetchConfig(ctrl.signal)
      .then((res) => {
        setConfig(res.config)
        setCredStatus(res.credentialStatus)
        setConfigWritable(res.configWritable)
      })
      .catch(() => {
        // Keep defaults on transient fetch failure.
      })
    return () => ctrl.abort()
  }, [])

  useEffect(() => {
    if (tab !== 'general' || typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return
    navigator.mediaDevices.enumerateDevices()
      .then((devices) => {
        const inputs = devices
          .filter(d => d.kind === 'audioinput')
          .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }))
        setMics(inputs)
      })
      .catch(() => undefined)
  }, [tab])

  const patch = <K extends keyof LanguageLearningConfig>(key: K, value: LanguageLearningConfig[K]): void => {
    setConfig(prev => ({ ...prev, [key]: value }))
    setDirty(true)
    setSaveState('idle')
    setResetHint(false)
  }

  const handleSaveConfig = async (): Promise<void> => {
    setSaveState('saving')
    setSaveError('')
    try {
      const res = await saveConfig(config)
      setConfig(res.config)
      setCredStatus(res.credentialStatus)
      setConfigWritable(res.configWritable)
      setDirty(false)
      setSaveState('saved')
      notifyConfigUpdated()
    } catch (error) {
      setSaveState('error')
      setSaveError(error instanceof Error ? error.message : String(error))
    }
  }

  const handleSaveKey = async (): Promise<void> => {
    if (!keyInput.trim()) return
    setKeyNotice(null)
    try {
      const res = await saveAzureKey(keyInput.trim())
      setCredStatus(res.credentialStatus)
      setKeyInput('')
      setConfirmClear(false)
      setKeyNotice({ tone: 'good', text: t('settings.azure.keySaved') })
      notifyConfigUpdated()
    } catch (error) {
      setKeyNotice({ tone: 'error', text: error instanceof Error ? error.message : String(error) })
    }
  }

  const handleClearKey = async (): Promise<void> => {
    setKeyNotice(null)
    try {
      const res = await clearAzureKey()
      setCredStatus(res.credentialStatus)
      setConfirmClear(false)
      setKeyNotice({ tone: 'good', text: t('settings.azure.keyCleared') })
      notifyConfigUpdated()
    } catch (error) {
      setKeyNotice({ tone: 'error', text: error instanceof Error ? error.message : String(error) })
    }
  }

  const handleTestProvider = async (): Promise<void> => {
    setTesting(true)
    setTestNotice(null)
    try {
      const provider = config.speechProvider
      const res = await testProviderConnection({
        provider,
        ...(provider === 'azure'
          ? {
            ...(keyInput.trim() ? { key: keyInput.trim() } : {}),
            region: config.azureRegion,
            endpoint: config.azureEndpoint,
          }
          : provider === 'openpronounce'
            ? {
              url: config.openPronounceUrl,
              transport: config.openPronounceTransport,
              cliPath: config.openPronounceCliPath,
            }
            : provider === 'openpronounce-distilled'
              ? {
                url: config.openPronounceDistilledUrl,
                transport: config.openPronounceDistilledTransport,
                cliPath: config.openPronounceCliPath,
                distilledModel: config.openPronounceDistilledModel,
              }
              : {
                url: config.pronunciadaUrl,
                transport: config.pronunciadaTransport,
                cliPath: config.pronunciadaCliPath,
                strictness: config.pronunciadaStrictness,
              }),
      })
      const extraBits = [res.version ? `v${res.version}` : '', res.detail ?? ''].filter(Boolean).join(' · ')
      setTestNotice({
        tone: 'good',
        text: t('settings.provider.testOk', {
          ms: res.latencyMs,
          extra: extraBits ? ` · ${extraBits}` : '',
        }),
      })
    } catch (error) {
      setTestNotice({ tone: 'error', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setTesting(false)
    }
  }

  const insertPromptVariable = (token: string): void => {
    const el = promptRef.current
    const current = config.systemPrompt
    if (!el) {
      patch('systemPrompt', `${current}${token}`)
      return
    }
    const start = el.selectionStart ?? current.length
    const end = el.selectionEnd ?? current.length
    const next = `${current.slice(0, start)}${token}${current.slice(end)}`
    patch('systemPrompt', next)
    window.requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const renderedPreview = useMemo(
    () => renderSystemPrompt(config.systemPrompt, {
      sourceLanguage: config.sourceLanguage,
      targetLanguage: languageDisplayName(config.targetLanguage),
      targetLevel: config.targetLevel,
      tone: config.defaultTone,
      explanationLanguage: config.explanationLanguage,
      includeCefr: config.includeCefr,
      includeVocab: config.includeVocab,
    }),
    [
      config.systemPrompt,
      config.sourceLanguage,
      config.targetLanguage,
      config.targetLevel,
      config.defaultTone,
      config.explanationLanguage,
      config.includeCefr,
      config.includeVocab,
    ],
  )

  const selectedLevelOption = CEFR_LEVEL_OPTIONS.find(o => o.code === config.targetLevel)
  const activeProvider = config.speechProvider

  return (
    <div className="ll-settings">
      <div className="ll-settings-header">
        <h2>{t('settings.title')}</h2>
        <p>{t('settings.subtitle')}</p>
      </div>

      {!configWritable ? (
        <div className="ll-notice" data-tone="warn">
          <span>{t('settings.readonly')}</span>
        </div>
      ) : null}

      <div className="ll-tabs" role="tablist">
        {(['speech', 'prompt', 'general'] as const).map(id => (
          <button
            key={id}
            type="button"
            role="tab"
            className="ll-tab-btn"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {t(`settings.tab.${id}`)}
          </button>
        ))}
      </div>

      {tab === 'speech' ? (
        <div className="ll-settings-card" role="tabpanel">
          <div className="ll-field">
            <div className="ll-field-label">{t('settings.provider.title')}</div>
            <p className="ll-field-hint">{t('settings.provider.subtitle')}</p>
            <div className="ll-provider-grid" role="radiogroup" aria-label={t('settings.provider.title')}>
              {PROVIDER_ORDER.map((id) => {
                const meta = SPEECH_PROVIDER_META[id]
                const active = activeProvider === id
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className="ll-provider-card"
                    data-active={active ? 'true' : 'false'}
                    onClick={() => {
                      patch('speechProvider', id)
                      setTestNotice(null)
                    }}
                  >
                    <div className="ll-provider-card-top">
                      <strong>{lang === 'zh' ? meta.labelZh : meta.labelEn}</strong>
                      <span className="ll-pill" data-band={active ? 'accent' : undefined}>
                        {lang === 'zh' ? meta.badgeZh : meta.badgeEn}
                      </span>
                    </div>
                    <div className="ll-provider-card-meta">
                      {lang === 'zh' ? meta.modelSizeZh : meta.modelSizeEn}
                    </div>
                    <div className="ll-provider-caps">
                      <span className="ll-cap-tag">
                        {meta.supportsFreeSpeech ? t('settings.provider.capFree') : t('settings.provider.capNeedStt')}
                      </span>
                      <span className="ll-cap-tag">{t('settings.provider.capScripted')}</span>
                      {meta.supportsStt ? <span className="ll-cap-tag">{t('settings.provider.capStt')}</span> : null}
                      {meta.supportsTts ? <span className="ll-cap-tag">{t('settings.provider.capTts')}</span> : null}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {activeProvider === 'azure' ? (
            <>
              <div className="ll-field">
                <div className="ll-field-row">
                  <label className="ll-field-label" htmlFor="ll-azure-key">{t('settings.azure.keyTitle')}</label>
                  <span className="ll-pill" data-band={credStatus.configured ? 'good' : 'fair'}>
                    {credStatus.configured
                      ? `${t('settings.azure.keyConfigured')}${credStatus.masked ? ` · ${credStatus.masked}` : ''}`
                      : t('settings.azure.keyMissing')}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    id="ll-azure-key"
                    type="password"
                    className="ll-input"
                    style={{ flex: '1 1 220px' }}
                    placeholder={t('settings.azure.keyPlaceholder')}
                    value={keyInput}
                    autoComplete="off"
                    onChange={e => setKeyInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="ll-btn ll-btn-tonal"
                    disabled={!keyInput.trim() || !credStatus.writable}
                    onClick={() => void handleSaveKey()}
                  >
                    {t('settings.azure.keySave')}
                  </button>
                  {credStatus.configured ? (
                    confirmClear ? (
                      <>
                        <button
                          type="button"
                          className="ll-btn ll-btn-danger"
                          disabled={!credStatus.writable}
                          onClick={() => void handleClearKey()}
                        >
                          {t('settings.azure.keyClearConfirm')}
                        </button>
                        <button type="button" className="ll-btn" onClick={() => setConfirmClear(false)}>
                          {t('action.cancel')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="ll-btn ll-btn-danger"
                        disabled={!credStatus.writable}
                        onClick={() => setConfirmClear(true)}
                      >
                        {t('settings.azure.keyClear')}
                      </button>
                    )
                  ) : null}
                </div>
                <p className="ll-field-hint">{t('settings.azure.keyHint')}</p>
                {keyNotice ? (
                  <div className="ll-notice" data-tone={keyNotice.tone}><span>{keyNotice.text}</span></div>
                ) : null}
              </div>

              <div className="ll-grid-2">
                <div className="ll-field">
                  <label className="ll-field-label" htmlFor="ll-azure-region">{t('settings.azure.region')}</label>
                  <select
                    id="ll-azure-region"
                    className="ll-select"
                    value={config.azureRegion}
                    onChange={e => patch('azureRegion', e.target.value)}
                  >
                    {!AZURE_REGIONS.includes(config.azureRegion) ? (
                      <option value={config.azureRegion}>{config.azureRegion}</option>
                    ) : null}
                    {AZURE_REGIONS.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>

                <div className="ll-field">
                  <label className="ll-field-label" htmlFor="ll-alphabet">{t('settings.azure.alphabet')}</label>
                  <select
                    id="ll-alphabet"
                    className="ll-select"
                    value={config.phonemeAlphabet}
                    onChange={e => patch('phonemeAlphabet', e.target.value as PhonemeAlphabet)}
                  >
                    <option value="IPA">IPA (International)</option>
                    <option value="SAPI">SAPI (Microsoft)</option>
                  </select>
                </div>
              </div>

              <div className="ll-field">
                <label className="ll-field-label" htmlFor="ll-azure-endpoint">{t('settings.azure.endpoint')}</label>
                <input
                  id="ll-azure-endpoint"
                  type="url"
                  className="ll-input"
                  placeholder={t('settings.azure.endpointPlaceholder')}
                  value={config.azureEndpoint}
                  onChange={e => patch('azureEndpoint', e.target.value)}
                />
                <p className="ll-field-hint">{t('settings.azure.endpointHint')}</p>
              </div>

              <div className="ll-field-row">
                <div style={{ cursor: 'pointer' }} onClick={() => patch('enableProsody', !config.enableProsody)}>
                  <div id="ll-lbl-prosody" className="ll-field-label">{t('settings.azure.prosody')}</div>
                  <p className="ll-field-hint">{t('settings.azure.prosodyHint')}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-labelledby="ll-lbl-prosody"
                  aria-checked={config.enableProsody}
                  className="ll-switch"
                  onClick={() => patch('enableProsody', !config.enableProsody)}
                />
              </div>
            </>
          ) : null}

          {activeProvider === 'openpronounce' ? (
            <>
              <div className="ll-grid-2">
                <div className="ll-field">
                  <label className="ll-field-label" htmlFor="ll-op-transport">{t('settings.provider.transport')}</label>
                  <select
                    id="ll-op-transport"
                    className="ll-select"
                    value={config.openPronounceTransport}
                    onChange={e => patch('openPronounceTransport', e.target.value as ProviderTransport)}
                  >
                    <option value="http">{t('settings.provider.transportHttp')}</option>
                    <option value="cli">{t('settings.provider.transportCli')}</option>
                  </select>
                </div>
                {config.openPronounceTransport === 'http' ? (
                  <div className="ll-field">
                    <label className="ll-field-label" htmlFor="ll-op-url">{t('settings.provider.url')}</label>
                    <input
                      id="ll-op-url"
                      type="url"
                      className="ll-input"
                      value={config.openPronounceUrl}
                      onChange={e => patch('openPronounceUrl', e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="ll-field">
                    <label className="ll-field-label" htmlFor="ll-op-cli">{t('settings.provider.cliPath')}</label>
                    <input
                      id="ll-op-cli"
                      type="text"
                      className="ll-input"
                      value={config.openPronounceCliPath}
                      onChange={e => patch('openPronounceCliPath', e.target.value)}
                    />
                  </div>
                )}
              </div>
              <ServiceManagerCard
                serviceId="openpronounce"
                pythonPath={config.pythonPath}
                onPythonPathChange={val => patch('pythonPath', val)}
                onServiceRunning={url => patch('openPronounceUrl', url)}
                lang={lang}
                t={t}
              />
            </>
          ) : null}

          {activeProvider === 'openpronounce-distilled' ? (
            <>
              <div className="ll-grid-2">
                <div className="ll-field">
                  <label className="ll-field-label" htmlFor="ll-opd-transport">{t('settings.provider.transport')}</label>
                  <select
                    id="ll-opd-transport"
                    className="ll-select"
                    value={config.openPronounceDistilledTransport}
                    onChange={e => patch('openPronounceDistilledTransport', e.target.value as ProviderTransport)}
                  >
                    <option value="http">{t('settings.provider.transportHttp')}</option>
                    <option value="cli">{t('settings.provider.transportCli')}</option>
                  </select>
                </div>
                {config.openPronounceDistilledTransport === 'http' ? (
                  <div className="ll-field">
                    <label className="ll-field-label" htmlFor="ll-opd-url">{t('settings.provider.url')}</label>
                    <input
                      id="ll-opd-url"
                      type="url"
                      className="ll-input"
                      value={config.openPronounceDistilledUrl}
                      onChange={e => patch('openPronounceDistilledUrl', e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="ll-field">
                    <label className="ll-field-label" htmlFor="ll-opd-cli">{t('settings.provider.cliPath')}</label>
                    <input
                      id="ll-opd-cli"
                      type="text"
                      className="ll-input"
                      value={config.openPronounceCliPath}
                      onChange={e => patch('openPronounceCliPath', e.target.value)}
                    />
                  </div>
                )}
              </div>
              <div className="ll-field">
                <label className="ll-field-label" htmlFor="ll-opd-model">{t('settings.provider.distilledModel')}</label>
                <input
                  id="ll-opd-model"
                  type="text"
                  className="ll-input"
                  value={config.openPronounceDistilledModel}
                  onChange={e => patch('openPronounceDistilledModel', e.target.value)}
                />
                <p className="ll-field-hint">{t('settings.provider.distilledModelHint')}</p>
              </div>
              <ServiceManagerCard
                serviceId="openpronounce-distilled"
                pythonPath={config.pythonPath}
                onPythonPathChange={val => patch('pythonPath', val)}
                onServiceRunning={url => patch('openPronounceDistilledUrl', url)}
                lang={lang}
                t={t}
              />
            </>
          ) : null}

          {activeProvider === 'pronunciada' ? (
            <>
              <div className="ll-grid-2">
                <div className="ll-field">
                  <label className="ll-field-label" htmlFor="ll-pn-transport">{t('settings.provider.transport')}</label>
                  <select
                    id="ll-pn-transport"
                    className="ll-select"
                    value={config.pronunciadaTransport}
                    onChange={e => patch('pronunciadaTransport', e.target.value as ProviderTransport)}
                  >
                    <option value="http">{t('settings.provider.transportHttp')}</option>
                    <option value="cli">{t('settings.provider.transportCli')}</option>
                  </select>
                </div>
                {config.pronunciadaTransport === 'http' ? (
                  <div className="ll-field">
                    <label className="ll-field-label" htmlFor="ll-pn-url">{t('settings.provider.url')}</label>
                    <input
                      id="ll-pn-url"
                      type="url"
                      className="ll-input"
                      value={config.pronunciadaUrl}
                      onChange={e => patch('pronunciadaUrl', e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="ll-field">
                    <label className="ll-field-label" htmlFor="ll-pn-cli">{t('settings.provider.cliPath')}</label>
                    <input
                      id="ll-pn-cli"
                      type="text"
                      className="ll-input"
                      value={config.pronunciadaCliPath}
                      onChange={e => patch('pronunciadaCliPath', e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="ll-grid-2">
                <div className="ll-field">
                  <div className="ll-field-row">
                    <label className="ll-field-label" htmlFor="ll-pn-strict">{t('settings.provider.strictness')}</label>
                    <span className="ll-pill">{config.pronunciadaStrictness.toFixed(2)}</span>
                  </div>
                  <input
                    id="ll-pn-strict"
                    type="range"
                    className="ll-range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.pronunciadaStrictness}
                    onChange={e => patch('pronunciadaStrictness', Number(e.target.value))}
                  />
                  <p className="ll-field-hint">{t('settings.provider.strictnessHint')}</p>
                </div>

                <div className="ll-field">
                  <label className="ll-field-label" htmlFor="ll-stt-fallback">{t('settings.provider.sttFallback')}</label>
                  <select
                    id="ll-stt-fallback"
                    className="ll-select"
                    value={config.sttFallback}
                    onChange={e => patch('sttFallback', e.target.value as SttFallbackProvider)}
                  >
                    <option value="none">{t('settings.provider.sttNone')}</option>
                    <option value="azure">Azure Speech STT</option>
                    <option value="openpronounce">OpenPronounce STT</option>
                    <option value="openpronounce-distilled">OpenPronounce 蒸馏版 STT</option>
                  </select>
                  <p className="ll-field-hint">{t('settings.provider.sttFallbackHint')}</p>
                </div>
              </div>

              <div className="ll-field-row">
                <div style={{ cursor: 'pointer' }} onClick={() => patch('pronunciadaAllLanguages', !config.pronunciadaAllLanguages)}>
                  <div id="ll-lbl-pn-all" className="ll-field-label">{t('settings.provider.allLanguages')}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-labelledby="ll-lbl-pn-all"
                  aria-checked={config.pronunciadaAllLanguages}
                  className="ll-switch"
                  onClick={() => patch('pronunciadaAllLanguages', !config.pronunciadaAllLanguages)}
                />
              </div>

              <ServiceManagerCard
                serviceId="pronunciada"
                pythonPath={config.pythonPath}
                allLanguages={config.pronunciadaAllLanguages}
                onPythonPathChange={val => patch('pythonPath', val)}
                onServiceRunning={url => patch('pronunciadaUrl', url)}
                lang={lang}
                t={t}
              />
            </>
          ) : null}

          <div className="ll-divider" />

          <div className="ll-grid-2">
            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-speech-lang">{t('settings.azure.language')}</label>
              <select
                id="ll-speech-lang"
                className="ll-select"
                value={config.azureLanguage}
                onChange={(e) => {
                  const nextLang = e.target.value
                  patch('azureLanguage', nextLang)
                  const info = SUPPORTED_LANGUAGES.find(l => l.code === nextLang)
                  if (info) patch('ttsVoice', info.defaultVoice)
                }}
              >
                {SUPPORTED_LANGUAGES.map(item => (
                  <option key={item.code} value={item.code}>
                    {lang === 'zh' ? item.labelZh : item.labelEn} ({item.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-tts-provider">{t('settings.provider.ttsSource')}</label>
              <select
                id="ll-tts-provider"
                className="ll-select"
                value={config.ttsProvider}
                onChange={e => patch('ttsProvider', e.target.value as TtsProviderId)}
              >
                <option value="auto">{t('settings.provider.ttsAuto')}</option>
                <option value="azure">Azure Neural TTS</option>
                <option value="openpronounce">OpenPronounce TTS</option>
                <option value="openpronounce-distilled">OpenPronounce 蒸馏版 TTS</option>
                <option value="browser">{t('settings.provider.ttsBrowser')}</option>
              </select>
            </div>
          </div>

          <div className="ll-grid-2">
            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-tts-voice">{t('settings.azure.ttsVoice')}</label>
              <select
                id="ll-tts-voice"
                className="ll-select"
                value={config.ttsVoice}
                onChange={e => patch('ttsVoice', e.target.value)}
              >
                {RECOMMENDED_VOICES.map(v => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            </div>

            <div className="ll-field-row" style={{ alignSelf: 'end', paddingBottom: 4 }}>
              <div style={{ cursor: 'pointer' }} onClick={() => patch('ttsEnabled', !config.ttsEnabled)}>
                <div id="ll-lbl-tts" className="ll-field-label">{t('settings.azure.tts')}</div>
                <p className="ll-field-hint">{t('settings.azure.ttsHint')}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-labelledby="ll-lbl-tts"
                aria-checked={config.ttsEnabled}
                className="ll-switch"
                onClick={() => patch('ttsEnabled', !config.ttsEnabled)}
              />
            </div>
          </div>

          <div className="ll-actions-row">
            <button
              type="button"
              className="ll-btn ll-btn-tonal"
              disabled={testing}
              onClick={() => void handleTestProvider()}
            >
              {testing ? t('settings.provider.testing') : t('settings.provider.test')}
            </button>
          </div>
          {testNotice ? (
            <div className="ll-notice" data-tone={testNotice.tone}><span>{testNotice.text}</span></div>
          ) : null}

          <p className="ll-field-hint">{t('settings.provider.licenseNote')}</p>
        </div>
      ) : null}

      {tab === 'prompt' ? (
        <div className="ll-settings-card" role="tabpanel">
          <div className="ll-grid-2">
            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-src-lang">{t('settings.prompt.sourceLang')}</label>
              <select
                id="ll-src-lang"
                className="ll-select"
                value={config.sourceLanguage}
                onChange={e => patch('sourceLanguage', e.target.value)}
              >
                {SOURCE_LANGUAGE_OPTIONS.map(opt => (
                  <option key={opt.code} value={opt.code}>
                    {lang === 'zh' ? opt.labelZh : opt.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-tgt-lang">{t('settings.prompt.targetLang')}</label>
              <select
                id="ll-tgt-lang"
                className="ll-select"
                value={config.targetLanguage}
                onChange={e => patch('targetLanguage', e.target.value)}
              >
                {SUPPORTED_LANGUAGES.map(opt => (
                  <option key={opt.code} value={opt.code}>
                    {lang === 'zh' ? opt.labelZh : opt.labelEn} ({opt.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="ll-grid-2">
            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-tgt-level">{t('settings.prompt.targetLevel')}</label>
              <select
                id="ll-tgt-level"
                className="ll-select"
                value={config.targetLevel}
                onChange={e => patch('targetLevel', e.target.value as CefrLevel)}
              >
                {CEFR_LEVEL_OPTIONS.map(opt => (
                  <option key={opt.code} value={opt.code}>
                    {lang === 'zh' ? opt.labelZh : opt.labelEn}
                  </option>
                ))}
              </select>
              <p className="ll-field-hint">
                {selectedLevelOption
                  ? (lang === 'zh' ? selectedLevelOption.descZh : selectedLevelOption.descEn)
                  : t('settings.prompt.targetLevelHint')}
              </p>
            </div>

            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-tone">{t('settings.prompt.tone')}</label>
              <select
                id="ll-tone"
                className="ll-select"
                value={config.defaultTone}
                onChange={e => patch('defaultTone', e.target.value as PolishTone)}
              >
                {(['natural', 'concise', 'casual', 'formal'] as PolishTone[]).map(tone => (
                  <option key={tone} value={tone}>
                    {lang === 'zh' ? TONE_LABELS[tone].zh : TONE_LABELS[tone].en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="ll-grid-2">
            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-exp-lang">{t('settings.prompt.explanationLang')}</label>
              <select
                id="ll-exp-lang"
                className="ll-select"
                value={config.explanationLanguage}
                onChange={e => patch('explanationLanguage', e.target.value as ExplanationLanguage)}
              >
                <option value="zh-CN">简体中文</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-max-steps">{t('settings.prompt.maxSteps')}</label>
              <input
                id="ll-max-steps"
                type="number"
                className="ll-input"
                min={1}
                max={8}
                value={config.maxToolSteps}
                onChange={e => patch('maxToolSteps', Math.max(1, Math.min(8, Number(e.target.value) || 4)))}
              />
            </div>
          </div>

          <div className="ll-field">
            <div className="ll-field-row">
              <label className="ll-field-label" htmlFor="ll-sys-prompt">{t('settings.prompt.system')}</label>
              <button
                type="button"
                className="ll-btn ll-btn-sm"
                onClick={() => {
                  patch('systemPrompt', DEFAULT_SYSTEM_PROMPT)
                  setResetHint(true)
                }}
              >
                {t('settings.prompt.reset')}
              </button>
            </div>

            <div className="ll-var-row">
              <span className="ll-hint">{t('settings.prompt.varsLabel')}:</span>
              {PROMPT_VARIABLES.map(v => (
                <button
                  key={v.token}
                  type="button"
                  className="ll-var-chip"
                  onClick={() => insertPromptVariable(v.token)}
                >
                  <code>{v.token}</code>
                  <span>{lang === 'zh' ? v.labelZh : v.labelEn}</span>
                </button>
              ))}
            </div>

            <textarea
              ref={promptRef}
              id="ll-sys-prompt"
              className="ll-textarea"
              rows={10}
              style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12.5, minHeight: 205 }}
              value={config.systemPrompt}
              onChange={e => patch('systemPrompt', e.target.value)}
            />
            <p className="ll-field-hint">{t('settings.prompt.systemHint')}</p>
            {resetHint ? <div className="ll-notice" data-tone="good"><span>{t('settings.prompt.resetConfirm')}</span></div> : null}

            <button
              type="button"
              className="ll-btn ll-btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => setPreviewOpen(o => !o)}
            >
              {t('settings.prompt.preview')}
            </button>
            {previewOpen ? (
              <pre className="ll-preview-box">{renderedPreview}</pre>
            ) : null}
          </div>

          <div className="ll-field-row">
            <div style={{ cursor: 'pointer' }} onClick={() => patch('includeCefr', !config.includeCefr)}>
              <div id="ll-lbl-cefr" className="ll-field-label">{t('settings.prompt.includeCefr')}</div>
              <p className="ll-field-hint">{t('settings.prompt.includeCefrHint')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-labelledby="ll-lbl-cefr"
              aria-checked={config.includeCefr}
              className="ll-switch"
              onClick={() => patch('includeCefr', !config.includeCefr)}
            />
          </div>

          <div className="ll-field-row">
            <div style={{ cursor: 'pointer' }} onClick={() => patch('includeVocab', !config.includeVocab)}>
              <div id="ll-lbl-vocab" className="ll-field-label">{t('settings.prompt.includeVocab')}</div>
              <p className="ll-field-hint">{t('settings.prompt.includeVocabHint')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-labelledby="ll-lbl-vocab"
              aria-checked={config.includeVocab}
              className="ll-switch"
              onClick={() => patch('includeVocab', !config.includeVocab)}
            />
          </div>
        </div>
      ) : null}

      {tab === 'general' ? (
        <div className="ll-settings-card" role="tabpanel">
          <div className="ll-grid-2">
            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-input-behavior">{t('settings.general.inputBehavior')}</label>
              <select
                id="ll-input-behavior"
                className="ll-select"
                value={config.inputModeBehavior}
                onChange={e => patch('inputModeBehavior', e.target.value as InputModeBehavior)}
              >
                <option value="remember">{t('settings.general.inputRemember')}</option>
                <option value="voice">{t('settings.general.inputVoice')}</option>
                <option value="text">{t('settings.general.inputText')}</option>
              </select>
            </div>

            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-insert-mode">{t('settings.general.insertMode')}</label>
              <select
                id="ll-insert-mode"
                className="ll-select"
                value={config.composerInsertMode}
                onChange={e => patch('composerInsertMode', e.target.value as ComposerInsertMode)}
              >
                <option value="append">{t('settings.general.insertAppend')}</option>
                <option value="replace">{t('settings.general.insertReplace')}</option>
                <option value="manual">{t('settings.general.insertManual')}</option>
              </select>
            </div>
          </div>

          <div className="ll-field">
            <label className="ll-field-label" htmlFor="ll-voice-strategy">{t('settings.general.voiceStrategy')}</label>
            <select
              id="ll-voice-strategy"
              className="ll-select"
              value={config.voiceCallStrategy}
              onChange={e => patch('voiceCallStrategy', e.target.value as VoiceCallStrategy)}
            >
              <option value="single-unscripted">{t('settings.general.strategyA')}</option>
              <option value="stt-then-parallel">{t('settings.general.strategyB')}</option>
            </select>
          </div>

          <div className="ll-grid-2">
            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-max-dur">{t('settings.general.maxDuration')}</label>
              <input
                id="ll-max-dur"
                type="number"
                className="ll-input"
                min={15}
                max={180}
                value={config.maxRecordingSeconds}
                onChange={e => patch('maxRecordingSeconds', Math.max(15, Math.min(180, Number(e.target.value) || 60)))}
              />
            </div>

            <div className="ll-field">
              <label className="ll-field-label" htmlFor="ll-mic-device">{t('settings.general.micDevice')}</label>
              <select
                id="ll-mic-device"
                className="ll-select"
                value={micId}
                onChange={(e) => {
                  setMicId(e.target.value)
                  if (e.target.value) writeStorage(MIC_STORAGE_KEY, e.target.value)
                  else removeStorage(MIC_STORAGE_KEY)
                }}
              >
                <option value="">{t('settings.general.micDefault')}</option>
                {mics.map(m => (
                  <option key={m.deviceId} value={m.deviceId}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="ll-notice">
            <span>{t('settings.general.privacy')}</span>
          </div>
        </div>
      ) : null}

      <div className="ll-settings-footer">
        {dirty && saveState === 'idle' ? (
          <span className="ll-pill" data-band="fair">{t('settings.unsaved')}</span>
        ) : null}
        {saveState === 'saved' ? <span className="ll-pill" data-band="good">{t('settings.saved')}</span> : null}
        {saveState === 'error' ? (
          <span className="ll-pill" data-band="poor">{t('settings.saveFailed', { message: saveError })}</span>
        ) : null}
        <button
          type="button"
          className="ll-btn ll-btn-primary"
          disabled={!configWritable || saveState === 'saving'}
          onClick={() => void handleSaveConfig()}
        >
          {saveState === 'saving' ? t('settings.saving') : t('settings.save')}
        </button>
      </div>
    </div>
  )
}
