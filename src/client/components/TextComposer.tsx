import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  CEFR_LEVEL_OPTIONS,
  SOURCE_LANGUAGE_OPTIONS,
  SUPPORTED_LANGUAGES,
  languageShortCode,
} from '../../shared/defaults.ts'
import type { CefrLevel } from '../../shared/types.ts'
import { SendIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'

export interface TextComposerProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  busy: boolean
  disabled?: boolean
  sourceLanguage?: string
  targetLanguage?: string
  targetLevel?: CefrLevel
  onQuickTargetChange?: (patch: {
    sourceLanguage?: string
    targetLanguage?: string
    targetLevel?: CefrLevel
  }) => void
  lang?: 'zh' | 'en'
  t: TranslateFn
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)

export function TextComposer({
  value,
  onChange,
  onSubmit,
  busy,
  disabled,
  sourceLanguage = 'auto',
  targetLanguage = 'en-US',
  targetLevel = 'B1',
  onQuickTargetChange,
  lang = 'zh',
  t,
}: TextComposerProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  const popRef = useRef<HTMLDivElement | null>(null)
  const [popOpen, setPopOpen] = useState(false)

  useEffect(() => {
    if (!popOpen) return
    const onOutside = (e: MouseEvent): void => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setPopOpen(false)
      }
    }
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') setPopOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [popOpen])

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      event.preventDefault()
      if (!busy && !disabled && value.trim().length > 0) {
        onSubmit()
      }
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <textarea
        ref={ref}
        className="ll-textarea"
        placeholder={t('text.placeholder')}
        value={value}
        disabled={busy || disabled}
        onChange={e => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        rows={3}
      />
      <div className="ll-text-footer">
        <div className="ll-text-meta" ref={popRef}>
          {onQuickTargetChange ? (
            <button
              type="button"
              className="ll-target-pill"
              title={t('text.quickTargetTitle')}
              aria-expanded={popOpen}
              onClick={() => setPopOpen(o => !o)}
            >
              <span>{languageShortCode(targetLanguage)}</span>
              <span aria-hidden="true" style={{ opacity: 0.5 }}>·</span>
              <span>{targetLevel}</span>
            </button>
          ) : null}
          <span className="ll-hint">{isMac ? t('text.hintMac') : t('text.hint')}</span>

          {popOpen && onQuickTargetChange ? (
            <div className="ll-target-popover" role="dialog" aria-label={t('text.quickTargetTitle')}>
              <div className="ll-field">
                <label className="ll-field-label" htmlFor="ll-quick-src">{t('settings.prompt.sourceLang')}</label>
                <select
                  id="ll-quick-src"
                  className="ll-select"
                  value={sourceLanguage}
                  onChange={e => onQuickTargetChange({ sourceLanguage: e.target.value })}
                >
                  {SOURCE_LANGUAGE_OPTIONS.map(opt => (
                    <option key={opt.code} value={opt.code}>
                      {lang === 'zh' ? opt.labelZh : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ll-field">
                <label className="ll-field-label" htmlFor="ll-quick-tgt">{t('settings.prompt.targetLang')}</label>
                <select
                  id="ll-quick-tgt"
                  className="ll-select"
                  value={targetLanguage}
                  onChange={e => onQuickTargetChange({ targetLanguage: e.target.value })}
                >
                  {SUPPORTED_LANGUAGES.map(opt => (
                    <option key={opt.code} value={opt.code}>
                      {lang === 'zh' ? opt.labelZh : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ll-field">
                <label className="ll-field-label" htmlFor="ll-quick-lvl">{t('settings.prompt.targetLevel')}</label>
                <select
                  id="ll-quick-lvl"
                  className="ll-select"
                  value={targetLevel}
                  onChange={e => onQuickTargetChange({ targetLevel: e.target.value as CefrLevel })}
                >
                  {CEFR_LEVEL_OPTIONS.map(opt => (
                    <option key={opt.code} value={opt.code}>
                      {lang === 'zh' ? opt.labelZh : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="ll-btn ll-btn-primary ll-btn-sm"
          disabled={busy || disabled || value.trim().length === 0}
          onClick={onSubmit}
        >
          <SendIcon size={14} />
          {t('action.send')}
        </button>
      </div>
    </div>
  )
}
