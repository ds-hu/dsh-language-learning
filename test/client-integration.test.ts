import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createSettingsOpener, resolveUiLanguage } from '../src/client/dsh-faces.ts'

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)))

test('resolveUiLanguage selects Chinese only for zh locale tags', () => {
  for (const id of ['zh', 'zh-CN', 'zh-Hans', 'ZH-Hant']) {
    assert.equal(resolveUiLanguage(id), 'zh', id)
  }
})

test('resolveUiLanguage falls back to English like DSH does', () => {
  for (const id of ['en', 'en-US', 'ja', '', undefined]) {
    assert.equal(resolveUiLanguage(id), 'en', String(id))
  }
})

test('createSettingsOpener stays absent without the dialog shell', () => {
  assert.equal(createSettingsOpener(() => undefined, 'language-learning'), undefined)
  assert.equal(createSettingsOpener(() => ({}), 'language-learning'), undefined)
  assert.equal(createSettingsOpener(() => ({ open: 'not-a-function' }), 'language-learning'), undefined)
})

test('createSettingsOpener opens the registered section', () => {
  const seen: Array<{ section: string }> = []
  const get = (key: string) => (key === 'settingsNavigation'
    ? { open: (target: { section: string }) => { seen.push(target) } }
    : undefined)
  const open = createSettingsOpener(get, 'language-learning')
  assert.ok(open, 'opener must resolve while settingsNavigation is provided')
  open()
  assert.deepEqual(seen, [{ section: 'language-learning' }])
})

test('client module keeps DSH 0.4 service keys and drops removed APIs', async () => {
  const source = await readFile(join(rootDir, 'src/client/index.tsx'), 'utf8')
  const match = /export const inject = \[([^\]]*)\]/.exec(source)
  assert.ok(match, 'src/client/index.tsx must declare the inject array')
  const keys = (match[1] ?? '')
    .split(',')
    .map(entry => entry.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)
  assert.ok(keys.length > 0, 'inject array must not be empty')
  for (const key of keys) {
    assert.ok(!key.includes('.'), `associated service key must use ':' instead of '.': ${key}`)
  }
  for (const removed of ['ctx.locale.language', "'uiSettings'", "ctx.get('settings')"]) {
    assert.ok(!source.includes(removed), `removed DSH API still referenced: ${removed}`)
  }
})
