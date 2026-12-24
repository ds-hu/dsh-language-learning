import { API_PREFIX, MAX_AUDIO_BYTES, MAX_TTS_CHARS } from '../shared/defaults.ts'
import type { PolishRequestBody, PolishStreamEvent } from '../shared/types.ts'
import { decodeBase64Utf8, isValidAzureEndpoint, isValidAzureRegion } from '../shared/validation.ts'
import { AzureSpeechError, type AzureSpeechRunner } from './azure-speech.ts'
import type { HostConfigStore } from './config-store.ts'
import { runPolishLoop, type LlmServiceLike } from './polish-loop.ts'

export interface ConnectionFetchRouteLike {
  readonly path: string
  readonly methods: readonly ('GET' | 'HEAD' | 'POST')[]
  readonly requestBody: 'buffered' | 'streaming'
  readonly fetch: (request: Request) => Promise<Response>
}

export interface RouteDeps {
  configStore: HostConfigStore
  azure: AzureSpeechRunner
  llm: LlmServiceLike
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

async function readBoundedBytes(request: Request, limit: number): Promise<Uint8Array> {
  if (!request.body) {
    return new Uint8Array(await request.arrayBuffer())
  }
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      total += value.byteLength
      if (total > limit) {
        await reader.cancel().catch(() => undefined)
        throw new AzureSpeechError('payload_too_large', `Audio exceeds ${Math.round(limit / (1024 * 1024))} MiB limit.`, 413)
      }
      chunks.push(value)
    }
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

async function requireAzureConfig(configStore: HostConfigStore): Promise<
  | { ok: true; key: string; region: string; endpoint: string }
  | { ok: false; response: Response }
> {
  const key = await configStore.readAzureKey()
  if (!key) {
    return {
      ok: false,
      response: jsonResponse(400, {
        code: 'azure_key_missing',
        message: 'Azure Speech subscription key is not configured. Open Settings → Language learning to add it.',
      }),
    }
  }
  const cfg = configStore.currentConfig()
  return {
    ok: true,
    key,
    region: cfg.azureRegion,
    endpoint: cfg.azureEndpoint,
  }
}

export function createRoutes(deps: RouteDeps): ConnectionFetchRouteLike[] {
  const { configStore, azure, llm } = deps

  return [
    {
      path: `${API_PREFIX}/config`,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (request.method === 'GET') {
          return jsonResponse(200, {
            config: configStore.currentConfig(),
            credentialStatus: await configStore.getCredentialStatus(),
            configWritable: configStore.isConfigWritable(),
          })
        }
        let body: unknown
        try {
          body = await request.json()
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        if (typeof body !== 'object' || body === null || Array.isArray(body)) {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be a JSON object.' })
        }
        const result = await configStore.updateConfig(body as Record<string, unknown>)
        if (!result.ok) {
          return jsonResponse(result.code === 'config_readonly' ? 403 : 400, {
            code: result.code,
            message: result.message,
          })
        }
        return jsonResponse(200, {
          config: result.config,
          credentialStatus: await configStore.getCredentialStatus(),
          configWritable: configStore.isConfigWritable(),
        })
      },
    },
    {
      path: `${API_PREFIX}/credential`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let body: { action?: string; key?: string }
        try {
          body = await request.json() as { action?: string; key?: string }
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        if (body.action === 'clear') {
          const cleared = await configStore.clearAzureKey()
          if (!cleared.ok) return jsonResponse(400, { code: cleared.code, message: cleared.message })
          return jsonResponse(200, { credentialStatus: cleared.status })
        }
        if (typeof body.key !== 'string') {
          return jsonResponse(400, { code: 'invalid_key', message: 'Missing Azure Speech key.' })
        }
        const saved = await configStore.saveAzureKey(body.key)
        if (!saved.ok) return jsonResponse(400, { code: saved.code, message: saved.message })
        return jsonResponse(200, { credentialStatus: saved.status })
      },
    },
    {
      path: `${API_PREFIX}/azure-test`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let body: { key?: string; region?: string; endpoint?: string } = {}
        try {
          const text = await request.text()
          if (text.trim().length > 0) body = JSON.parse(text) as typeof body
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        const cfg = configStore.currentConfig()
        const region = typeof body.region === 'string' && body.region.trim() ? body.region.trim() : cfg.azureRegion
        const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : cfg.azureEndpoint
        if (!isValidAzureRegion(region)) {
          return jsonResponse(400, { code: 'invalid_region', message: 'Invalid Azure region.' })
        }
        if (!isValidAzureEndpoint(endpoint)) {
          return jsonResponse(400, { code: 'invalid_endpoint', message: 'Invalid custom Azure endpoint URL.' })
        }
        const key = typeof body.key === 'string' && body.key.trim().length > 0
          ? body.key.trim()
          : await configStore.readAzureKey()
        if (!key) {
          return jsonResponse(400, { code: 'azure_key_missing', message: 'Please enter or save an Azure Speech key first.' })
        }
        try {
          const result = await azure.testConnection({
            subscriptionKey: key,
            region,
            endpoint,
            signal: request.signal,
          })
          return jsonResponse(200, result)
        } catch (error) {
          const err = error instanceof AzureSpeechError
            ? error
            : new AzureSpeechError('azure_error', error instanceof Error ? error.message : String(error))
          return jsonResponse(err.status && err.status >= 400 && err.status < 600 ? err.status : 502, {
            code: err.code,
            message: err.message,
          })
        }
      },
    },
    {
      path: `${API_PREFIX}/transcribe`,
      methods: ['POST'],
      requestBody: 'streaming',
      fetch: async (request) => {
        const creds = await requireAzureConfig(configStore)
        if (!creds.ok) return creds.response
        const cfg = configStore.currentConfig()
        const lang = request.headers.get('x-language')?.trim() || cfg.azureLanguage
        try {
          const wavBytes = await readBoundedBytes(request, MAX_AUDIO_BYTES)
          const res = await azure.transcribe({
            wavBytes,
            language: lang,
            subscriptionKey: creds.key,
            region: creds.region,
            endpoint: creds.endpoint,
            signal: request.signal,
          })
          return jsonResponse(200, res)
        } catch (error) {
          const err = error instanceof AzureSpeechError
            ? error
            : new AzureSpeechError('azure_error', error instanceof Error ? error.message : String(error))
          return jsonResponse(err.status ?? (err.code === 'invalid_wav' ? 400 : 502), {
            code: err.code,
            message: err.message,
          })
        }
      },
    },
    {
      path: `${API_PREFIX}/speech-assess`,
      methods: ['POST'],
      requestBody: 'streaming',
      fetch: async (request) => {
        const creds = await requireAzureConfig(configStore)
        if (!creds.ok) return creds.response
        const cfg = configStore.currentConfig()
        const lang = request.headers.get('x-language')?.trim() || cfg.azureLanguage
        const encodedRef = request.headers.get('x-reference-text-b64') ?? ''
        const referenceText = encodedRef ? decodeBase64Utf8(encodedRef).trim() : ''
        try {
          const wavBytes = await readBoundedBytes(request, MAX_AUDIO_BYTES)
          const assessment = await azure.assess({
            wavBytes,
            referenceText,
            language: lang,
            enableProsody: cfg.enableProsody,
            phonemeAlphabet: cfg.phonemeAlphabet,
            subscriptionKey: creds.key,
            region: creds.region,
            endpoint: creds.endpoint,
            signal: request.signal,
          })
          return jsonResponse(200, assessment)
        } catch (error) {
          const err = error instanceof AzureSpeechError
            ? error
            : new AzureSpeechError('azure_error', error instanceof Error ? error.message : String(error))
          return jsonResponse(err.status ?? (err.code === 'invalid_wav' || err.code === 'no_match' ? 422 : 502), {
            code: err.code,
            message: err.message,
          })
        }
      },
    },
    {
      path: `${API_PREFIX}/polish`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let body: PolishRequestBody
        try {
          body = await request.json() as PolishRequestBody
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        if (typeof body.text !== 'string' || body.text.trim().length === 0) {
          return jsonResponse(400, { code: 'empty_text', message: 'Input text cannot be empty.' })
        }
        if (typeof body.provider !== 'string' || !body.provider.trim() || typeof body.model !== 'string' || !body.model.trim()) {
          return jsonResponse(400, { code: 'model_required', message: 'Please select a configured DSH model first.' })
        }
        const cfg = configStore.currentConfig()
        const encoder = new TextEncoder()

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const emit = (event: PolishStreamEvent): void => {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
            }
            try {
              const result = await runPolishLoop({
                llm,
                config: cfg,
                text: body.text.trim(),
                provider: body.provider.trim(),
                model: body.model.trim(),
                ...(body.reasoningEffort ? { reasoningEffort: body.reasoningEffort } : {}),
                ...(body.tone ? { tone: body.tone } : {}),
                ...(body.explanationLanguage ? { explanationLanguage: body.explanationLanguage } : {}),
                signal: request.signal,
                onTextReady: (data, fallbackFromPlainText) => {
                  emit({
                    type: 'text_ready',
                    data,
                    ...(fallbackFromPlainText ? { fallbackFromPlainText: true } : {}),
                  })
                },
                onReportReady: (data) => {
                  emit({ type: 'report_ready', data })
                },
              })
              emit({ type: 'done', result })
            } catch (error) {
              const err = error as Error & { code?: string }
              emit({
                type: 'error',
                code: err.code ?? 'POLISH_FAILED',
                message: err.message || 'Polishing request failed.',
              })
            } finally {
              controller.close()
            }
          },
        })

        return new Response(stream, {
          status: 200,
          headers: {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        })
      },
    },
    {
      path: `${API_PREFIX}/tts`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        const cfg = configStore.currentConfig()
        if (!cfg.ttsEnabled) {
          return jsonResponse(400, { code: 'tts_disabled', message: 'Azure TTS is disabled in settings.' })
        }
        const creds = await requireAzureConfig(configStore)
        if (!creds.ok) return creds.response
        let body: { text?: string; voice?: string; rate?: number; language?: string }
        try {
          body = await request.json() as typeof body
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        const text = typeof body.text === 'string' ? body.text.trim() : ''
        if (!text) return jsonResponse(400, { code: 'empty_text', message: 'Text to synthesize cannot be empty.' })
        if (text.length > MAX_TTS_CHARS) {
          return jsonResponse(400, { code: 'text_too_long', message: `TTS text cannot exceed ${MAX_TTS_CHARS} characters.` })
        }
        try {
          const audio = await azure.synthesize({
            text,
            voice: typeof body.voice === 'string' && body.voice.trim() ? body.voice.trim() : cfg.ttsVoice,
            language: typeof body.language === 'string' && body.language.trim() ? body.language.trim() : cfg.azureLanguage,
            rate: typeof body.rate === 'number' ? body.rate : 1.0,
            subscriptionKey: creds.key,
            region: creds.region,
            endpoint: creds.endpoint,
            signal: request.signal,
          })
          return new Response(audio as unknown as BodyInit, {
            status: 200,
            headers: {
              'Content-Type': 'audio/mpeg',
              'Cache-Control': 'no-store',
            },
          })
        } catch (error) {
          const err = error instanceof AzureSpeechError
            ? error
            : new AzureSpeechError('azure_tts_error', error instanceof Error ? error.message : String(error))
          return jsonResponse(err.status ?? 502, { code: err.code, message: err.message })
        }
      },
    },
  ]
}
