import { API_PREFIX } from '../shared/defaults.ts'
import type {
  ApiErrorBody,
  AzureCredentialStatus,
  ConfigResponse,
  LanguageLearningConfig,
  PolishRequestBody,
  PolishStreamEvent,
  PronunciationResult,
} from '../shared/types.ts'
import { encodeBase64Utf8 } from '../shared/validation.ts'

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json() as Partial<ApiErrorBody>
    if (typeof body.message === 'string' && body.message.trim()) return body.message
  } catch {
    // Fallback below.
  }
  return `Request failed (HTTP ${response.status})`
}

export async function fetchConfig(signal?: AbortSignal): Promise<ConfigResponse> {
  const res = await fetch(`${API_PREFIX}/config`, { method: 'GET', signal })
  if (!res.ok) throw new Error(await readError(res))
  return await res.json() as ConfigResponse
}

export async function saveConfig(
  patch: Partial<LanguageLearningConfig>,
  signal?: AbortSignal,
): Promise<ConfigResponse> {
  const res = await fetch(`${API_PREFIX}/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
    signal,
  })
  if (!res.ok) throw new Error(await readError(res))
  return await res.json() as ConfigResponse
}

export async function saveAzureKey(key: string): Promise<{ credentialStatus: AzureCredentialStatus }> {
  const res = await fetch(`${API_PREFIX}/credential`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'save', key }),
  })
  if (!res.ok) throw new Error(await readError(res))
  return await res.json() as { credentialStatus: AzureCredentialStatus }
}

export async function clearAzureKey(): Promise<{ credentialStatus: AzureCredentialStatus }> {
  const res = await fetch(`${API_PREFIX}/credential`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'clear' }),
  })
  if (!res.ok) throw new Error(await readError(res))
  return await res.json() as { credentialStatus: AzureCredentialStatus }
}

export async function testAzureConnection(params: {
  key?: string
  region?: string
  endpoint?: string
}): Promise<{ ok: true; latencyMs: number }> {
  const res = await fetch(`${API_PREFIX}/azure-test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) throw new Error(await readError(res))
  return await res.json() as { ok: true; latencyMs: number }
}

export async function transcribeAudio(params: {
  wavBytes: Uint8Array
  language?: string
  signal?: AbortSignal
}): Promise<{ transcript: string; durationMs: number }> {
  const res = await fetch(`${API_PREFIX}/transcribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'audio/wav',
      ...(params.language ? { 'x-language': params.language } : {}),
    },
    body: params.wavBytes as unknown as BodyInit,
    signal: params.signal,
  })
  if (!res.ok) throw new Error(await readError(res))
  return await res.json() as { transcript: string; durationMs: number }
}

export async function assessSpeech(params: {
  wavBytes: Uint8Array
  referenceText: string
  language?: string
  signal?: AbortSignal
}): Promise<PronunciationResult> {
  const res = await fetch(`${API_PREFIX}/speech-assess`, {
    method: 'POST',
    headers: {
      'Content-Type': 'audio/wav',
      ...(params.language ? { 'x-language': params.language } : {}),
      ...(params.referenceText ? { 'x-reference-text-b64': encodeBase64Utf8(params.referenceText) } : {}),
    },
    body: params.wavBytes as unknown as BodyInit,
    signal: params.signal,
  })
  if (!res.ok) throw new Error(await readError(res))
  return await res.json() as PronunciationResult
}

export async function streamPolish(
  body: PolishRequestBody,
  onEvent: (event: PolishStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_PREFIX}/polish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) throw new Error(await readError(res))
  if (!res.body) throw new Error('Empty polish stream response.')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let nl = buffer.indexOf('\n')
    while (nl !== -1) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (line) {
        onEvent(JSON.parse(line) as PolishStreamEvent)
      }
      nl = buffer.indexOf('\n')
    }
  }
  const rest = buffer.trim()
  if (rest) {
    onEvent(JSON.parse(rest) as PolishStreamEvent)
  }
}

export async function synthesizeTts(params: {
  text: string
  voice?: string
  language?: string
  rate?: number
  signal?: AbortSignal
}): Promise<Blob> {
  const res = await fetch(`${API_PREFIX}/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: params.signal,
  })
  if (!res.ok) throw new Error(await readError(res))
  return await res.blob()
}
