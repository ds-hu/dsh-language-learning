/**
 * Headless Playwright visual verification executed ONLY inside GitHub Actions CI.
 * Renders the actual React components across light/dark & desktop/mobile viewports
 * covering multi-provider settings, local service manager, prompt variables + preview,
 * translation dual-panel report, OpenPronounce reliability warning, and shadowing.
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
  const s = String(url)
  if (s.endsWith('/config')) {
    return new Response(JSON.stringify({
      config: { ...DEFAULT_CONFIG, speechProvider: window.__PROVIDER__ || 'azure' },
      credentialStatus: { configured: true, masked: '8a9f••••32c1', source: 'credentials', writable: true },
      providerStatus: { activeProvider: window.__PROVIDER__ || 'azure', supportsFreeSpeech: true, assessReady: true, sttReady: true, sttProvider: 'azure', ttsProvider: 'azure' },
      configWritable: true,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  if (s.endsWith('/services/status')) {
    return new Response(JSON.stringify({
      pythonFound: true,
      pythonCommand: 'python3',
      pythonVersion: '3.11.9',
      ffmpegFound: true,
      espeakFound: false,
      dataDir: '/home/demo/.dsh-language-learning',
      services: [
        { id: 'openpronounce', installed: true, version: '1.1.0', venvPath: '/home/demo/.dsh-language-learning/runtimes/openpronounce/venv', state: 'running', managed: true, url: 'http://127.0.0.1:8000', port: 8000, pid: 12345, logs: ['INFO: Uvicorn running on http://127.0.0.1:8000'] },
        { id: 'openpronounce-distilled', installed: true, version: '1.1.0', venvPath: '/home/demo/.dsh-language-learning/runtimes/openpronounce/venv', state: 'stopped', managed: false, url: 'http://127.0.0.1:8001', port: 8001, logs: [] },
        { id: 'pronunciada', installed: false, venvPath: '/home/demo/.dsh-language-learning/runtimes/pronunciada/venv', state: 'stopped', managed: false, url: 'http://127.0.0.1:8765', port: 8765, logs: [] },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return new Response(JSON.stringify({ ok: true, latencyMs: 68, version: '1.1.0', detail: 'wav2vec2-base-phones-en' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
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

const sampleTranslate = {
  originalText: '这个接口的报错信息不够清楚，能不能加一下具体的参数校验提示？',
  polishedText: 'The error message from this API is not clear enough. Could we add specific hints for parameter validation?',
  summary: '已将中文反馈翻译为自然清晰的 B1 英语表达（适合 CET-4 / 职场日常沟通）。',
  taskType: 'translate',
  detectedSourceLanguage: 'zh-CN',
  detectedTone: 'natural',
  cefrAfter: 'B1',
  annotations: [
    { original: '不够清楚', revised: 'not clear enough', category: 'naturalness', severity: 'minor', explanation: '常见 B1 表达，直接准确。' },
    { original: '能不能加一下', revised: 'Could we add', category: 'word_choice', severity: 'minor', explanation: '用 Could we 提出协作建议更礼貌。' },
  ],
  vocabularyUpgrades: [
    { basic: 'specific hints', better: 'clear validation messages', note: '技术文档与 PR 评论中更常见。' },
  ],
  speakingTip: '在 "clear enough" 处稍作停顿，重读 "specific"。',
}

const samplePron = {
  transcript: 'The error message from this API is not clear enough.',
  referenceText: 'The error message from this API is not clear enough.',
  language: 'en-US',
  isScripted: true,
  prosodySupported: true,
  pronScore: 76,
  accuracyScore: 79,
  fluencyScore: 74,
  completenessScore: 100,
  prosodyScore: 71,
  durationMs: 3200,
  assessedAt: 1,
  provider: window.__PRON_PROVIDER__ || 'openpronounce-distilled',
  reliable: window.__UNRELIABLE__ ? false : true,
  unreliableReasons: window.__UNRELIABLE__ ? ['noisy_audio', 'low_sentence_probability'] : undefined,
  words: [
    { word: 'The', accuracyScore: 95, errorType: 'None', offsetMs: 0, durationMs: 100, syllables: [], phonemes: [] },
    { word: 'error', accuracyScore: 71, errorType: 'Mispronunciation', offsetMs: 120, durationMs: 340,
      expectedIpa: 'ɛrɚ', heardIpa: 'ɛlɚ',
      syllables: [],
      phonemes: [{ phoneme: 'r', accuracyScore: 48, offsetMs: 200, durationMs: 80, nbestPhonemes: [{ phoneme: 'l', score: 74 }] }],
    },
    { word: 'message', accuracyScore: 90, errorType: 'None', offsetMs: 480, durationMs: 380, syllables: [], phonemes: [] },
    { word: 'clear', accuracyScore: 58, errorType: 'Mispronunciation', offsetMs: 890, durationMs: 280, expectedIpa: 'klɪr', heardIpa: 'kɪr', syllables: [], phonemes: [] },
    { word: 'enough', accuracyScore: 88, errorType: 'None', offsetMs: 1200, durationMs: 320, syllables: [], phonemes: [] },
  ],
}

const dict = window.__LANG__ === 'en' ? en : zh
const t = (key, params) => formatMessage(dict[key] ?? key, params)

function App() {
  const mode = window.__VIEW__ || 'practice'
  const [inputMode, setInputMode] = useState(window.__INPUT__ || 'text')
  const [model, setModel] = useState({ provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' })
  const [polishOpen, setPolishOpen] = useState(window.__EXPAND__ === true)
  const [pronOpen, setPronOpen] = useState(window.__EXPAND__ === true)

  if (mode === 'settings') {
    return React.createElement('div', { style: { padding: 20, maxWidth: 780, margin: '0 auto' } },
      React.createElement(SettingsSection, { t, lang: window.__LANG__ === 'en' ? 'en' : 'zh' }))
  }

  return React.createElement('div', { className: 'll-root', style: { maxWidth: 440, margin: '0 auto', minHeight: '100vh' } },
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
        ? React.createElement(TextComposer, {
            value: sampleTranslate.originalText,
            onChange: () => {},
            onSubmit: () => {},
            busy: false,
            sourceLanguage: 'auto',
            targetLanguage: 'en-US',
            targetLevel: 'B1',
            onQuickTargetChange: () => {},
            t,
          })
        : React.createElement(VoiceControl, { recording: Boolean(window.__RECORDING__), busy: false, elapsedSec: 12, maxDurationSec: 60, amplitude: 0.65, onToggle: () => {}, onCancel: () => {}, t })),
    React.createElement('div', { className: 'll-notice', 'data-tone': 'good' },
      React.createElement('span', null, t('status.insertedAppend')),
      React.createElement('button', { type: 'button', className: 'll-btn ll-btn-sm' }, t('action.undo'))),
    React.createElement(PolishReportCard, { result: sampleTranslate, open: polishOpen, onToggle: () => setPolishOpen(o => !o), onCopy: () => {}, onInsert: () => {}, t }),
    React.createElement(PronunciationReport, { result: samplePron, open: pronOpen, onToggle: () => setPronOpen(o => !o), t }),
    React.createElement(ShadowingCard, {
      polishedText: sampleTranslate.polishedText,
      originalText: sampleTranslate.originalText,
      config: DEFAULT_CONFIG,
      assessReady: true,
      remoteTtsReady: true,
      attempts: [{ id: 'a1', result: { ...samplePron, pronScore: 86, accuracyScore: 88, fluencyScore: 84, prosodyScore: 82, reliable: true }, deltaPronScore: 10 }],
      onAssessAudio: async () => {},
      busy: false,
      t,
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
  window.__INPUT__ = ${JSON.stringify(opts.input || 'text')};
  window.__LANG__ = ${JSON.stringify(opts.lang || 'zh')};
  window.__PROVIDER__ = ${JSON.stringify(opts.provider || 'azure')};
  window.__PRON_PROVIDER__ = ${JSON.stringify(opts.pronProvider || 'openpronounce-distilled')};
  window.__UNRELIABLE__ = ${JSON.stringify(Boolean(opts.unreliable))};
</script>
<script>${bundle.outputFiles[0].text}</script>
</body>
</html>`

const browser = await chromium.launch()
const errors = []
const cases = [
  { file: 'practice-translate-light.png', theme: 'light', viewport: { width: 460, height: 1120 }, view: 'practice', expand: true, input: 'text', unreliable: true },
  { file: 'practice-translate-dark-popover.png', theme: 'dark', viewport: { width: 460, height: 920 }, view: 'practice', expand: false, input: 'text', openQuickTarget: true },
  { file: 'settings-speech-openpronounce-light.png', theme: 'light', viewport: { width: 820, height: 980 }, view: 'settings', tab: 'speech', provider: 'openpronounce-distilled' },
  { file: 'settings-speech-pronunciada-dark.png', theme: 'dark', viewport: { width: 820, height: 960 }, view: 'settings', tab: 'speech', provider: 'pronunciada' },
  { file: 'settings-prompt-vars-light.png', theme: 'light', viewport: { width: 820, height: 980 }, view: 'settings', tab: 'prompt', openPreview: true },
  { file: 'settings-general-mobile-light.png', theme: 'light', viewport: { width: 390, height: 820 }, view: 'settings', tab: 'general' },
]

for (const c of cases) {
  const page = await browser.newPage({ viewport: c.viewport })
  page.on('pageerror', (err) => errors.push(`${c.file}: ${err.message}`))
  await page.setContent(makeHtml(c.theme, c), { waitUntil: 'load' })
  if (c.expand) {
    const chip = page.locator('.ll-word-chip', { hasText: 'error' }).first()
    if (await chip.count()) await chip.click()
  }
  if (c.openQuickTarget) {
    const pill = page.locator('.ll-target-pill').first()
    if (await pill.count()) await pill.click()
  }
  if (c.view === 'settings' && c.tab === 'prompt') {
    await page.locator('.ll-tab-btn').nth(1).click()
    if (c.openPreview) {
      await page.locator('button', { hasText: '查看渲染后的 Prompt 预览' }).click()
    }
  } else if (c.view === 'settings' && c.tab === 'general') {
    await page.locator('.ll-tab-btn').nth(2).click()
  }
  await page.waitForTimeout(300)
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
