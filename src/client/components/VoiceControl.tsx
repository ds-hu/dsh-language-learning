import { useEffect, useState } from 'react'
import { CloseIcon, MicIcon, StopSquareIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'

export interface VoiceControlProps {
  recording: boolean
  busy: boolean
  disabled?: boolean
  elapsedSec: number
  maxDurationSec: number
  amplitude: number
  onToggle: () => void
  onCancel: () => void
  t: TranslateFn
  labelIdle?: string
  labelRecording?: string
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${String(secs).padStart(2, '0')}`
}

const BAR_WEIGHTS = [0.45, 0.72, 0.92, 1.0, 0.88, 0.68, 0.42]

export function VoiceControl({
  recording,
  busy,
  disabled,
  elapsedSec,
  maxDurationSec,
  amplitude,
  onToggle,
  onCancel,
  t,
  labelIdle,
  labelRecording,
}: VoiceControlProps) {
  const [phase, setPhase] = useState(0)

  useEffect(() => {
    if (!recording) return
    const timer = window.setInterval(() => setPhase(p => p + 1), 95)
    return () => window.clearInterval(timer)
  }, [recording])

  return (
    <div className="ll-voice-stage">
      <div className="ll-mic-ring" data-recording={recording ? 'true' : 'false'}>
        <span className="ll-mic-pulse" aria-hidden="true" />
        <button
          type="button"
          className="ll-mic-btn"
          data-recording={recording ? 'true' : 'false'}
          disabled={disabled || busy}
          aria-label={recording ? (labelRecording ?? t('voice.tapToStop')) : (labelIdle ?? t('voice.tapToStart'))}
          aria-pressed={recording}
          onClick={onToggle}
        >
          {recording ? <StopSquareIcon size={24} /> : <MicIcon size={28} />}
        </button>
      </div>

      <div className="ll-waveform" data-recording={recording ? 'true' : 'false'} aria-hidden="true">
        {BAR_WEIGHTS.map((weight, idx) => {
          const wave = recording ? 0.25 + Math.abs(Math.sin((phase + idx * 1.1) * 0.7)) * 0.4 : 0
          const height = recording
            ? Math.max(6, Math.min(28, Math.round(6 + (amplitude * 22 + wave * 8) * weight)))
            : Math.round(5 + weight * 4)
          return <span key={idx} className="ll-wave-bar" style={{ height: `${height}px`, opacity: recording ? 1 : 0.45 }} />
        })}
      </div>

      <div className="ll-voice-meta">
        {recording ? (
          <>
            <span className="ll-timer">{formatTimer(elapsedSec)}</span>
            <span>{t('voice.recording', { max: maxDurationSec })}</span>
            <button
              type="button"
              className="ll-btn ll-btn-sm ll-btn-danger"
              onClick={onCancel}
            >
              <CloseIcon size={13} />
              {t('action.cancel')}
            </button>
          </>
        ) : (
          <span>{labelIdle ?? t('voice.tapToStart')}</span>
        )}
      </div>
    </div>
  )
}
