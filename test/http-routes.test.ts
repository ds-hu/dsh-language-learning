import assert from 'node:assert/strict'
import test from 'node:test'
import { API_PREFIX, DEFAULT_CONFIG } from '../src/shared/defaults.ts'
import { encodeBase64Utf8 } from '../src/shared/validation.ts'
import { encodePcm16Wav } from '../src/client/audio.ts'
import { HostConfigStore, type CredentialApiKeyRecord } from '../src/host/config-store.ts'
import { createRoutes } from '../src/host/http-routes.ts'

function setup() {
  let cfg = { ...DEFAULT_CONFIG }
  let cred: CredentialApiKeyRecord | undefined
  let lastRef = ''

  const configStore = new HostConfigStore({
    getConfig: () => cfg,
    setLocalFallback: (n) => { cfg = n },
    getEntry: () => ({ id: 'language-learning' }),
    getConfigEditor: () => ({
      async edit(_e, updater) { cfg = updater(cfg as unknown as Record<string, unknown>) as unknown as typeof DEFAULT_CONFIG },
    }),
    getCredentials: () => ({
      async readRecord() { return cred },
      async describeRecord() {
        return cred ? { configured: true, kind: 'api-key', masked: 'k•••z', writable: true } : { configured: false, writable: true }
      },
      async modifyRecord(_k, mutate) { cred = await mutate(cred); return cred },
      async deleteRecord() { cred = undefined },
    }),
  })

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input)
    if (url.includes(':8765/healthz')) {
      return new Response(JSON.stringify({ status: 'ok', version: '1.4.1' }))
    }
    if (url.includes(':8765/v1/score')) {
      return new Response(JSON.stringify({
        lang: 'en',
        text: 'Hello café',
        prob: 0.91,
        fluency: 0.89,
        words: [{ text: 'Hello', score: 0.92 }, { text: 'café', score: 0.88 }],
      }))
    }
    if (url.includes(':8001/health')) {
      return new Response(JSON.stringify({ status: 'ok', version: '1.1.0', model: 'wav2vec2-base-phones-en' }))
    }
    return new Response('Not found', { status: 404 })
  }

  const routes = createRoutes({
    configStore,
    fetchImpl: mockFetch,
    azure: {
      async assess(params) {
        lastRef = params.referenceText
        return {
          transcript: 'Hello world',
          referenceText: params.referenceText,
          language: params.language,
          isScripted: params.referenceText.length > 0,
          prosodySupported: true,
          pronScore: 90,
          accuracyScore: 91,
          fluencyScore: 89,
          prosodyScore: 88,
          words: [],
          durationMs: 1000,
          assessedAt: Date.now(),
        }
      },
      async transcribe() { return { transcript: 'Hello world', durationMs: 1000 } },
      async synthesize() { return new Uint8Array([0x49, 0x44, 0x33]) },
      async testConnection() { return { ok: true, latencyMs: 42 } },
    },
    llm: {
      async prepareCall(c) {
        return {
          config: c,
          stream() {
            return {
              async *[Symbol.asyncIterator]() {
                yield {
                  type: 'block-end',
                  index: 0,
                  block: {
                    type: 'tool-call',
                    id: 't1',
                    name: 'submit_polished_text',
                    arguments: JSON.stringify({
                      polishedText: 'Hello, world!',
                      summary: 'Added punctuation.',
                      taskType: 'polish',
                    }),
                  },
                }
                yield { type: 'finish', reason: { kind: 'stop' } }
              },
            }
          },
        }
      },
    },
  })

  const find = (path: string) => routes.find(r => r.path === `${API_PREFIX}${path}`)!
  return { find, getLastRef: () => lastRef }
}

test('routes handle config, providerStatus, credential isolation, multi-provider routing, and NDJSON polish stream', async () => {
  const { find, getLastRef } = setup()
  const wav = encodePcm16Wav(new Float32Array(1600), 16000)

  // Missing key rejected on Azure speech-assess
  const missingKeyRes = await find('/speech-assess').fetch(
    new Request('http://localhost/api/language-learning/speech-assess', { method: 'POST', body: wav }),
  )
  assert.equal(missingKeyRes.status, 400)

  // Save key & verify GET /config never exposes it and includes providerStatus
  await find('/credential').fetch(new Request('http://localhost/api/language-learning/credential', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'save', key: 'secret-value-987654' }),
  }))
  const getCfg = await find('/config').fetch(new Request('http://localhost/api/language-learning/config'))
  const cfgText = await getCfg.text()
  assert.equal(getCfg.status, 200)
  assert.ok(!cfgText.includes('secret-value-987654'))
  const cfgJson = JSON.parse(cfgText)
  assert.equal(cfgJson.providerStatus.activeProvider, 'azure')
  assert.equal(cfgJson.providerStatus.assessReady, true)

  // UTF-8 reference text decodes cleanly on Azure
  const assessRes = await find('/speech-assess').fetch(
    new Request('http://localhost/api/language-learning/speech-assess', {
      method: 'POST',
      headers: { 'x-reference-text-b64': encodeBase64Utf8('Hello, café!') },
      body: wav,
    }),
  )
  assert.equal(assessRes.status, 200)
  assert.equal(getLastRef(), 'Hello, café!')

  // Test provider-test route against OpenPronounce distilled
  const testOp = await find('/provider-test').fetch(
    new Request('http://localhost/api/language-learning/provider-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'openpronounce-distilled', url: 'http://127.0.0.1:8001', transport: 'http' }),
    }),
  )
  assert.equal(testOp.status, 200)

  // Switch provider to pronunciada & verify STT fallback guard + native /v1/score routing
  const switchRes = await find('/config').fetch(
    new Request('http://localhost/api/language-learning/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speechProvider: 'pronunciada', sttFallback: 'none' }),
    }),
  )
  const switchJson = await switchRes.json()
  assert.equal(switchJson.providerStatus.supportsFreeSpeech, false)
  assert.equal(switchJson.providerStatus.sttReady, false)

  const sttBlocked = await find('/transcribe').fetch(
    new Request('http://localhost/api/language-learning/transcribe', { method: 'POST', body: wav }),
  )
  assert.equal(sttBlocked.status, 400)

  const pnAssess = await find('/speech-assess').fetch(
    new Request('http://localhost/api/language-learning/speech-assess', {
      method: 'POST',
      headers: { 'x-reference-text-b64': encodeBase64Utf8('Hello café') },
      body: wav,
    }),
  )
  assert.equal(pnAssess.status, 200)
  const pnJson = await pnAssess.json()
  assert.equal(pnJson.provider, 'pronunciada')
  assert.equal(pnJson.pronScore, 91)

  // Polish NDJSON stream emits text_ready and done
  const polishRes = await find('/polish').fetch(
    new Request('http://localhost/api/language-learning/polish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hello world', provider: 'mock', model: 'm1' }),
    }),
  )
  assert.equal(polishRes.status, 200)
  const lines = (await polishRes.text()).trim().split('\n').map(l => JSON.parse(l))
  assert.equal(lines[0].type, 'text_ready')
  assert.equal(lines[0].data.polishedText, 'Hello, world!')
  assert.equal(lines[lines.length - 1].type, 'done')
})
