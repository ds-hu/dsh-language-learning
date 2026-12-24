import { useRef } from 'react'
import { PLUGIN_ID } from '../shared/defaults.ts'
import { PracticePanel, type InputActionsLike } from './components/PracticePanel.tsx'
import { SettingsSection } from './components/SettingsSection.tsx'
import { PracticeGuideIcon, TabGlyphIcon, WaveBadgeIcon } from './icons.tsx'
import { en, formatMessage, zh, type TranslateFn } from './locales.ts'
import { ClientModelCatalog } from './model-catalog.ts'
import { PLUGIN_STYLES } from './styles.ts'

const NS = 'languageLearning'
const TAB_ID = `${PLUGIN_ID}/practice`
const TAB_KIND = 'language-practice'
const SETTINGS_ID = 'language-learning'
const STYLE_ATTR = 'data-dsh-language-learning-style'

interface ClientContextLike {
  locale: {
    register(ns: string, dicts: Record<string, Record<string, string>>): () => void
    bind(ns: string): (key: string, params?: Record<string, string | number>) => string
    language?: string
  }
  slots: {
    inject(slotName: string, fn: () => () => void): () => void
    register(options: Record<string, unknown>, component: unknown): () => void
  }
  sidebarRightTabs: {
    register(definition: Record<string, unknown>): () => void
  }
  remote: {
    models?: {
      catalog(): Promise<
        | { ok: true; value: { groups: ReadonlyArray<{ id: string; name: string; models: ReadonlyArray<{ id: string; name: string }> }> } }
        | { ok: false; error: { code: string; message: string } }
      >
    }
    $on?: (event: string, listener: () => void) => () => void
  }
  on?: (event: string, listener: () => void) => () => void
  get(name: string): unknown
  effect(fn: () => () => void, label?: string): () => void
}

export const inject = ['slots', 'locale', 'sidebarRightTabs', 'remote', 'remote.models']

function makeTranslator(bound: (key: string, params?: Record<string, string | number>) => string): TranslateFn {
  return (key, params) => {
    try {
      const value = bound(key, params)
      if (value && value !== key) return value
    } catch {
      // Fallback below.
    }
    const fallback = zh[key] ?? en[key] ?? key
    return formatMessage(fallback, params)
  }
}

export function apply(ctx: ClientContextLike): void {
  const t = makeTranslator(ctx.locale.bind(NS))

  // Mount scoped Material 3 Expressive stylesheet with guaranteed teardown on unload/HMR.
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => undefined
    const existing = document.querySelector(`style[${STYLE_ATTR}]`)
    existing?.remove()
    const style = document.createElement('style')
    style.setAttribute(STYLE_ATTR, PLUGIN_ID)
    style.textContent = PLUGIN_STYLES
    document.head.appendChild(style)
    return () => {
      style.remove()
    }
  }, 'language-learning: styles')

  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'language-learning: dictionaries')

  const catalog = new ClientModelCatalog(ctx.remote)

  // Refresh catalog whenever Host models, settings, credentials, or connection reset.
  ctx.effect(() => {
    const disposers: Array<() => void> = []
    if (ctx.remote.$on) {
      for (const evt of [
        'llm/adapters-updated',
        'llm/models-updated',
        'settings/document-updated',
        'credentials/record-updated',
        'credentials/reference-updated',
      ]) {
        disposers.push(ctx.remote.$on(evt, () => { void catalog.load(true) }))
      }
    }
    if (ctx.on) {
      disposers.push(ctx.on('connection/reset', () => { void catalog.load(true) }))
    }
    return () => {
      for (const dispose of disposers) dispose()
    }
  }, 'language-learning: model catalog invalidation')

  const openSettings = (): void => {
    const nav = ctx.get('settings') as { open?: (sectionId?: string) => void; openSettings?: (sectionId?: string) => void } | undefined
    if (nav?.openSettings) nav.openSettings(SETTINGS_ID)
    else if (nav?.open) nav.open(SETTINGS_ID)
  }

  // Register right-sidebar tab type alongside Workspace files, New terminal, and Browser.
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: TAB_ID,
    kind: TAB_KIND,
    priority: 'extension',
    keepMounted: true,
    title: () => t('tab.title'),
    guide: [{
      id: 'language-practice',
      order: 40,
      title: () => t('guide.title'),
      description: () => t('guide.description'),
      icon: PracticeGuideIcon,
    }],
  }), 'language-learning: sidebar tab type')

  // Body component receives DSH session-scoped standard props (inputActions, useInput).
  function PracticeTabBody(props: {
    inputActions?: InputActionsLike
    useInput?: <R>(selector: (state: { draft: string }) => R) => R
  }) {
    const currentDraft = props.useInput ? props.useInput(s => s.draft) : ''
    const latestDraftRef = useRef(currentDraft)
    latestDraftRef.current = currentDraft
    const hasSettingsNav = Boolean(ctx.get('settings') || ctx.get('uiSettings'))
    const lang = (ctx.locale.language ?? 'zh').toLowerCase().startsWith('en') ? 'en' : 'zh'
    return (
      <PracticePanel
        catalog={catalog}
        t={t}
        lang={lang}
        inputActions={props.inputActions}
        readDraft={() => latestDraftRef.current}
        openSettings={hasSettingsNav ? openSettings : undefined}
      />
    )
  }

  function PracticeTabTitle() {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <TabGlyphIcon size={14} />
        <span>{t('tab.title')}</span>
      </span>
    )
  }

  function LanguageSettingsView() {
    const lang = (ctx.locale.language ?? 'zh').toLowerCase().startsWith('en') ? 'en' : 'zh'
    return <SettingsSection t={t} lang={lang} />
  }

  function LanguageSettingsIcon(props: { size?: number }) {
    return <WaveBadgeIcon size={props.size ?? 16} />
  }

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab', key: TAB_ID },
    PracticeTabBody,
  )), 'language-learning: sidebar tab body')

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab.title', key: TAB_ID },
    PracticeTabTitle,
  )), 'language-learning: sidebar tab title')

  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register(
    {
      name: 'settings.section',
      id: SETTINGS_ID,
      order: 50,
      label: () => t('settings.nav'),
    },
    LanguageSettingsView,
  )), 'language-learning: settings section')

  ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register(
    {
      name: 'settings.section.icon',
      id: SETTINGS_ID,
    },
    LanguageSettingsIcon,
  )), 'language-learning: settings icon')
}
