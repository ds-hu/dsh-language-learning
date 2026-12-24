import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PhonemeAlphabet, PronunciationResult, SpeechProviderId } from '../../shared/types.ts'

export class SpeechProviderError extends Error {
  readonly code: string
  readonly status?: number

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.name = 'SpeechProviderError'
    this.code = code
    this.status = status
  }
}

export interface ProviderAssessParams {
  wavBytes: Uint8Array
  referenceText: string
  language: string
  enableProsody: boolean
  phonemeAlphabet: PhonemeAlphabet
  signal?: AbortSignal
}

export interface ProviderTranscribeParams {
  wavBytes: Uint8Array
  language: string
  signal?: AbortSignal
}

export interface ProviderSynthesizeParams {
  text: string
  voice: string
  language: string
  rate: number
  signal?: AbortSignal
}

export interface ProviderSynthesizeResult {
  audio: Uint8Array
  contentType: string
}

export interface ProviderHealthResult {
  ok: true
  latencyMs: number
  version?: string
  detail?: string
}

export interface SpeechProviderAdapter {
  readonly id: SpeechProviderId
  assess(params: ProviderAssessParams): Promise<PronunciationResult>
  transcribe?(params: ProviderTranscribeParams): Promise<{ transcript: string; durationMs: number }>
  synthesize?(params: ProviderSynthesizeParams): Promise<ProviderSynthesizeResult>
  testConnection(signal?: AbortSignal): Promise<ProviderHealthResult>
}

export async function runCliWithTempWav(params: {
  command: string
  args: (wavPath: string) => string[]
  wavBytes: Uint8Array
  env?: NodeJS.ProcessEnv
  timeoutMs?: number
  signal?: AbortSignal
}): Promise<{ stdout: string; stderr: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-ll-audio-'))
  const wavPath = join(dir, 'recording.wav')
  try {
    await writeFile(wavPath, params.wavBytes)
    const argv = params.args(wavPath)
    return await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      execFile(
        params.command,
        argv,
        {
          env: params.env ? { ...process.env, ...params.env } : process.env,
          timeout: params.timeoutMs ?? 90_000,
          maxBuffer: 8 * 1024 * 1024,
          signal: params.signal,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          if (error) {
            const msg = (stderr || error.message || '').trim()
            const code = (error as NodeJS.ErrnoException).code === 'ENOENT'
              ? 'cli_not_found'
              : (error.name === 'AbortError' ? 'cancelled' : 'cli_failed')
            reject(new SpeechProviderError(code, msg || `Failed to run ${params.command}`, code === 'cli_not_found' ? 404 : 502))
            return
          }
          resolve({ stdout: String(stdout), stderr: String(stderr) })
        },
      )
    })
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}

export function extractJsonFromStdout(stdout: string): unknown {
  const trimmed = stdout.trim()
  if (!trimmed) throw new SpeechProviderError('invalid_response', 'CLI produced empty output.', 502)
  try {
    return JSON.parse(trimmed)
  } catch {
    // Some Python tools emit log lines before the final JSON document.
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1))
    }
    throw new SpeechProviderError('invalid_response', 'CLI output did not contain valid JSON.', 502)
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
}
