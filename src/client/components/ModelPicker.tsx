import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { ModelRef } from '../../shared/types.ts'
import { CheckIcon, ChevronDownIcon } from '../icons.tsx'
import type { TranslateFn } from '../locales.ts'
import type { CatalogModel, ClientModelCatalog } from '../model-catalog.ts'

export interface ModelPickerProps {
  catalog: ClientModelCatalog
  value: ModelRef | null
  onChange: (next: ModelRef) => void
  t: TranslateFn
  disabled?: boolean
}

function fuzzyMatch(text: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const hay = text.toLowerCase()
  if (hay.includes(q)) return true
  let pos = 0
  for (const ch of q) {
    pos = hay.indexOf(ch, pos)
    if (pos === -1) return false
    pos += 1
  }
  return true
}

export function ModelPicker({ catalog, value, onChange, t, disabled }: ModelPickerProps) {
  const snapshot = useSyncExternalStore(
    fn => catalog.subscribe(fn),
    () => catalog.getSnapshot(),
  )
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    void catalog.load()
  }, [catalog])

  const allChoices = useMemo(() => {
    const out: Array<{ providerId: string; providerName: string; model: CatalogModel }> = []
    for (const group of snapshot.groups) {
      for (const model of group.models) {
        out.push({ providerId: group.id, providerName: group.name, model })
      }
    }
    return out
  }, [snapshot.groups])

  // Auto-select the first available model if nothing valid is currently selected.
  useEffect(() => {
    if (snapshot.status !== 'ready' || allChoices.length === 0) return
    const exists = value && allChoices.some(c => c.providerId === value.provider && c.model.id === value.model)
    if (!exists) {
      const first = allChoices[0]!
      onChange({
        provider: first.providerId,
        model: first.model.id,
        ...(first.model.reasoning?.defaultEffort ? { reasoningEffort: first.model.reasoning.defaultEffort } : {}),
      })
    }
  }, [snapshot.status, allChoices, value, onChange])

  const currentChoice = useMemo(
    () => allChoices.find(c => c.providerId === value?.provider && c.model.id === value?.model),
    [allChoices, value],
  )

  const filteredGroups = useMemo(() => {
    return snapshot.groups
      .map(group => ({
        ...group,
        models: group.models.filter(
          m => fuzzyMatch(m.name, query) || fuzzyMatch(m.id, query) || fuzzyMatch(group.name, query),
        ),
      }))
      .filter(group => group.models.length > 0)
  }, [snapshot.groups, query])

  const positionMenu = (): void => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const menuWidth = Math.min(292, window.innerWidth - 24)
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12))
    const spaceBelow = window.innerHeight - rect.bottom
    const top = spaceBelow > 240 ? rect.bottom + 6 : Math.max(12, rect.top - Math.min(360, rect.top - 16))
    setMenuPos({ top, left })
  }

  useEffect(() => {
    if (!open) return
    positionMenu()
    if (allChoices.length > 4) {
      requestAnimationFrame(() => searchRef.current?.focus())
    }
    const onOutside = (event: MouseEvent): void => {
      if (triggerRef.current?.contains(event.target as Node)) return
      if (menuRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const onResize = (): void => positionMenu()
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [open, allChoices.length])

  const toggleOpen = (): void => {
    if (disabled) return
    if (!open) {
      setQuery('')
      void catalog.load(snapshot.status === 'error')
    }
    setOpen(prev => !prev)
  }

  const label = currentChoice?.model.name
    ?? (snapshot.status === 'loading' ? t('model.loading') : t('model.select'))
  const effortName = currentChoice?.model.reasoning?.efforts.find(e => e.id === value?.reasoningEffort)?.name

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="ll-model-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={currentChoice ? `${currentChoice.providerName} · ${currentChoice.model.name}` : label}
        onClick={toggleOpen}
      >
        <span className="ll-model-trigger-name">{label}</span>
        {effortName ? <span className="ll-model-trigger-effort">{effortName}</span> : null}
        <ChevronDownIcon size={14} />
      </button>

      {open && menuPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              className="ll-model-menu"
              role="dialog"
              aria-label={t('model.select')}
              style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
            >
              {allChoices.length > 4 ? (
                <div className="ll-model-search-wrap">
                  <input
                    ref={searchRef}
                    type="search"
                    className="ll-model-search"
                    placeholder={t('model.search')}
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                  />
                </div>
              ) : null}

              <div className="ll-model-list" role="listbox">
                {snapshot.status === 'error' ? (
                  <div className="ll-model-empty">
                    <div>{snapshot.error || t('model.empty')}</div>
                    <button
                      type="button"
                      className="ll-btn ll-btn-sm"
                      style={{ marginTop: 8 }}
                      onClick={() => void catalog.load(true)}
                    >
                      {t('model.retry')}
                    </button>
                  </div>
                ) : filteredGroups.length === 0 ? (
                  <div className="ll-model-empty">
                    {allChoices.length === 0 ? t('model.empty') : t('model.noMatch')}
                  </div>
                ) : (
                  filteredGroups.map(group => (
                    <div key={group.id}>
                      <div className="ll-model-group-label">{group.name}</div>
                      {group.models.map((model) => {
                        const selected = value?.provider === group.id && value?.model === model.id
                        return (
                          <button
                            key={`${group.id}:${model.id}`}
                            type="button"
                            role="option"
                            aria-checked={selected}
                            aria-selected={selected}
                            className="ll-model-item"
                            onClick={() => {
                              onChange({
                                provider: group.id,
                                model: model.id,
                                ...(model.reasoning?.defaultEffort ? { reasoningEffort: model.reasoning.defaultEffort } : {}),
                              })
                              setOpen(false)
                              triggerRef.current?.focus()
                            }}
                          >
                            <span className="ll-model-trigger-name">{model.name}</span>
                            {selected ? <CheckIcon size={14} /> : null}
                          </button>
                        )
                      })}
                    </div>
                  ))
                )}
              </div>

              {currentChoice?.model.reasoning && currentChoice.model.reasoning.efforts.length > 0 ? (
                <div className="ll-model-efforts">
                  <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-tertiary)' }}>
                    {t('model.effort')}
                  </span>
                  {currentChoice.model.reasoning.efforts.map((eff) => {
                    const active = (value?.reasoningEffort ?? currentChoice.model.reasoning?.defaultEffort) === eff.id
                    return (
                      <button
                        key={eff.id}
                        type="button"
                        className="ll-effort-chip"
                        aria-pressed={active}
                        onClick={() => onChange({
                          provider: currentChoice.providerId,
                          model: currentChoice.model.id,
                          reasoningEffort: eff.id,
                        })}
                      >
                        {eff.name}
                      </button>
                    )
                  })}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
