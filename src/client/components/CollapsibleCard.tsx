import type { ReactNode } from 'react'
import { ChevronDownIcon } from '../icons.tsx'

export interface CollapsibleCardProps {
  open: boolean
  onToggle: () => void
  icon?: ReactNode
  title: string
  subtitle?: string
  badges?: ReactNode
  children: ReactNode
}

export function CollapsibleCard({
  open,
  onToggle,
  icon,
  title,
  subtitle,
  badges,
  children,
}: CollapsibleCardProps) {
  return (
    <section className="ll-accordion" data-open={open ? 'true' : 'false'}>
      <button
        type="button"
        className="ll-accordion-head"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="ll-accordion-left">
          {icon}
          <span className="ll-accordion-title-wrap">
            <span className="ll-accordion-title">{title}</span>
            {subtitle ? <span className="ll-accordion-sub">{subtitle}</span> : null}
          </span>
        </span>
        <span className="ll-accordion-right">
          {badges}
          <span className="ll-chevron">
            <ChevronDownIcon size={16} />
          </span>
        </span>
      </button>
      <div className="ll-accordion-body-wrap">
        <div className="ll-accordion-body-inner">
          <div className="ll-accordion-body">{children}</div>
        </div>
      </div>
    </section>
  )
}
