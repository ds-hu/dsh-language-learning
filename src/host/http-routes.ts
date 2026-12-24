import { API_PREFIX, MANAGED_SERVICE_IDS, MAX_AUDIO_BYTES, MAX_TTS_CHARS } from '../shared/defaults.ts'
import type {
  ManagedServiceId,
  PolishRequestBody,
  PolishStreamEvent,
  ProviderTransport,
  ServiceInstallEvent,
  SpeechProviderId,
} from '../shared/types.ts'
import {
  decodeBase64Utf8,
  isValidAzureEndpoint,
  isValidAzureRegion,
  isValidCliCommand,
  isValidServiceUrl,
} from '../shared/validation.ts'
import { AzureSpeechError, type AzureSpeechRunner } from './azure-speech.ts'
import type { HostConfigStore } from './config-store.ts'
import { runPolishLoop, type LlmServiceLike } from './polish-loop.ts'
import {
  computeProviderStatus,
  createAdapterById,
  resolveSttProviderId,
  resolveTtsProviderId,
} from './providers/registry.ts'
import { SpeechProviderError } from './providers/types.ts'
import type { LocalServiceManager } from './service-manager.ts'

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
  serviceManager?: LocalServiceManager
  fetchImpl?: typeof fetch
}

const VALID_PROVIDERS = new Set<SpeechProviderId>([
  'azure',
  'openpronounce',
  'openpronounce-distilled',
  'pronunciada',
])
const VALID_SERVICES = new Set<ManagedServiceId>(MANAGED_SERVICE_IDS)

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function errorStatus(err: { status?: number; code?: string }, fallback = 502): number {
  if (err.status && err.status >= 400 && err.status < 600) return err.status
  if (err.code === 'invalid_wav' || err.code === 'no_match') return 422
  if (err.code === 'reference_required' || err.code === 'azure_key_missing' || err.code === 'stt_fallback_missing') return 400
  return fallback
}

function normalizeError(error: unknown, defaultCode = 'speech_error'): { code: string; message: string; status: number } {
  if (error instanceof SpeechProviderError || error instanceof AzureSpeechError) {
    return {
      code: error.code,
      message: error.message,
      status: errorStatus(error),
    }
  }
  const cause = error instanceof Error
    ? (error as Error & { cause?: { message?: string; code?: string } }).cause
    : undefined
  const detail = cause?.message || cause?.code
  const base = error instanceof Error ? error.message : String(error)
  return {
    code: defaultCode,
    message: detail ? `${base} (${detail})` : base,
    status: 502,
  }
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

export function createRoutes(deps: RouteDeps): ConnectionFetchRouteLike[] {
  const { configStore, azure, llm, serviceManager, fetchImpl } = deps

  const buildConfigResponse = async () => {
    const cfg = configStore.currentConfig()
    const credentialStatus = await configStore.getCredentialStatus()
    return {
      config: cfg,
      credentialStatus,
      providerStatus: computeProviderStatus(cfg, credentialStatus.configured),
      configWritable: configStore.isConfigWritable(),
    }
  }

  const registryDeps = {
    azure,
    readAzureKey: () => configStore.readAzureKey(),
    fetchImpl,
  }

  return [
    {
      path: `${API_PREFIX}/config`,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (request.method === 'GET') {
          return jsonResponse(200, await buildConfigResponse())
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
        return jsonResponse(200, await buildConfigResponse())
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
          const cfg = configStore.currentConfig()
          return jsonResponse(200, {
            credentialStatus: cleared.status,
            providerStatus: computeProviderStatus(cfg, cleared.status.configured),
          })
        }
        if (typeof body.key !== 'string') {
          return jsonResponse(400, { code: 'invalid_key', message: 'Missing Azure Speech key.' })
        }
        const saved = await configStore.saveAzureKey(body.key)
        if (!saved.ok) return jsonResponse(400, { code: saved.code, message: saved.message })
        const cfg = configStore.currentConfig()
        return jsonResponse(200, {
          credentialStatus: saved.status,
          providerStatus: computeProviderStatus(cfg, saved.status.configured),
        })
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
          const norm = normalizeError(error, 'azure_error')
          return jsonResponse(norm.status, { code: norm.code, message: norm.message })
        }
      },
    },
    {
      path: `${API_PREFIX}/provider-test`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let body: {
          provider?: SpeechProviderId
          url?: string
          transport?: ProviderTransport
          cliPath?: string
          distilledModel?: string
          strictness?: number
          key?: string
          region?: string
          endpoint?: string
        } = {}
        try {
          const text = await request.text()
          if (text.trim().length > 0) body = JSON.parse(text) as typeof body
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        const cfg = { ...configStore.currentConfig() }
        const provider = body.provider && VALID_PROVIDERS.has(body.provider) ? body.provider : cfg.speechProvider

        if (provider === 'azure') {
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
            const norm = normalizeError(error, 'azure_error')
            return jsonResponse(norm.status, { code: norm.code, message: norm.message })
          }
        }

        if (typeof body.url === 'string' && body.url.trim()) {
          if (!isValidServiceUrl(body.url)) {
            return jsonResponse(400, { code: 'invalid_url', message: 'Invalid service URL (must be http:// or https://).' })
          }
          if (provider === 'openpronounce') cfg.openPronounceUrl = body.url.trim()
          if (provider === 'openpronounce-distilled') cfg.openPronounceDistilledUrl = body.url.trim()
          if (provider === 'pronunciada') cfg.pronunciadaUrl = body.url.trim()
        }
        if (body.transport === 'http' || body.transport === 'cli') {
          if (provider === 'openpronounce') cfg.openPronounceTransport = body.transport
          if (provider === 'openpronounce-distilled') cfg.openPronounceDistilledTransport = body.transport
          if (provider === 'pronunciada') cfg.pronunciadaTransport = body.transport
        }
        if (typeof body.cliPath === 'string' && body.cliPath.trim()) {
          if (!isValidCliCommand(body.cliPath)) {
            return jsonResponse(400, { code: 'invalid_cli', message: 'Invalid CLI executable path.' })
          }
          if (provider === 'pronunciada') cfg.pronunciadaCliPath = body.cliPath.trim()
          else cfg.openPronounceCliPath = body.cliPath.trim()
        }
        if (typeof body.distilledModel === 'string' && body.distilledModel.trim()) {
          cfg.openPronounceDistilledModel = body.distilledModel.trim()
        }
        if (typeof body.strictness === 'number' && Number.isFinite(body.strictness)) {
          cfg.pronunciadaStrictness = body.strictness
        }

        try {
          const adapter = createAdapterById(provider, cfg, registryDeps)
          const result = await adapter.testConnection(request.signal)
          return jsonResponse(200, result)
        } catch (error) {
          const norm = normalizeError(error)
          return jsonResponse(norm.status, { code: norm.code, message: norm.message })
        }
      },
    },
    {
      path: `${API_PREFIX}/transcribe`,
      methods: ['POST'],
      requestBody: 'streaming',
      fetch: async (request) => {
        const cfg = configStore.currentConfig()
        const azureConfigured = Boolean(await configStore.readAzureKey())
        const sttId = resolveSttProviderId(cfg, azureConfigured)
        if (!sttId) {
          return jsonResponse(400, {
            code: cfg.speechProvider === 'pronunciada' ? 'stt_fallback_missing' : 'azure_key_missing',
            message: cfg.speechProvider === 'pronunciada'
              ? 'Pronunciada requires an STT fallback for free-speech voice input. Configure it in Settings → Speech & Pronunciation.'
              : 'Azure Speech subscription key is not configured. Open Settings → Language learning to add it.',
          })
        }
        const adapter = createAdapterById(sttId, cfg, registryDeps)
        if (!adapter.transcribe) {
          return jsonResponse(400, { code: 'stt_unsupported', message: `Provider "${sttId}" does not support STT.` })
        }
        const lang = request.headers.get('x-language')?.trim() || cfg.azureLanguage
        try {
          const wavBytes = await readBoundedBytes(request, MAX_AUDIO_BYTES)
          const res = await adapter.transcribe({
            wavBytes,
            language: lang,
            signal: request.signal,
          })
          return jsonResponse(200, res)
        } catch (error) {
          const norm = normalizeError(error)
          return jsonResponse(norm.status, { code: norm.code, message: norm.message })
        }
      },
    },
    {
      path: `${API_PREFIX}/speech-assess`,
      methods: ['POST'],
      requestBody: 'streaming',
      fetch: async (request) => {
        const cfg = configStore.currentConfig()
        const headerProvider = request.headers.get('x-provider')?.trim() as SpeechProviderId | undefined
        const providerId = headerProvider && VALID_PROVIDERS.has(headerProvider)
          ? headerProvider
          : cfg.speechProvider
        const adapter = createAdapterById(providerId, cfg, registryDeps)
        const lang = request.headers.get('x-language')?.trim() || cfg.azureLanguage
        const encodedRef = request.headers.get('x-reference-text-b64') ?? ''
        const referenceText = encodedRef ? decodeBase64Utf8(encodedRef).trim() : ''
        try {
          const wavBytes = await readBoundedBytes(request, MAX_AUDIO_BYTES)
          const assessment = await adapter.assess({
            wavBytes,
            referenceText,
            language: lang,
            enableProsody: cfg.enableProsody,
            phonemeAlphabet: cfg.phonemeAlphabet,
            signal: request.signal,
          })
          return jsonResponse(200, assessment)
        } catch (error) {
          const norm = normalizeError(error)
          return jsonResponse(norm.status, { code: norm.code, message: norm.message })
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
                ...(body.sourceLanguage ? { sourceLanguage: body.sourceLanguage } : {}),
                ...(body.targetLanguage ? { targetLanguage: body.targetLanguage } : {}),
                ...(body.targetLevel ? { targetLevel: body.targetLevel } : {}),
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
        const azureConfigured = Boolean(await configStore.readAzureKey())
        const ttsId = resolveTtsProviderId(cfg, azureConfigured)
        if (ttsId === 'browser') {
          return jsonResponse(400, { code: 'tts_browser_only', message: 'Use browser speech synthesis for playback.' })
        }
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
          const adapter = createAdapterById(ttsId, cfg, registryDeps)
          if (!adapter.synthesize) {
            return jsonResponse(400, { code: 'tts_unsupported', message: `Provider "${ttsId}" does not support TTS.` })
          }
          const result = await adapter.synthesize({
            text,
            voice: typeof body.voice === 'string' && body.voice.trim() ? body.voice.trim() : cfg.ttsVoice,
            language: typeof body.language === 'string' && body.language.trim() ? body.language.trim() : cfg.targetLanguage,
            rate: typeof body.rate === 'number' ? body.rate : 1.0,
            signal: request.signal,
          })
          return new Response(result.audio as unknown as BodyInit, {
            status: 200,
            headers: {
              'Content-Type': result.contentType,
              'Cache-Control': 'no-store',
            },
          })
        } catch (error) {
          const norm = normalizeError(error, 'tts_error')
          return jsonResponse(norm.status, { code: norm.code, message: norm.message })
        }
      },
    },
    {
      path: `${API_PREFIX}/services/status`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => {
        if (!serviceManager) {
          return jsonResponse(501, { code: 'service_manager_unavailable', message: 'Local service manager is unavailable.' })
        }
        return jsonResponse(200, await serviceManager.getStatus())
      },
    },
    {
      path: `${API_PREFIX}/services/install`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (!serviceManager) {
          return jsonResponse(501, { code: 'service_manager_unavailable', message: 'Local service manager is unavailable.' })
        }
        let body: { serviceId?: ManagedServiceId; allLanguages?: boolean }
        try {
          body = await request.json() as typeof body
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        if (!body.serviceId || !VALID_SERVICES.has(body.serviceId)) {
          return jsonResponse(400, { code: 'invalid_service', message: 'Invalid serviceId.' })
        }
        const serviceId = body.serviceId
        const encoder = new TextEncoder()
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const emit = (event: ServiceInstallEvent): void => {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
            }
            try {
              const status = await serviceManager.installService(serviceId, {
                allLanguages: body.allLanguages,
                onLog: (line, streamKind) => emit({ type: 'log', line, stream: streamKind }),
                signal: request.signal,
              })
              emit({ type: 'done', ok: true, status })
            } catch (error) {
              emit({
                type: 'error',
                message: error instanceof Error ? error.message : String(error),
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
      path: `${API_PREFIX}/services/start`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (!serviceManager) {
          return jsonResponse(501, { code: 'service_manager_unavailable', message: 'Local service manager is unavailable.' })
        }
        let body: { serviceId?: ManagedServiceId }
        try {
          body = await request.json() as typeof body
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        if (!body.serviceId || !VALID_SERVICES.has(body.serviceId)) {
          return jsonResponse(400, { code: 'invalid_service', message: 'Invalid serviceId.' })
        }
        try {
          const service = await serviceManager.startService(body.serviceId)
          return jsonResponse(200, { service, status: await serviceManager.getStatus() })
        } catch (error) {
          return jsonResponse(500, {
            code: 'service_start_failed',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      },
    },
    {
      path: `${API_PREFIX}/services/stop`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (!serviceManager) {
          return jsonResponse(501, { code: 'service_manager_unavailable', message: 'Local service manager is unavailable.' })
        }
        let body: { serviceId?: ManagedServiceId }
        try {
          body = await request.json() as typeof body
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        if (!body.serviceId || !VALID_SERVICES.has(body.serviceId)) {
          return jsonResponse(400, { code: 'invalid_service', message: 'Invalid serviceId.' })
        }
        const service = await serviceManager.stopService(body.serviceId)
        return jsonResponse(200, { service, status: await serviceManager.getStatus() })
      },
    },
    {
      path: `${API_PREFIX}/services/uninstall`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (!serviceManager) {
          return jsonResponse(501, { code: 'service_manager_unavailable', message: 'Local service manager is unavailable.' })
        }
        let body: { serviceId?: ManagedServiceId }
        try {
          body = await request.json() as typeof body
        } catch {
          return jsonResponse(400, { code: 'invalid_json', message: 'Request body must be valid JSON.' })
        }
        if (!body.serviceId || !VALID_SERVICES.has(body.serviceId)) {
          return jsonResponse(400, { code: 'invalid_service', message: 'Invalid serviceId.' })
        }
        const status = await serviceManager.uninstallService(body.serviceId)
        return jsonResponse(200, { status })
      },
    },
  ]
}
