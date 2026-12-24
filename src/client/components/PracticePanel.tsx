import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_CONFIG } from '../../shared/defaults.ts'
import type {
  AzureCredentialStatus,
  CefrLevel,
  InputMode,
  LanguageLearningConfig,
  ModelRef,
  PolishResult,
  PronunciationResult,
  ProviderStatus,
  ShadowAttempt,
} from '../../shared/types.ts'
import { assessSpeech, fetchConfig, saveConfig, streamPolish, transcribeAudio } from '../api.ts'
import { AudioRecorder, RecordingError } from '../audio.ts'
import { notifyConfigUpdated, subscribeConfigUpdated } from '../config-events.ts'
import { CloseIcon, CopyIcon, KeyboardIcon, MicIcon, SettingsIcon, UndoIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'
import type { ClientModelCatalog } from '../model-catalog.ts'
import { readStorage, writeStorage } from '../storage.ts'
import { ModelPicker } from './ModelPicker.tsx'
import { PolishReportCard } from './PolishReportCard.tsx'
import { PronunciationReport } from './PronunciationReport.tsx'
import { ShadowingCard } from './ShadowingCard.tsx'
import { TextComposer } from './TextComposer.tsx'
import { VoiceControl } from './VoiceControl.tsx'

export interface InputActionsLike {
  setDraft(text: string): void
}

export interface PracticePanelProps {
  catalog: ClientModelCatalog
  t: TranslateFn
  inputActions?: InputActionsLike
  readDraft?: () => string
  openSettings?: () => void
  lang?: 'zh' | 'en'
}

const MODE_STORAGE_KEY = 'dsh.language-learning.lastInputMode.v1'
const MODEL_STORAGE_KEY = 'dsh.language-learning.lastModel.v1'
const MIC_STORAGE_KEY = 'dsh.language-learning.micId'

function loadStoredMode(): InputMode {
  const saved = readStorage(MODE_STORAGE_KEY)
  return saved === 'text' ? 'text' : 'voice'
}

function loadStoredModel(): ModelRef | null {
  try {
    const raw = readStorage(MODEL_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ModelRef>
    if (typeof parsed.provider === 'string' && typeof parsed.model === 'string') {
      return {
        provider: parsed.provider,
        model: parsed.model,
        ...(typeof parsed.reasoningEffort === 'string' ? { reasoningEffort: parsed.reasoningEffort } : {}),
      }
    }
  } catch {
    // Ignore corrupt localStorage entry.
  }
  return null
}

function defaultProviderStatus(): ProviderStatus {
  return {
    activeProvider: 'azure',
    supportsFreeSpeech: true,
    assessReady: false,
    sttReady: false,
    sttProvider: null,
    ttsProvider: 'browser',
    reason: 'azure_key_missing',
  }
}

export function PracticePanel({
  catalog,
  t,
  inputActions,
  readDraft,
  openSettings,
  lang = 'zh',
}: PracticePanelProps) {
  const [config, setConfig] = useState<LanguageLearningConfig>({ ...DEFAULT_CONFIG })
  const [credStatus, setCredStatus] = useState<AzureCredentialStatus>({ configured: false, writable: true })
  const [providerStatus, setProviderStatus] = useState<ProviderStatus>(defaultProviderStatus)
  const [mode, setMode] = useState<InputMode>(loadStoredMode)
  const [model, setModel] = useState<ModelRef | null>(loadStoredModel)
  const [textDraft, setTextDraft] = useState('')

  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [amplitude, setAmplitude] = useState(0)
  const [statusLabel, setStatusLabel] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [polishResult, setPolishResult] = useState<PolishResult | null>(null)
  const [polishOpen, setPolishOpen] = useState(false)
  const [pronResult, setPronResult] = useState<PronunciationResult | null>(null)
  const [pronAudioUrl, setPronAudioUrl] = useState<string | undefined>(undefined)
  const [pronOpen, setPronOpen] = useState(false)
  const [shadowAttempts, setShadowAttempts] = useState<ShadowAttempt[]>([])
  const [shadowBusy, setShadowBusy] = useState(false)

  const [insertNotice, setInsertNotice] = useState<{
    tone: 'good' | 'warn'
    text: string
    previousDraft?: string
    insertedDraft?: string
  } | null>(null)
  const [copiedFlash, setCopiedFlash] = useState(false)

  const recorderRef = useRef<AudioRecorder | null>(null)
  const opAbortRef = useRef<AbortController | null>(null)
  const urlsRef = useRef<string[]>([])
  const startedAtRef = useRef<number>(0)
  const stopVoiceRef = useRef<() => Promise<void>>(async () => undefined)

  // Refresh config & provider readiness on mount, on Settings updates, and when returning to the tab.
  useEffect(() => {
    let activeCtrl: AbortController | null = null
    const refresh = (): void => {
      activeCtrl?.abort()
      const ctrl = new AbortController()
      activeCtrl = ctrl
      fetchConfig(ctrl.signal)
        .then((res) => {
          setConfig(res.config)
          setCredStatus(res.credentialStatus)
          if (res.providerStatus) {
            setProviderStatus(res.providerStatus)
          } else {
            setProviderStatus({
              activeProvider: res.config.speechProvider,
              supportsFreeSpeech: res.config.speechProvider !== 'pronunciada',
              assessReady: res.config.speechProvider !== 'azure' || res.credentialStatus.configured,
              sttReady: res.config.speechProvider !== 'azure' || res.credentialStatus.configured,
              sttProvider: res.config.speechProvider === 'pronunciada' ? null : res.config.speechProvider,
              ttsProvider: res.credentialStatus.configured ? 'azure' : 'browser',
            })
          }
          if (res.config.inputModeBehavior === 'voice' || res.config.inputModeBehavior === 'text') {
            setMode(res.config.inputModeBehavior)
          }
        })
        .catch(() => undefined)
    }
    refresh()
    const unsubscribe = subscribeConfigUpdated(refresh)
    const onFocus = (): void => refresh()
    const onVis = (): void => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      activeCtrl?.abort()
      unsubscribe()
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  // Cleanup active recorder, requests, and object URLs on unmount.
  useEffect(() => {
    return () => {
      opAbortRef.current?.abort()
      void recorderRef.current?.dispose()
      for (const url of urlsRef.current) URL.revokeObjectURL(url)
      urlsRef.current = []
    }
  }, [])

  // Live timer & RMS sampling during voice capture.
  useEffect(() => {
    if (!recording) return
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - startedAtRef.current) / 1000
      setElapsedSec(elapsed)
      setAmplitude(recorderRef.current?.amplitude() ?? 0)
      if (elapsed >= config.maxRecordingSeconds) {
        void stopVoiceRef.current()
      }
    }, 80)
    return () => window.clearInterval(timer)
  }, [recording, config.maxRecordingSeconds])

  const switchMode = (next: InputMode): void => {
    setMode(next)
    setErrorMsg(null)
    writeStorage(MODE_STORAGE_KEY, next)
  }

  const handleModelChange = useCallback((next: ModelRef): void => {
    setModel(next)
    writeStorage(MODEL_STORAGE_KEY, JSON.stringify(next))
  }, [])

  const handleQuickTargetChange = useCallback((patch: {
    sourceLanguage?: string
    targetLanguage?: string
    targetLevel?: CefrLevel
  }): void => {
    setConfig(prev => ({ ...prev, ...patch }))
    void saveConfig(patch)
      .then((res) => {
        setConfig(res.config)
        setCredStatus(res.credentialStatus)
        if (res.providerStatus) setProviderStatus(res.providerStatus)
        notifyConfigUpdated()
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : String(err))
      })
  }, [])

  const trackBlobUrl = (blob: Blob): string => {
    const url = URL.createObjectURL(blob)
    urlsRef.current.push(url)
    return url
  }

  const insertIntoComposer = useCallback((polishedText: string, manualTrigger = false): void => {
    const insertMode = manualTrigger && config.composerInsertMode === 'manual'
      ? 'append'
      : config.composerInsertMode
    if (insertMode === 'manual') return
    if (!inputActions) {
      setInsertNotice({ tone: 'warn', text: t('status.insertUnavailable') })
      return
    }
    const previousDraft = readDraft ? readDraft() : ''
    try {
      if (insertMode === 'append' && previousDraft.trim().length > 0) {
        const separator = previousDraft.endsWith('\n') || previousDraft.endsWith(' ') ? '' : '\n'
        const nextDraft = `${previousDraft}${separator}${polishedText}`
        inputActions.setDraft(nextDraft)
        setInsertNotice({ tone: 'good', text: t('status.insertedAppend'), previousDraft, insertedDraft: nextDraft })
      } else {
        inputActions.setDraft(polishedText)
        setInsertNotice({
          tone: 'good',
          text: insertMode === 'append' ? t('status.insertedAppend') : t('status.insertedReplace'),
          previousDraft,
          insertedDraft: polishedText,
        })
      }
    } catch {
      setInsertNotice({ tone: 'warn', text: t('status.insertUnavailable') })
    }
  }, [config.composerInsertMode, inputActions, readDraft, t])

  const handleUndoInsert = (): void => {
    if (!insertNotice || insertNotice.previousDraft === undefined || !inputActions) return
    const current = readDraft ? readDraft() : undefined
    if (insertNotice.insertedDraft !== undefined && current !== undefined && current !== insertNotice.insertedDraft) {
      setInsertNotice({ tone: 'warn', text: t('status.undoSkipped') })
      return
    }
    inputActions.setDraft(insertNotice.previousDraft)
    setInsertNotice({ tone: 'good', text: t('status.undone') })
    window.setTimeout(() => {
      setInsertNotice(prev => (prev?.text === t('status.undone') ? null : prev))
    }, 3000)
  }

  const handleCopy = (text: string): void => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedFlash(true)
        window.setTimeout(() => setCopiedFlash(false), 1600)
      }).catch(() => undefined)
    }
  }

  const runPolish = async (text: string, source: InputMode, signal: AbortSignal): Promise<void> => {
    if (!model) {
      throw new Error(t('model.empty'))
    }
    let partialText = ''
    let insertedEarly = false
    let fallbackFlag = false

    await streamPolish(
      {
        text,
        provider: model.provider,
        model: model.model,
        ...(model.reasoningEffort ? { reasoningEffort: model.reasoningEffort } : {}),
        sourceLanguage: config.sourceLanguage,
        targetLanguage: config.targetLanguage,
        targetLevel: config.targetLevel,
        tone: config.defaultTone,
        explanationLanguage: config.explanationLanguage,
        source,
      },
      (event) => {
        if (event.type === 'text_ready') {
          partialText = event.data.polishedText
          fallbackFlag = Boolean(event.fallbackFromPlainText)
          setPolishResult({
            originalText: text,
            polishedText: event.data.polishedText,
            summary: event.data.summary,
            ...(event.data.taskType ? { taskType: event.data.taskType } : {}),
            ...(event.data.detectedSourceLanguage ? { detectedSourceLanguage: event.data.detectedSourceLanguage } : {}),
            ...(event.data.detectedTone ? { detectedTone: event.data.detectedTone } : {}),
            ...(event.data.cefrBefore ? { cefrBefore: event.data.cefrBefore } : {}),
            ...(event.data.cefrAfter ? { cefrAfter: event.data.cefrAfter } : {}),
            annotations: [],
            vocabularyUpgrades: [],
            ...(fallbackFlag ? { fallbackFromPlainText: true } : {}),
          })
          if (!insertedEarly) {
            insertedEarly = true
            insertIntoComposer(partialText)
          }
        } else if (event.type === 'report_ready') {
          setPolishResult(prev => prev ? {
            ...prev,
            annotations: event.data.annotations,
            vocabularyUpgrades: event.data.vocabularyUpgrades,
            ...(event.data.speakingTip ? { speakingTip: event.data.speakingTip } : {}),
          } : prev)
        } else if (event.type === 'done') {
          setPolishResult(event.result)
          if (!insertedEarly) {
            insertIntoComposer(event.result.polishedText)
          }
        } else if (event.type === 'error') {
          throw new Error(event.message)
        }
      },
      signal,
    )
  }

  const startVoice = async (): Promise<void> => {
    setErrorMsg(null)
    setInsertNotice(null)
    const deviceId = readStorage(MIC_STORAGE_KEY) ?? ''
    const recorder = new AudioRecorder(deviceId)
    recorderRef.current = recorder
    try {
      await recorder.start((err) => {
        setRecording(false)
        setErrorMsg(t(`voice.err.${err.kind}`))
      })
      startedAtRef.current = Date.now()
      setElapsedSec(0)
      setAmplitude(0)
      setRecording(true)
    } catch (error) {
      recorderRef.current = null
      if (error instanceof RecordingError) {
        setErrorMsg(t(`voice.err.${error.kind}`))
      } else {
        setErrorMsg(error instanceof Error ? error.message : String(error))
      }
    }
  }

  const cancelVoice = (): void => {
    setRecording(false)
    setElapsedSec(0)
    setAmplitude(0)
    void recorderRef.current?.dispose()
    recorderRef.current = null
  }

  const stopAndProcessVoice = async (): Promise<void> => {
    const recorder = recorderRef.current
    if (!recorder) return
    recorderRef.current = null
    setRecording(false)
    setAmplitude(0)
    setErrorMsg(null)
    setShadowAttempts([])

    opAbortRef.current?.abort()
    const ctrl = new AbortController()
    opAbortRef.current = ctrl

    try {
      setStatusLabel(t('status.encoding'))
      const clip = await recorder.stop(config.maxRecordingSeconds)
      const audioUrl = trackBlobUrl(clip.playbackBlob)
      setPronAudioUrl(audioUrl)

      const useSttFirst = !providerStatus.supportsFreeSpeech || config.voiceCallStrategy === 'stt-then-parallel'

      if (useSttFirst) {
        // STT first, then strict parallel LLM polish + scripted assessment.
        setStatusLabel(t('status.transcribing'))
        const stt = await transcribeAudio({
          wavBytes: clip.wavBytes,
          language: config.azureLanguage,
          signal: ctrl.signal,
        })
        setStatusLabel(t('status.parallel'))
        const [polishOutcome, assessOutcome] = await Promise.allSettled([
          runPolish(stt.transcript, 'voice', ctrl.signal),
          assessSpeech({
            wavBytes: clip.wavBytes,
            referenceText: stt.transcript,
            language: config.azureLanguage,
            signal: ctrl.signal,
          }),
        ])
        if (assessOutcome.status === 'fulfilled') {
          setPronResult(assessOutcome.value)
          setPronOpen(false)
        }
        if (polishOutcome.status === 'rejected') {
          throw polishOutcome.reason
        }
        if (assessOutcome.status === 'rejected') {
          setErrorMsg(assessOutcome.reason instanceof Error ? assessOutcome.reason.message : String(assessOutcome.reason))
        }
      } else {
        // Single unscripted assessment returns transcript + scores, then polish immediately.
        setStatusLabel(t('status.assessing'))
        const assessment = await assessSpeech({
          wavBytes: clip.wavBytes,
          referenceText: '',
          language: config.azureLanguage,
          signal: ctrl.signal,
        })
        setPronResult(assessment)
        setPronOpen(false)

        if (assessment.transcript.trim()) {
          setStatusLabel(t('status.polishing'))
          await runPolish(assessment.transcript, 'voice', ctrl.signal)
          setPolishOpen(false)
        }
      }
    } catch (error) {
      if (ctrl.signal.aborted) return
      if (error instanceof RecordingError) {
        if (error.kind !== 'cancelled') setErrorMsg(t(`voice.err.${error.kind}`))
      } else {
        setErrorMsg(error instanceof Error ? error.message : String(error))
      }
    } finally {
      if (opAbortRef.current === ctrl) {
        opAbortRef.current = null
      }
      setStatusLabel(null)
    }
  }

  stopVoiceRef.current = stopAndProcessVoice

  const handleSubmitText = async (): Promise<void> => {
    const trimmed = textDraft.trim()
    if (!trimmed) return
    setErrorMsg(null)
    setInsertNotice(null)
    setPronResult(null)
    setPronAudioUrl(undefined)
    setPronOpen(false)
    setShadowAttempts([])

    opAbortRef.current?.abort()
    const ctrl = new AbortController()
    opAbortRef.current = ctrl

    try {
      setStatusLabel(t('status.polishing'))
      await runPolish(trimmed, 'text', ctrl.signal)
      setPolishOpen(false)
    } catch (error) {
      if (!ctrl.signal.aborted) {
        setErrorMsg(error instanceof Error ? error.message : String(error))
      }
    } finally {
      if (opAbortRef.current === ctrl) opAbortRef.current = null
      setStatusLabel(null)
    }
  }

  const handleShadowAssess = async (
    wavBytes: Uint8Array,
    playbackBlob: Blob,
    referenceText: string,
  ): Promise<void> => {
    setShadowBusy(true)
    setErrorMsg(null)
    try {
      const url = trackBlobUrl(playbackBlob)
      const result = await assessSpeech({
        wavBytes,
        referenceText,
        language: config.targetLanguage || config.azureLanguage,
      })
      setShadowAttempts((prev) => {
        const baseline = prev[prev.length - 1]?.result.pronScore ?? pronResult?.pronScore
        const delta = baseline !== undefined ? result.pronScore - baseline : undefined
        return [
          ...prev,
          {
            id: `${Date.now()}-${prev.length}`,
            result,
            audioUrl: url,
            ...(delta !== undefined ? { deltaPronScore: delta } : {}),
          },
        ]
      })
    } finally {
      setShadowBusy(false)
    }
  }

  const busy = statusLabel !== null
  const needsAzureKey = config.speechProvider === 'azure' && !credStatus.configured
  const needsSttFallback = config.speechProvider === 'pronunciada' && !providerStatus.sttReady
  const voiceBlocked = needsAzureKey || needsSttFallback
  const remoteTtsReady = providerStatus.ttsProvider !== 'browser'

  return (
    <div className="ll-root">
      <div className="ll-toolbar">
        <div className="ll-segmented" data-mode={mode} role="group" aria-label="Input mode">
          <span className="ll-segmented-thumb" aria-hidden="true" />
          <button
            type="button"
            className="ll-seg-btn"
            aria-pressed={mode === 'voice'}
            onClick={() => switchMode('voice')}
          >
            <MicIcon size={14} />
            {t('mode.voice')}
          </button>
          <button
            type="button"
            className="ll-seg-btn"
            aria-pressed={mode === 'text'}
            onClick={() => switchMode('text')}
          >
            <KeyboardIcon size={14} />
            {t('mode.text')}
          </button>
        </div>

        <div className="ll-toolbar-right">
          <ModelPicker catalog={catalog} value={model} onChange={handleModelChange} t={t} disabled={busy} />
          {openSettings ? (
            <button
              type="button"
              className="ll-icon-btn"
              title={t('action.settings')}
              aria-label={t('action.settings')}
              onClick={openSettings}
            >
              <SettingsIcon size={16} />
            </button>
          ) : null}
        </div>
      </div>

      {mode === 'voice' && voiceBlocked ? (
        <div className="ll-setup-card">
          <div className="ll-setup-title">
            {needsSttFallback ? t('voice.needSttTitle') : t('voice.needKeyTitle')}
          </div>
          <p className="ll-setup-desc">
            {needsSttFallback ? t('voice.needSttDesc') : t('voice.needKeyDesc')}
          </p>
          <div className="ll-actions-row">
            {openSettings ? (
              <button type="button" className="ll-btn ll-btn-primary ll-btn-sm" onClick={openSettings}>
                {t('voice.goSettings')}
              </button>
            ) : null}
            <button type="button" className="ll-btn ll-btn-sm" onClick={() => switchMode('text')}>
              {t('voice.switchToText')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="ll-stage-card" data-recording={recording ? 'true' : 'false'}>
        {mode === 'voice' ? (
          <VoiceControl
            recording={recording}
            busy={busy}
            disabled={voiceBlocked}
            elapsedSec={elapsedSec}
            maxDurationSec={config.maxRecordingSeconds}
            amplitude={amplitude}
            onToggle={() => {
              if (recording) void stopAndProcessVoice()
              else void startVoice()
            }}
            onCancel={cancelVoice}
            t={t}
          />
        ) : (
          <TextComposer
            value={textDraft}
            onChange={setTextDraft}
            onSubmit={() => void handleSubmitText()}
            busy={busy}
            sourceLanguage={config.sourceLanguage}
            targetLanguage={config.targetLanguage}
            targetLevel={config.targetLevel}
            onQuickTargetChange={handleQuickTargetChange}
            lang={lang}
            t={t}
          />
        )}

        {busy ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="ll-progress" aria-hidden="true">
              <div className="ll-progress-bar" />
            </div>
            <div className="ll-hint" style={{ textAlign: 'center' }}>{statusLabel}</div>
          </div>
        ) : null}
      </div>

      {errorMsg ? (
        <div className="ll-notice" data-tone="error">
          <span>{errorMsg}</span>
          <button type="button" className="ll-btn ll-btn-sm" aria-label={t('action.cancel')} onClick={() => setErrorMsg(null)}>
            <CloseIcon size={13} />
          </button>
        </div>
      ) : null}

      {insertNotice ? (
        <div className="ll-notice" data-tone={insertNotice.tone}>
          <span>{insertNotice.text}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {insertNotice.previousDraft !== undefined ? (
              <button type="button" className="ll-btn ll-btn-sm" onClick={handleUndoInsert}>
                <UndoIcon size={13} />
                {t('action.undo')}
              </button>
            ) : null}
            {polishResult ? (
              <button type="button" className="ll-btn ll-btn-sm" onClick={() => handleCopy(polishResult.polishedText)}>
                <CopyIcon size={13} />
                {copiedFlash ? t('action.copied') : t('action.copy')}
              </button>
            ) : null}
            <button type="button" className="ll-btn ll-btn-sm" aria-label={t('action.cancel')} onClick={() => setInsertNotice(null)}>
              <CloseIcon size={13} />
            </button>
          </div>
        </div>
      ) : null}

      {polishResult ? (
        <PolishReportCard
          result={polishResult}
          open={polishOpen}
          onToggle={() => setPolishOpen(o => !o)}
          onCopy={handleCopy}
          onInsert={(text) => insertIntoComposer(text, true)}
          t={t}
        />
      ) : null}

      {pronResult ? (
        <PronunciationReport
          result={pronResult}
          audioUrl={pronAudioUrl}
          open={pronOpen}
          onToggle={() => setPronOpen(o => !o)}
          t={t}
        />
      ) : null}

      {polishResult ? (
        <ShadowingCard
          polishedText={polishResult.polishedText}
          originalText={polishResult.originalText}
          config={config}
          assessReady={providerStatus.assessReady}
          remoteTtsReady={remoteTtsReady}
          attempts={shadowAttempts}
          onAssessAudio={handleShadowAssess}
          busy={shadowBusy || busy}
          t={t}
        />
      ) : null}
    </div>
  )
}
