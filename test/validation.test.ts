import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONFIG, renderSystemPrompt } from '../src/shared/defaults.ts'
import {
  decodeBase64Utf8,
  encodeBase64Utf8,
  escapeXml,
  isValidAzureEndpoint,
  isValidAzureRegion,
  normalizeConfigPatch,
  scoreBand,
  validatePolishReportArgs,
  validatePolishTextArgs,
} from '../src/shared/validation.ts'

test('scoreBand classifies Azure scores consistently', () => {
  assert.equal(scoreBand(92), 'good')
  assert.equal(scoreBand(80), 'good')
  assert.equal(scoreBand(79.9), 'fair')
  assert.equal(scoreBand(60), 'fair')
  assert.equal(scoreBand(59.9), 'poor')
})

test('Azure region & endpoint validation rejects malformed input', () => {
  assert.equal(isValidAzureRegion('eastus'), true)
  assert.equal(isValidAzureRegion('southeastasia'), true)
  assert.equal(isValidAzureRegion('EAST US!'), false)
  assert.equal(isValidAzureEndpoint(''), true)
  assert.equal(isValidAzureEndpoint('https://my-speech.cognitiveservices.azure.com'), true)
  assert.equal(isValidAzureEndpoint('http://insecure.example.com'), false)
})

test('normalizeConfigPatch clamps bounds and rejects invalid values', () => {
  const ok = normalizeConfigPatch({ maxToolSteps: 99, maxRecordingSeconds: 5, composerInsertMode: 'append' })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.value.maxToolSteps, 8)
    assert.equal(ok.value.maxRecordingSeconds, 15)
    assert.equal(ok.value.composerInsertMode, 'append')
  }
  const bad = normalizeConfigPatch({ composerInsertMode: 'explode' })
  assert.equal(bad.ok, false)
})

test('renderSystemPrompt replaces placeholders and appends feature toggles', () => {
  const rendered = renderSystemPrompt(DEFAULT_CONFIG.systemPrompt, {
    targetLanguage: 'English (US)',
    tone: 'concise',
    explanationLanguage: 'zh-CN',
    includeCefr: false,
    includeVocab: false,
  })
  assert.ok(rendered.includes('English (US)'))
  assert.ok(rendered.includes('concise'))
  assert.ok(rendered.includes('Simplified Chinese'))
  assert.ok(rendered.includes('Omit `cefrBefore`'))
  assert.ok(rendered.includes('Leave `vocabularyUpgrades` empty'))
})

test('UTF-8 base64 round-trip and XML escaping work for multilingual text', () => {
  const sample = '你好，世界！Let’s ship <v1> & "tests".'
  assert.equal(decodeBase64Utf8(encodeBase64Utf8(sample)), sample)
  assert.equal(escapeXml('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;')
})

test('tool argument validators accept valid payloads and reject malformed ones', () => {
  const textOk = validatePolishTextArgs({
    polishedText: 'Could you please review this PR?',
    summary: '更自然礼貌。',
    cefrBefore: 'B1',
    cefrAfter: 'B2',
  })
  assert.equal(textOk.ok, true)
  assert.equal(validatePolishTextArgs({ polishedText: '' }).ok, false)

  const reportOk = validatePolishReportArgs({
    annotations: [
      { original: 'pls', revised: 'please', category: 'spelling', severity: 'minor', explanation: '正式拼写' },
    ],
    vocabularyUpgrades: [
      { basic: 'check', better: 'review', note: '代码评审更地道' },
    ],
    speakingTip: 'Stress "review".',
  })
  assert.equal(reportOk.ok, true)
  if (reportOk.ok) {
    assert.equal(reportOk.value.annotations.length, 1)
    assert.equal(reportOk.value.vocabularyUpgrades.length, 1)
  }
})
