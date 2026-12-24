import { useMemo } from 'react'
import { computeWordDiff } from '../../shared/diff.ts'
import type { PolishResult } from '../../shared/types.ts'
import { SparkleIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'
import { CollapsibleCard } from './CollapsibleCard.tsx'

export interface PolishReportCardProps {
  result: PolishResult
  open: boolean
  onToggle: () => void
  onCopy: (text: string) => void
  onInsert: (text: string) => void
  t: TranslateFn
}

export function PolishReportCard({
  result,
  open,
  onToggle,
  onCopy,
  onInsert,
  t,
}: PolishReportCardProps) {
  const isTranslate = result.taskType === 'translate'
  const diffTokens = useMemo(
    () => (isTranslate ? [] : computeWordDiff(result.originalText, result.polishedText)),
    [isTranslate, result.originalText, result.polishedText],
  )

  const editCount = result.annotations.length
  const cefrBadge = result.cefrBefore && result.cefrAfter
    ? `${result.cefrBefore} → ${result.cefrAfter}`
    : result.cefrAfter

  const taskLabel = isTranslate
    ? (result.detectedSourceLanguage ? `${t('report.taskTranslate')} · ${result.detectedSourceLanguage}` : t('report.taskTranslate'))
    : (result.taskType === 'polish' ? t('report.taskPolish') : null)

  return (
    <CollapsibleCard
      open={open}
      onToggle={onToggle}
      icon={
        <span
          className="ll-pill"
          data-band="accent"
          style={{ width: 28, height: 28, padding: 0, justifyContent: 'center' }}
        >
          <SparkleIcon size={15} />
        </span>
      }
      title={t('report.polishTitle')}
      subtitle={result.summary || (editCount === 0 ? t('report.polishSummaryEmpty') : t('report.polishCount', { n: editCount }))}
      badges={
        <>
          {taskLabel ? <span className="ll-pill" data-band="good">{taskLabel}</span> : null}
          {cefrBadge ? <span className="ll-pill" data-band="accent">{cefrBadge}</span> : null}
          {editCount > 0 ? <span className="ll-pill">{t('report.polishCount', { n: editCount })}</span> : null}
        </>
      }
    >
      {result.fallbackFromPlainText ? (
        <div className="ll-notice" data-tone="warn" style={{ marginTop: 8 }}>
          <span>{t('status.fallbackNotice')}</span>
        </div>
      ) : null}

      <div className="ll-section-label">{t('report.diffTitle')}</div>
      {isTranslate ? (
        <div className="ll-translate-grid">
          <div className="ll-translate-pane">
            <div className="ll-translate-pane-label">{t('report.translateSource')}</div>
            <div>{result.originalText}</div>
          </div>
          <div className="ll-translate-pane" data-target="true">
            <div className="ll-translate-pane-label">{t('report.translateTarget')}</div>
            <div>{result.polishedText}</div>
          </div>
        </div>
      ) : (
        <div className="ll-diff-box">
          {diffTokens.map((tok, i) => {
            if (tok.kind === 'delete') return <span key={i} className="ll-diff-del">{tok.value}</span>
            if (tok.kind === 'insert') return <span key={i} className="ll-diff-ins">{tok.value}</span>
            return <span key={i}>{tok.value}</span>
          })}
        </div>
      )}

      {result.annotations.length > 0 ? (
        <>
          <div className="ll-section-label">{t('report.annotationsTitle')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {result.annotations.map((anno, i) => (
              <div key={i} className="ll-anno-card">
                <div className="ll-anno-head">
                  <span className="ll-pill" data-band={anno.severity === 'important' ? 'fair' : 'accent'}>
                    {t(`report.cat.${anno.category}`)}
                  </span>
                  <span className="ll-pill" data-band={anno.severity === 'important' ? 'poor' : undefined}>
                    {t(`report.sev.${anno.severity}`)}
                  </span>
                </div>
                <div className="ll-anno-change">
                  <span className="ll-diff-del">{anno.original}</span>
                  <span aria-hidden="true" style={{ color: 'var(--dsw-alias-label-tertiary)' }}>→</span>
                  <span className="ll-diff-ins">{anno.revised}</span>
                </div>
                <p className="ll-anno-exp">{anno.explanation}</p>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {result.vocabularyUpgrades.length > 0 ? (
        <>
          <div className="ll-section-label">{t('report.vocabTitle')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {result.vocabularyUpgrades.map((v, i) => (
              <div key={i} className="ll-anno-card">
                <div className="ll-anno-change">
                  <span style={{ color: 'var(--dsw-alias-label-secondary)' }}>{v.basic}</span>
                  <span aria-hidden="true" style={{ color: 'var(--dsw-alias-label-tertiary)' }}>→</span>
                  <strong style={{ color: 'var(--ll-accent-fg)' }}>{v.better}</strong>
                </div>
                <p className="ll-anno-exp">{v.note}</p>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {result.speakingTip ? (
        <div className="ll-notice" data-tone="good">
          <span>
            <strong>{t('report.speakingTip')}: </strong>
            {result.speakingTip}
          </span>
        </div>
      ) : null}

      <div className="ll-actions-row">
        <button type="button" className="ll-btn ll-btn-tonal ll-btn-sm" onClick={() => onInsert(result.polishedText)}>
          {t('action.insert')}
        </button>
        <button type="button" className="ll-btn ll-btn-sm" onClick={() => onCopy(result.polishedText)}>
          {t('action.copy')}
        </button>
      </div>
    </CollapsibleCard>
  )
}
