import { useEffect, useRef, useState } from 'react'
import { TTS_RATES } from '../../shared/defaults.ts'
import type { LanguageLearningConfig, ShadowAttempt } from '../../shared/types.ts'
import { scoreBand } from '../../shared/validation.ts'
import { synthesizeTts } from '../api.ts'
import { AudioRecorder, RecordingError } from '../audio.ts'
import { MicIcon, StopSquareIcon, VolumeIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'
import { readStorage } from '../storage.ts'
import { PronunciationReport } from './PronunciationReport.tsx'

export interface ShadowingCardProps {
  polishedText: string
  originalText: string
  config: LanguageLearningConfig
  assessReady: boolean
  remoteTtsReady: boolean
  attempts: readonly ShadowAttempt[]
  onAssessAudio: (wavBytes: Uint8Array, playbackBlob: Blob, referenceText: string) => Promise<void>
  busy: boolean
  t: TranslateFn
}

export function ShadowingCard({
  polishedText,
  originalText,
  config,
  assessReady,
  remoteTtsReady,
  attempts,
  onAssessAudio,
  busy,
  t,
}: ShadowingCardProps) {
  const [rate, setRate] = useState(1.0)
  const [ttsState, setTtsState] = useState<'idle' | 'loading' | 'playing'>('idle')
  const [ttsFallbackNote, setTtsFallbackNote] = useState(false)
  const [recording, setRecording] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)
  const recorderRef = useRef<AudioRecorder | null>(null)

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current)
        audioUrlRef.current = null
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
      void recorderRef.current?.dispose()
    }
  }, [])

  const stopTts = (): void => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setTtsState('idle')
  }

  const playBrowserFallback = (): void => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setLocalError('Speech synthesis is unavailable in this browser.')
      setTtsState('idle')
      return
    }
    setTtsFallbackNote(true)
    const utter = new SpeechSynthesisUtterance(polishedText)
    utter.lang = config.targetLanguage || config.azureLanguage
    utter.rate = rate
    utter.onend = () => setTtsState('idle')
    utter.onerror = () => setTtsState('idle')
    window.speechSynthesis.cancel()
    setTtsState('playing')
    window.speechSynthesis.speak(utter)
  }

  const handleListen = async (): Promise<void> => {
    setLocalError(null)
    setTtsFallbackNote(false)
    if (ttsState === 'playing' || ttsState === 'loading') {
      stopTts()
      return
    }
    if (config.ttsEnabled && remoteTtsReady) {
      setTtsState('loading')
      try {
        const blob = await synthesizeTts({
          text: polishedText,
          voice: config.ttsVoice,
          language: config.targetLanguage || config.azureLanguage,
          rate,
        })
        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
        const url = URL.createObjectURL(blob)
        audioUrlRef.current = url
        const audio = new Audio(url)
        audioRef.current = audio
        audio.onended = () => setTtsState('idle')
        audio.onerror = () => playBrowserFallback()
        setTtsState('playing')
        await audio.play()
        return
      } catch {
        playBrowserFallback()
        return
      }
    }
    playBrowserFallback()
  }

  const toggleShadowRecord = async (): Promise<void> => {
    setLocalError(null)
    if (recording && recorderRef.current) {
      setRecording(false)
      try {
        const clip = await recorderRef.current.stop(config.maxRecordingSeconds)
        recorderRef.current = null
        await onAssessAudio(clip.wavBytes, clip.playbackBlob, polishedText)
      } catch (error) {
        recorderRef.current = null
        if (error instanceof RecordingError) {
          setLocalError(t(`voice.err.${error.kind}`))
        } else {
          setLocalError(error instanceof Error ? error.message : String(error))
        }
      }
      return
    }

    stopTts()
    const deviceId = readStorage('dsh.language-learning.micId') ?? ''
    const recorder = new AudioRecorder(deviceId)
    recorderRef.current = recorder
    try {
      await recorder.start((err) => {
        setRecording(false)
        setLocalError(t(`voice.err.${err.kind}`))
      })
      setRecording(true)
    } catch (error) {
      recorderRef.current = null
      if (error instanceof RecordingError) {
        setLocalError(t(`voice.err.${error.kind}`))
      } else {
        setLocalError(error instanceof Error ? error.message : String(error))
      }
    }
  }

  const latestAttempt = attempts[attempts.length - 1]
  const activeAttempt = (selectedAttemptId ? attempts.find(a => a.id === selectedAttemptId) : latestAttempt) ?? latestAttempt

  return (
    <section className="ll-shadow-card">
      <div className="ll-shadow-head">
        <div>
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t('shadow.title')}</div>
          <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>{t('shadow.subtitle')}</div>
        </div>
        <div className="ll-rate-group" role="group" aria-label="Playback speed">
          {TTS_RATES.map(r => (
            <button
              key={r}
              type="button"
              className="ll-rate-btn"
              aria-pressed={rate === r}
              onClick={() => setRate(r)}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>

      <p className="ll-shadow-text">{polishedText}</p>

      {originalText && originalText !== polishedText ? (
        <div className="ll-hint">
          <strong>{t('shadow.originalDraft')}:</strong> {originalText}
        </div>
      ) : null}

      <div className="ll-actions-row">
        <button
          type="button"
          className="ll-btn ll-btn-tonal"
          disabled={recording}
          onClick={() => void handleListen()}
        >
          {ttsState === 'playing' ? <StopSquareIcon size={14} /> : <VolumeIcon size={15} />}
          {ttsState === 'loading' ? t('shadow.loadingTts') : ttsState === 'playing' ? t('report.stopAudio') : t('shadow.listen')}
        </button>

        <button
          type="button"
          className={recording ? 'll-btn ll-btn-danger' : 'll-btn ll-btn-primary'}
          disabled={busy || !assessReady}
          onClick={() => void toggleShadowRecord()}
        >
          {recording ? <StopSquareIcon size={14} /> : <MicIcon size={15} />}
          {recording ? t('shadow.stop') : t('shadow.record')}
        </button>
      </div>

      {ttsFallbackNote ? <div className="ll-hint">{t('shadow.usingBrowserTts')}</div> : null}
      {localError ? <div className="ll-notice" data-tone="error"><span>{localError}</span></div> : null}

      {attempts.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="ll-hint">{t('shadow.attempts', { n: attempts.length })}</div>
          <div className="ll-attempt-strip">
            {attempts.map((att, idx) => {
              const selected = attempts.length > 1 && activeAttempt?.id === att.id
              return (
                <button
                  key={att.id}
                  type="button"
                  className="ll-pill"
                  data-band={scoreBand(att.result.pronScore)}
                  style={{
                    border: selected ? '1px solid var(--ll-accent)' : '1px solid transparent',
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    setSelectedAttemptId(att.id)
                    setReportOpen(true)
                  }}
                >
                  {t('shadow.attemptLabel', { n: idx + 1 })} · {Math.round(att.result.pronScore)}
                  {att.deltaPronScore !== undefined && att.deltaPronScore !== 0
                    ? ` (${att.deltaPronScore > 0 ? '+' : ''}${Math.round(att.deltaPronScore)})`
                    : ''}
                </button>
              )
            })}
          </div>

          {activeAttempt ? (
            <PronunciationReport
              result={activeAttempt.result}
              audioUrl={activeAttempt.audioUrl}
              deltaPronScore={activeAttempt.deltaPronScore}
              open={reportOpen}
              onToggle={() => setReportOpen(o => !o)}
              title={`${t('shadow.title')} · ${t('shadow.attemptLabel', { n: attempts.findIndex(a => a.id === activeAttempt.id) + 1 })}`}
              t={t}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
