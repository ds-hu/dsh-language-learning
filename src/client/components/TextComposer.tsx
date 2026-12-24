import { useRef, type KeyboardEvent } from 'react'
import { SendIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'

export interface TextComposerProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  busy: boolean
  disabled?: boolean
  t: TranslateFn
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)

export function TextComposer({ value, onChange, onSubmit, busy, disabled, t }: TextComposerProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null)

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
        <span className="ll-hint">{isMac ? t('text.hintMac') : t('text.hint')}</span>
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
