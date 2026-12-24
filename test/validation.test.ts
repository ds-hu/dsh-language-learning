import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONFIG, renderSystemPrompt } from '../src/shared/defaults.ts'
import {
  decodeBase64Utf8,
  encodeBase64Utf8,
  escapeXml,
  isValidAzureEndpoint,
  isValidAzureRegion,
  isValidServiceUrl,
  normalizeConfigPatch,
  scoreBand,
  validatePolishReportArgs,
  validatePolishTextArgs,
} from '../src/shared/validation.ts'

test('scoreBand classifies pronunciation scores consistently', () => {
  assert.equal(scoreBand(92), 'good')
  assert.equal(scoreBand(80), 'good')
  assert.equal(scoreBand(79.9), 'fair')
  assert.equal(scoreBand(60), 'fair')
  assert.equal(scoreBand(59.9), 'poor')
})

test('Azure region, endpoint, and local service URL validation work properly', () => {
  assert.equal(isValidAzureRegion('eastus'), true)
  assert.equal(isValidAzureRegion('southeastasia'), true)
  assert.equal(isValidAzureRegion('EAST US!'), false)
  assert.equal(isValidAzureEndpoint(''), true)
  assert.equal(isValidAzureEndpoint('https://my-speech.cognitiveservices.azure.com'), true)
  assert.equal(isValidAzureEndpoint('http://insecure.example.com'), false)
  assert.equal(isValidServiceUrl('http://127.0.0.1:8000'), true)
  assert.equal(isValidServiceUrl('https://speech.internal.example/v1'), true)
  assert.equal(isValidServiceUrl('http://user:pass@127.0.0.1:8000'), false)
  assert.equal(isValidServiceUrl('file:///etc/passwd'), false)
})

test('normalizeConfigPatch clamps bounds, defaults to B1, and validates new provider fields', () => {
  assert.equal(DEFAULT_CONFIG.targetLevel, 'B1')
  assert.equal(DEFAULT_CONFIG.speechProvider, 'azure')

  const ok = normalizeConfigPatch({
    maxToolSteps: 99,
    maxRecordingSeconds: 5,
    composerInsertMode: 'append',
    speechProvider: 'pronunciada',
    pronunciadaStrictness: 1.8,
    sourceLanguage: 'zh-CN',
    targetLanguage: 'en-US',
    targetLevel: 'B2',
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.value.maxToolSteps, 8)
    assert.equal(ok.value.maxRecordingSeconds, 15)
    assert.equal(ok.value.composerInsertMode, 'append')
    assert.equal(ok.value.speechProvider, 'pronunciada')
    assert.equal(ok.value.pronunciadaStrictness, 1)
    assert.equal(ok.value.sourceLanguage, 'zh-CN')
    assert.equal(ok.value.targetLevel, 'B2')
  }
  assert.equal(normalizeConfigPatch({ composerInsertMode: 'explode' }).ok, false)
  assert.equal(normalizeConfigPatch({ speechProvider: 'unknown-engine' }).ok, false)
  assert.equal(normalizeConfigPatch({ targetLevel: 'D1' }).ok, false)
  assert.equal(normalizeConfigPatch({ openPronounceUrl: 'javascript:alert(1)' }).ok, false)
})

test('renderSystemPrompt replaces all 5 variables and appends feature toggles', () => {
  const rendered = renderSystemPrompt(DEFAULT_CONFIG.systemPrompt, {
    sourceLanguage: 'zh-CN',
    targetLanguage: 'English (US)',
    targetLevel: 'B1',
    tone: 'concise',
    explanationLanguage: 'zh-CN',
    includeCefr: false,
    includeVocab: false,
  })
  assert.ok(rendered.includes('Chinese (Simplified)'))
  assert.ok(rendered.includes('English (US)'))
  assert.ok(rendered.includes('CEFR B1'))
  assert.ok(rendered.includes('CET-4'))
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

test('tool argument validators accept taskType, detectedSourceLanguage, and reject malformed payloads', () => {
  const textOk = validatePolishTextArgs({
    polishedText: 'Could you please review this PR?',
    summary: '更自然礼貌。',
    taskType: 'translate',
    detectedSourceLanguage: 'zh-CN',
    cefrBefore: 'B1',
    cefrAfter: 'B1',
  })
  assert.equal(textOk.ok, true)
  if (textOk.ok) {
    assert.equal(textOk.value.taskType, 'translate')
    assert.equal(textOk.value.detectedSourceLanguage, 'zh-CN')
  }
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
