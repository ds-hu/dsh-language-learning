import { useEffect, useRef, useState } from 'react'
import type { PronunciationResult, SpeechProviderId, WordAssessment } from '../../shared/types.ts'
import { scoreBand } from '../../shared/validation.ts'
import { PlayIcon, StopSquareIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'
import { CollapsibleCard } from './CollapsibleCard.tsx'

export interface PronunciationReportProps {
  result: PronunciationResult
  audioUrl?: string
  open: boolean
  onToggle: () => void
  title?: string
  deltaPronScore?: number
  t: TranslateFn
}

const PROVIDER_BADGE: Record<SpeechProviderId, string> = {
  azure: 'Azure',
  openpronounce: 'OpenPronounce',
  'openpronounce-distilled': 'OpenPronounce · 蒸馏',
  pronunciada: 'Pronunciada',
}

function ScoreRing({ score, size = 48, stroke = 5 }: { score: number; size?: number; stroke?: number }) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = Math.max(0, Math.min(1, score / 100))
  const offset = circumference * (1 - ratio)
  const band = scoreBand(score)
  const colorVar = band === 'good' ? 'var(--ll-good)' : band === 'fair' ? 'var(--ll-fair)' : 'var(--ll-poor)'

  return (
    <span className="ll-score-ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--dsw-alias-interactive-bg-hover)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colorVar}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 520ms cubic-bezier(0.34, 1.32, 0.64, 1)' }}
        />
      </svg>
      <span
        className="ll-score-ring-value"
        style={{ fontSize: size >= 64 ? 18 : 13, color: colorVar }}
      >
        {Math.round(score)}
      </span>
    </span>
  )
}

function MetricBar({ label, value }: { label: string; value: number }) {
  const band = scoreBand(value)
  return (
    <div className="ll-metric">
      <div className="ll-metric-top">
        <span>{label}</span>
        <span className="ll-metric-val">{Math.round(value)}</span>
      </div>
      <div className="ll-metric-track">
        <div className="ll-metric-fill" data-band={band} style={{ width: `${Math.max(4, Math.min(100, value))}%` }} />
      </div>
    </div>
  )
}

function hasProsodyIssue(word: WordAssessment): boolean {
  return Boolean(
    word.prosody && (word.prosody.breakErrors.length > 0 || word.prosody.intonationErrors.length > 0),
  )
}

export function PronunciationReport({
  result,
  audioUrl,
  open,
  onToggle,
  title,
  deltaPronScore,
  t,
}: PronunciationReportProps) {
  const [selectedWordIdx, setSelectedWordIdx] = useState<number | null>(null)
  const [selectedPhonemeIdx, setSelectedPhonemeIdx] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    setSelectedWordIdx(null)
    setSelectedPhonemeIdx(null)
  }, [result.assessedAt])

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
    }
  }, [])

  const togglePlayback = (): void => {
    if (!audioUrl) return
    if (playing && audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      setPlaying(false)
      return
    }
    const audio = new Audio(audioUrl)
    audioRef.current = audio
    audio.onended = () => setPlaying(false)
    audio.onerror = () => setPlaying(false)
    setPlaying(true)
    void audio.play().catch(() => setPlaying(false))
  }

  const selectedWord = selectedWordIdx !== null ? result.words[selectedWordIdx] : undefined
  const selectedPhoneme = selectedWord && selectedPhonemeIdx !== null
    ? selectedWord.phonemes[selectedPhonemeIdx]
    : undefined

  const deltaLabel = deltaPronScore !== undefined && deltaPronScore !== 0
    ? `${deltaPronScore > 0 ? '+' : ''}${Math.round(deltaPronScore)}`
    : null

  const providerLabel = result.provider ? PROVIDER_BADGE[result.provider] : null

  return (
    <CollapsibleCard
      open={open}
      onToggle={onToggle}
      icon={<ScoreRing score={result.pronScore} size={36} stroke={4} />}
      title={title ?? t('report.pronTitle')}
      subtitle={`${result.isScripted ? t('report.pronScripted') : t('report.pronUnscripted')} · ${t('report.pronAccuracy')} ${Math.round(result.accuracyScore)} · ${t('report.pronFluency')} ${Math.round(result.fluencyScore)}`}
      badges={
        <>
          {providerLabel ? <span className="ll-pill" data-band="accent">{providerLabel}</span> : null}
          {result.reliable === false ? <span className="ll-pill" data-band="fair">!</span> : null}
          {deltaLabel ? (
            <span className="ll-pill" data-band={deltaPronScore! > 0 ? 'good' : 'poor'}>
              {deltaLabel}
            </span>
          ) : null}
        </>
      }
    >
      <div className="ll-pron-exec">
        <ScoreRing score={result.pronScore} size={74} stroke={7} />
        <div className="ll-pron-metrics">
          <MetricBar label={t('report.pronAccuracy')} value={result.accuracyScore} />
          <MetricBar label={t('report.pronFluency')} value={result.fluencyScore} />
          {result.completenessScore !== undefined ? (
            <MetricBar label={t('report.pronCompleteness')} value={result.completenessScore} />
          ) : null}
          {result.prosodyScore !== undefined ? (
            <MetricBar label={t('report.pronProsody')} value={result.prosodyScore} />
          ) : null}
        </div>
      </div>

      {result.reliable === false ? (
        <div className="ll-notice" data-tone="warn">
          <span>
            <strong>{t('report.pronUnreliable')}: </strong>
            {result.unreliableReasons?.length ? result.unreliableReasons.join(' · ') : t('report.pronNoProsody')}
          </span>
        </div>
      ) : null}

      {result.prosodyScore === undefined ? (
        <div className="ll-hint">{t('report.pronNoProsody')}</div>
      ) : null}

      {audioUrl ? (
        <div className="ll-actions-row">
          <button type="button" className="ll-btn ll-btn-tonal ll-btn-sm" onClick={togglePlayback}>
            {playing ? <StopSquareIcon size={13} /> : <PlayIcon size={13} />}
            {playing ? t('report.stopAudio') : t('report.playMine')}
          </button>
        </div>
      ) : null}

      {result.words.length > 0 ? (
        <>
          <div className="ll-section-label">{t('report.pronTranscript')}</div>
          <div className="ll-legend">
            <span><span className="ll-legend-dot" style={{ background: 'var(--ll-good)' }} />{t('report.pronLegendGood')}</span>
            <span><span className="ll-legend-dot" style={{ background: 'var(--ll-fair)' }} />{t('report.pronLegendFair')}</span>
            <span><span className="ll-legend-dot" style={{ background: 'var(--ll-poor)' }} />{t('report.pronLegendPoor')}</span>
            <span><span className="ll-legend-dot" style={{ background: 'var(--ll-fair)' }} />{t('report.pronLegendProsody')}</span>
          </div>

          <div className="ll-word-grid">
            {result.words.map((word, idx) => {
              const band = scoreBand(word.accuracyScore)
              const selected = selectedWordIdx === idx
              const showProsodyDot = hasProsodyIssue(word)
              return (
                <button
                  key={`${idx}-${word.word}`}
                  type="button"
                  className="ll-word-chip"
                  data-band={band}
                  data-error={word.errorType}
                  data-selected={selected ? 'true' : 'false'}
                  onClick={() => {
                    if (selected) {
                      setSelectedWordIdx(null)
                      setSelectedPhonemeIdx(null)
                    } else {
                      setSelectedWordIdx(idx)
                      setSelectedPhonemeIdx(null)
                    }
                  }}
                >
                  {word.errorType === 'Insertion' ? `+${word.word}` : word.word}
                  {showProsodyDot ? <span className="ll-word-prosody-dot" aria-hidden="true" /> : null}
                </button>
              )
            })}
          </div>

          {selectedWord ? (
            <div className="ll-drilldown">
              <div className="ll-anno-head" style={{ justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 14 }}>{selectedWord.word}</strong>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="ll-pill" data-band={scoreBand(selectedWord.accuracyScore)}>
                    {Math.round(selectedWord.accuracyScore)}
                  </span>
                  {selectedWord.errorType !== 'None' ? (
                    <span className="ll-pill" data-band={selectedWord.errorType === 'Insertion' ? 'accent' : 'poor'}>
                      {t(`report.pronError.${selectedWord.errorType}`)}
                    </span>
                  ) : null}
                </div>
              </div>

              {selectedWord.expectedIpa || selectedWord.heardIpa ? (
                <div className="ll-hint" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                  <strong>{t('report.expectedHeard')}: </strong>
                  {selectedWord.expectedIpa ? `/${selectedWord.expectedIpa}/` : '—'}
                  {' → '}
                  {selectedWord.heardIpa ? `/${selectedWord.heardIpa}/` : '—'}
                </div>
              ) : null}

              {selectedWord.syllables.length > 0 ? (
                <>
                  <div className="ll-hint">{t('report.syllables')}</div>
                  <div className="ll-chip-row">
                    {selectedWord.syllables.map((syl, i) => (
                      <span
                        key={i}
                        className="ll-pill"
                        data-band={scoreBand(syl.accuracyScore)}
                        style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                      >
                        {syl.grapheme || syl.syllable} {syl.syllable ? `/${syl.syllable}/` : ''} · {Math.round(syl.accuracyScore)}
                      </span>
                    ))}
                  </div>
                </>
              ) : null}

              {selectedWord.phonemes.length > 0 ? (
                <>
                  <div className="ll-hint">{t('report.phonemes')}</div>
                  <div className="ll-chip-row">
                    {selectedWord.phonemes.map((ph, i) => (
                      <button
                        key={i}
                        type="button"
                        className="ll-phoneme-chip"
                        data-band={scoreBand(ph.accuracyScore)}
                        data-selected={selectedPhonemeIdx === i ? 'true' : 'false'}
                        onClick={() => setSelectedPhonemeIdx(selectedPhonemeIdx === i ? null : i)}
                      >
                        <span>/{ph.phoneme}/</span>
                        <span style={{ opacity: 0.78 }}>{Math.round(ph.accuracyScore)}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              {selectedPhoneme && selectedPhoneme.nbestPhonemes.length > 0 ? (
                <div className="ll-notice">
                  <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <strong>{t('report.heard')}:</strong>
                    {selectedPhoneme.nbestPhonemes.map((nb, i) => (
                      <span
                        key={i}
                        className="ll-pill"
                        style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                      >
                        /{nb.phoneme}/ {Math.round(nb.score)}
                      </span>
                    ))}
                  </span>
                </div>
              ) : null}

              {selectedWord.prosody && (selectedWord.prosody.breakErrors.length > 0 || selectedWord.prosody.intonationErrors.length > 0) ? (
                <div className="ll-notice" data-tone="warn">
                  <span>
                    <strong>{t('report.prosodyCue')}: </strong>
                    {[...selectedWord.prosody.breakErrors, ...selectedWord.prosody.intonationErrors]
                      .map(code => t(`report.pronError.${code}`))
                      .join(' · ')}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </CollapsibleCard>
  )
}
