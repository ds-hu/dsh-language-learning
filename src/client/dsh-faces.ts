/**
 * DSH client faces this plugin binds to, kept pure so the resolution rules stay
 * testable without a browser or a Cordis context.
 */

/** Copy language this plugin writes its own metadata in. */
export type UiLanguage = 'zh' | 'en'

/**
 * Map the active DSH locale id to this plugin's copy language. DSH falls back to
 * English whenever the browser names no registered language, so only a Chinese
 * tag selects the Chinese copy.
 * @param activeLocaleId - `LocaleSnapshot.active`, such as `zh`, `zh-CN`, or `en`.
 * @returns the language for provider labels, badges, and size metadata.
 */
export function resolveUiLanguage(activeLocaleId: string | undefined): UiLanguage {
  return (activeLocaleId ?? '').toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/** Cross-plugin navigation into the Settings dialog, provided by `ui-settings-general`. */
export interface SettingsNavigationFace {
  /**
   * Open the Settings dialog on one registered `settings.section` id.
   * @param target - the section to show.
   */
  open(target: { readonly section: string }): void
}

/**
 * Resolve the Settings opener when the dialog shell is available. The face is
 * optional, so a composition without it returns undefined and the caller hides
 * its shortcut instead of rendering a dead control.
 * @param get - context lookup, normally `key => ctx.get(key)`.
 * @param sectionId - this plugin's registered `settings.section` id.
 * @returns the opener, or undefined when no shell provides the navigation face.
 */
export function createSettingsOpener(
  get: (key: string) => unknown,
  sectionId: string,
): (() => void) | undefined {
  const navigation = get('settingsNavigation') as Partial<SettingsNavigationFace> | undefined
  const open = navigation?.open
  if (typeof open !== 'function') return undefined
  return () => { open({ section: sectionId }) }
}
