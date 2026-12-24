/**
 * Headless Playwright visual verification executed ONLY inside GitHub Actions CI.
 * Renders the actual React components (toolbar, ModelPicker, Practice cards,
 * PolishReportCard, PronunciationReport, ShadowingCard, SettingsSection tabs)
 * with DSH's exact light & dark `--dsw-alias-*` tokens across desktop & mobile.
 */
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(rootDir, 'ci-screenshots')
await mkdir(outDir, { recursive: true })

const harnessSource = `
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PLUGIN_STYLES } from './src/client/styles.ts'
import { en, formatMessage, zh } from './src/client/locales.ts'
import { ClientModelCatalog } from './src/client/model-catalog.ts'
import { ModelPicker } from './src/client/components/ModelPicker.tsx'
import { PolishReportCard } from './src/client/components/PolishReportCard.tsx'
import { PronunciationReport } from './src/client/components/PronunciationReport.tsx'
import { ShadowingCard } from './src/client/components/ShadowingCard.tsx'
import { SettingsSection } from './src/client/components/SettingsSection.tsx'
import { VoiceControl } from './src/client/components/VoiceControl.tsx'
import { TextComposer } from './src/client/components/TextComposer.tsx'
import { KeyboardIcon, MicIcon, SettingsIcon } from './src/client/icons.tsx'
import { DEFAULT_CONFIG } from './src/shared/defaults.ts'

window.fetch = async (url) => {
  if (String(url).endsWith('/config')) {
    return new Response(JSON.stringify({
      config: DEFAULT_CONFIG,
      credentialStatus: { configured: true, masked: '8a9f••••32c1', source: 'credentials', writable: true },
      configWritable: true,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return new Response(JSON.stringify({ ok: true, latencyMs: 68 }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const style = document.createElement('style')
style.textContent = PLUGIN_STYLES
document.head.appendChild(style)

const mockCatalog = new ClientModelCatalog({
  models: {
    async catalog() {
      return {
        ok: true,
        value: {
          groups: [
            {
              id: 'deepseek-account',
              name: 'DeepSeek',
              models: [
                { id: 'deepseek-chat', name: 'DeepSeek Chat', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'high' } },
              ],
            },
          ],
        },
      }
    },
  },
})

const samplePolish = {
  originalText: 'I am very agree with your idea and we should think carefully about this bug.',
  polishedText: 'I strongly agree with your approach, and we should think through this bug carefully.',
  summary: '优化了副词搭配（strongly agree）与技术语境用词（approach），句子更自然流畅。',
  detectedTone: 'natural',
  cefrBefore: 'B1',
  cefrAfter: 'B2',
  annotations: [
    { original: 'am very agree', revised: 'strongly agree', category: 'grammar', severity: 'important', explanation: 'agree 为动词，不能用 am + very 修饰；表达强烈赞同应使用 strongly agree。' },
    { original: 'idea', revised: 'approach', category: 'word_choice', severity: 'minor', explanation: '工程讨论中 approach 比 idea 更准确具体。' },
  ],
  vocabularyUpgrades: [
    { basic: 'think carefully about', better: 'think through', note: '更地道的动词短语，表示全面推敲。' },
  ],
  speakingTip: '重读 "strongly" 和 "through"，在逗号后自然短暂停顿。',
}

const samplePron = {
  transcript: 'I strongly agree with your approach.',
  referenceText: 'I strongly agree with your approach.',
  language: 'en-US',
  isScripted: true,
  prosodySupported: true,
  pronScore: 84,
  accuracyScore: 86,
  fluencyScore: 82,
  completenessScore: 100,
  prosodyScore: 78,
  durationMs: 2800,
  assessedAt: 1,
  words: [
    { word: 'I', accuracyScore: 95, errorType: 'None', offsetMs: 0, durationMs: 120, syllables: [], phonemes: [] },
    { word: 'strongly', accuracyScore: 74, errorType: 'Mispronunciation', offsetMs: 130, durationMs: 420,
      syllables: [{ syllable: 'strɔŋ', grapheme: 'strong', accuracyScore: 70, offsetMs: 130, durationMs: 280 }, { syllable: 'li', grapheme: 'ly', accuracyScore: 92, offsetMs: 410, durationMs: 140 }],
      phonemes: [{ phoneme: 's', accuracyScore: 94, offsetMs: 130, durationMs: 70, nbestPhonemes: [] }, { phoneme: 'θ', accuracyScore: 52, offsetMs: 200, durationMs: 90, nbestPhonemes: [{ phoneme: 's', score: 81 }, { phoneme: 'θ', score: 52 }] }],
      prosody: { breakErrors: ['UnexpectedBreak'], intonationErrors: [] },
    },
    { word: 'agree', accuracyScore: 93, errorType: 'None', offsetMs: 560, durationMs: 360, syllables: [], phonemes: [] },
    { word: 'with', accuracyScore: 58, errorType: 'Mispronunciation', offsetMs: 930, durationMs: 210, syllables: [], phonemes: [{ phoneme: 'ð', accuracyScore: 44, offsetMs: 1020, durationMs: 80, nbestPhonemes: [{ phoneme: 'z', score: 77 }, { phoneme: 'ð', score: 44 }] }] },
    { word: 'your', accuracyScore: 89, errorType: 'None', offsetMs: 1150, durationMs: 200, syllables: [], phonemes: [] },
    { word: 'approach', accuracyScore: 96, errorType: 'None', offsetMs: 1360, durationMs: 520, syllables: [], phonemes: [] },
  ],
}

const dict = window.__LANG__ === 'en' ? en : zh
const t = (key, params) => formatMessage(dict[key] ?? key, params)

function App() {
  const mode = window.__VIEW__ || 'practice'
  const [inputMode, setInputMode] = useState(window.__INPUT__ || 'voice')
  const [model, setModel] = useState({ provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' })
  const [polishOpen, setPolishOpen] = useState(window.__EXPAND__ === true)
  const [pronOpen, setPronOpen] = useState(window.__EXPAND__ === true)

  if (mode === 'settings') {
    return React.createElement('div', { style: { padding: 20, maxWidth: 740, margin: '0 auto' } },
      React.createElement(SettingsSection, { t, lang: window.__LANG__ === 'en' ? 'en' : 'zh' }))
  }

  return React.createElement('div', { className: 'll-root', style: { maxWidth: 420, margin: '0 auto', minHeight: '100vh' } },
    React.createElement('div', { className: 'll-toolbar' },
      React.createElement('div', { className: 'll-segmented', 'data-mode': inputMode },
        React.createElement('span', { className: 'll-segmented-thumb' }),
        React.createElement('button', { type: 'button', className: 'll-seg-btn', 'aria-pressed': inputMode === 'voice', onClick: () => setInputMode('voice') },
          React.createElement(MicIcon, { size: 14 }), t('mode.voice')),
        React.createElement('button', { type: 'button', className: 'll-seg-btn', 'aria-pressed': inputMode === 'text', onClick: () => setInputMode('text') },
          React.createElement(KeyboardIcon, { size: 14 }), t('mode.text'))),
      React.createElement('div', { className: 'll-toolbar-right' },
        React.createElement(ModelPicker, { catalog: mockCatalog, value: model, onChange: setModel, t }),
        React.createElement('button', { type: 'button', className: 'll-icon-btn', 'aria-label': t('action.settings') },
          React.createElement(SettingsIcon, { size: 16 })))),
    React.createElement('div', { className: 'll-stage-card', 'data-recording': window.__RECORDING__ ? 'true' : 'false' },
      inputMode === 'text'
        ? React.createElement(TextComposer, { value: samplePolish.originalText, onChange: () => {}, onSubmit: () => {}, busy: false, t })
        : React.createElement(VoiceControl, { recording: Boolean(window.__RECORDING__), busy: false, elapsedSec: 12, maxDurationSec: 60, amplitude: 0.65, onToggle: () => {}, onCancel: () => {}, t })),
    React.createElement('div', { className: 'll-notice', 'data-tone': 'good' },
      React.createElement('span', null, t('status.insertedAppend')),
      React.createElement('button', { type: 'button', className: 'll-btn ll-btn-sm' }, t('action.undo'))),
    React.createElement(PolishReportCard, { result: samplePolish, open: polishOpen, onToggle: () => setPolishOpen(o => !o), onCopy: () => {}, onInsert: () => {}, t }),
    React.createElement(PronunciationReport, { result: samplePron, open: pronOpen, onToggle: () => setPronOpen(o => !o), t }),
    React.createElement(ShadowingCard, {
      polishedText: samplePolish.polishedText, originalText: samplePolish.originalText,
      config: DEFAULT_CONFIG, azureConfigured: true,
      attempts: [{ id: 'a1', result: { ...samplePron, pronScore: 89, accuracyScore: 91, fluencyScore: 87, prosodyScore: 85 }, deltaPronScore: 5 }],
      onAssessAudio: async () => {}, busy: false, t,
    }),
  )
}

createRoot(document.getElementById('app')).render(React.createElement(App))
`

const bundle = await build({
  stdin: { contents: harnessSource, resolveDir: rootDir, loader: 'tsx' },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
})

const makeHtml = (theme, opts) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root {
    --dsw-alias-bg-base: ${theme === 'dark' ? '#17191d' : '#ffffff'};
    --dsw-alias-bg-layer-1: ${theme === 'dark' ? '#1f2228' : '#ffffff'};
    --dsw-alias-card-fill: ${theme === 'dark' ? '#23262d' : '#f6f7f9'};
    --dsw-alias-label-primary: ${theme === 'dark' ? '#eef1f6' : '#181a1f'};
    --dsw-alias-label-secondary: ${theme === 'dark' ? '#b3bac7' : '#4f5664'};
    --dsw-alias-label-tertiary: ${theme === 'dark' ? '#858d9d' : '#6f7785'};
    --dsw-alias-border-l2: ${theme === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.09)'};
    --dsw-alias-border-l3: ${theme === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)'};
    --dsw-alias-interactive-bg-hover: ${theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(38,49,72,0.06)'};
    --dsw-alias-interactive-bg-active: ${theme === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(38,49,72,0.16)'};
    --dsw-alias-state-business-primary: ${theme === 'dark' ? '#5c8dff' : '#4176e6'};
    --dsw-alias-state-success-primary: #22a06b;
    --dsw-alias-state-warn-primary: #d99b26;
    --dsw-alias-state-error-primary: #e05252;
  }
  html, body { margin: 0; padding: 0; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
</style>
</head>
<body ${theme === 'dark' ? 'data-ds-dark-theme="true"' : ''}>
<div id="app"></div>
<script>
  window.__VIEW__ = ${JSON.stringify(opts.view)};
  window.__EXPAND__ = ${JSON.stringify(Boolean(opts.expand))};
  window.__RECORDING__ = ${JSON.stringify(Boolean(opts.recording))};
  window.__INPUT__ = ${JSON.stringify(opts.input || 'voice')};
  window.__LANG__ = ${JSON.stringify(opts.lang || 'zh')};
</script>
<script>${bundle.outputFiles[0].text}</script>
</body>
</html>`

const browser = await chromium.launch()
const errors = []
const cases = [
  { file: 'practice-desktop-light.png', theme: 'light', viewport: { width: 460, height: 860 }, view: 'practice', expand: false, recording: false },
  { file: 'practice-desktop-dark-expanded.png', theme: 'dark', viewport: { width: 460, height: 1200 }, view: 'practice', expand: true, recording: true },
  { file: 'practice-mobile-light-text.png', theme: 'light', viewport: { width: 390, height: 844 }, view: 'practice', expand: true, input: 'text' },
  { file: 'settings-azure-light.png', theme: 'light', viewport: { width: 780, height: 760 }, view: 'settings', tab: 'azure' },
  { file: 'settings-prompt-dark.png', theme: 'dark', viewport: { width: 780, height: 760 }, view: 'settings', tab: 'prompt' },
  { file: 'settings-general-mobile-light.png', theme: 'light', viewport: { width: 390, height: 820 }, view: 'settings', tab: 'general' },
]

for (const c of cases) {
  const page = await browser.newPage({ viewport: c.viewport })
  page.on('pageerror', (err) => errors.push(`${c.file}: ${err.message}`))
  await page.setContent(makeHtml(c.theme, c), { waitUntil: 'load' })
  if (c.expand) {
    const chip = page.locator('.ll-word-chip', { hasText: 'strongly' }).first()
    if (await chip.count()) await chip.click()
    const phoneme = page.locator('.ll-phoneme-chip', { hasText: 'θ' }).first()
    if (await phoneme.count()) await phoneme.click()
  }
  if (c.view === 'settings' && c.tab === 'prompt') {
    await page.locator('.ll-tab-btn').nth(1).click()
  } else if (c.view === 'settings' && c.tab === 'general') {
    await page.locator('.ll-tab-btn').nth(2).click()
  }
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(outDir, c.file), fullPage: true })
  await page.close()
}

await browser.close()
if (errors.length > 0) {
  console.error('Page errors encountered during visual verification:\n' + errors.join('\n'))
  process.exit(1)
}
await writeFile(join(outDir, 'README.txt'), 'Generated by CI Playwright visual verification.\n', 'utf8')
console.log('Captured', cases.length, 'CI screenshots with 0 page errors in', outDir)
