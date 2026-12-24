import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import yaml from 'js-yaml'

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)))

const pkg = JSON.parse(await readFile(join(rootDir, 'package.json'), 'utf8'))
assert.equal(pkg.name, '@ds-hu/dsh-language-learning')
assert.equal(pkg.type, 'module')
assert.ok(pkg.dsh?.bundle?.patch, 'missing dsh.bundle.patch')
assert.equal(pkg.dsh?.client?.platform, 'web', 'dsh.client.platform must be web')
assert.ok(pkg.engines?.dsh, 'missing engines.dsh')
assert.ok(pkg.exports?.['.'], 'missing . export')
assert.ok(pkg.exports?.['./client'], 'missing ./client export')
assert.ok(pkg.exports?.['./locale/*.json'], 'missing ./locale/*.json export')
assert.ok(pkg.exports?.['./icon'], 'missing ./icon export')

// Verify cordis.patch.yml
const patchText = await readFile(join(rootDir, pkg.dsh.bundle.patch), 'utf8')
const patch = yaml.load(patchText)
assert.ok(Array.isArray(patch) && patch.length > 0, 'cordis.patch.yml must be a non-empty array')
assert.equal(patch[0]?.insert?.[0]?.name, pkg.name, 'patch insert row must match package name')

// Verify locale metadata & detail docs
for (const localeFile of ['locale/en.json', 'locale/zh.json']) {
  const data = JSON.parse(await readFile(join(rootDir, localeFile), 'utf8'))
  assert.ok(data.meta?.title, `${localeFile} missing meta.title`)
  assert.ok(data.meta?.description, `${localeFile} missing meta.description`)
  assert.ok(data.meta?.detail, `${localeFile} missing meta.detail`)
  const detailPath = join(rootDir, data.meta.detail)
  const detailText = await readFile(detailPath, 'utf8')
  const imgMatch = detailText.match(/^!\[[^\]]*\]\(([^)]+)\)\s*$/)
  assert.ok(imgMatch, `${data.meta.detail} must contain exactly one image line`)
  const imgPath = join(dirname(detailPath), imgMatch[1])
  const imgStat = await stat(imgPath)
  assert.ok(imgStat.size > 0 && imgStat.size < 5 * 1024 * 1024, `${imgPath} size out of bounds`)
  const imgContent = await readFile(imgPath, 'utf8')
  assert.ok(!/<script|<style|<foreignObject|<text[\s>]/i.test(imgContent), `${imgPath} contains disallowed SVG tags`)
}

// Verify icon.svg self-contained constraints
const iconStat = await stat(join(rootDir, 'icon.svg'))
assert.ok(iconStat.size > 0 && iconStat.size < 256 * 1024, 'icon.svg exceeds 256 KiB')
const iconSvg = await readFile(join(rootDir, 'icon.svg'), 'utf8')
assert.ok(iconSvg.includes('viewBox="0 0 36 36"'), 'icon.svg should use 36x36 viewBox')
assert.ok(!/<script|<style|<image|<foreignObject|<text[\s>]|animate/i.test(iconSvg), 'icon.svg has disallowed tags')

// Verify built artifacts exist and respect DSH Client purity rules
const hostText = await readFile(join(rootDir, 'lib/index.js'), 'utf8')
assert.ok(hostText.includes('apply'), 'lib/index.js missing apply export')
assert.ok(hostText.includes('Config'), 'lib/index.js missing Config export')

const clientText = await readFile(join(rootDir, 'lib/client.js'), 'utf8')
const forbidden = [
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-model-selection',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-experimental-client-ui-voice-input',
]
for (const dep of forbidden) {
  assert.ok(!clientText.includes(`require("${dep}")`) && !clientText.includes(`require('${dep}')`), `Forbidden client require: ${dep}`)
}

// Smoke-load lib/client.js into a sandboxed __ModuleLoader__ and confirm zero top-level side effects
let loaded = null
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(def) {
        loaded = def
      },
    },
  },
  console,
  navigator: { userAgent: '', platform: '' },
}
vm.runInNewContext(clientText, sandbox, { filename: 'lib/client.js' })
assert.ok(loaded, 'lib/client.js did not call window.__ModuleLoader__.load')
assert.equal(loaded.id, pkg.name, 'module loader id must match package name')
assert.equal(typeof loaded.factory, 'function', 'factory must be a function')

const mockReact = { createElement: () => null, Fragment: Symbol('Fragment') }
const exportsObj = loaded.factory((id) => {
  if (id === 'react' || id === 'react/jsx-runtime') return mockReact
  throw new Error(`Unexpected baseline require: ${id}`)
})
assert.equal(typeof exportsObj.apply, 'function', 'client factory must export apply()')
assert.ok(Array.isArray(exportsObj.inject), 'client factory must export inject array')

console.log('Bundle verification passed for', pkg.name)
