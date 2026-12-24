import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { access, mkdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_OPENPRONOUNCE_DISTILLED_MODEL,
  DEFAULT_OPENPRONOUNCE_DISTILLED_URL,
  DEFAULT_OPENPRONOUNCE_URL,
  DEFAULT_PRONUNCIADA_URL,
  MANAGED_SERVICE_IDS,
} from '../shared/defaults.ts'
import type {
  LanguageLearningConfig,
  LocalServiceStatus,
  ManagedServiceId,
  RuntimeEnvironmentStatus,
  ServiceProcessState,
} from '../shared/types.ts'
import { parsePortFromUrl } from '../shared/validation.ts'

const MAX_LOG_LINES = 120

/**
 * Lightweight FastAPI bridge script executed inside the user's local Python venv.
 * It invokes the separately installed `openpronounce` package via its public Python API,
 * keeping zero AGPL code inside the MIT plugin bundle.
 */
const OPENPRONOUNCE_BRIDGE_PY = `import inspect
import os
import tempfile
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
import openpronounce
from openpronounce import audio as op_audio

app = FastAPI(title="OpenPronounce Local Bridge")

def _load_wav(upload: UploadFile):
    suffix = os.path.splitext(upload.filename or "")[1] or ".wav"
    fd, path = tempfile.mkstemp(suffix=suffix, prefix="dsh-ll-op-")
    try:
        with os.fdopen(fd, "wb") as buf:
            buf.write(upload.file.read())
        return op_audio.load(path)
    finally:
        try:
            os.remove(path)
        except OSError:
            pass

def _call_assess(waveform, expected_text=None, lang="en"):
    sig = inspect.signature(openpronounce.assess)
    kwargs = {}
    if "lang" in sig.parameters:
        kwargs["lang"] = lang
    if expected_text is not None:
        return openpronounce.assess(waveform, expected_text, **kwargs)
    return openpronounce.assess(waveform, **kwargs)

@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": getattr(openpronounce, "__version__", "unknown"),
        "model": os.environ.get("OPENPRONOUNCE_PHONEME_MODEL", "default"),
    }

@app.post("/pronunciation")
def pronunciation(file: UploadFile = File(...), expected_text: str = Form(...), lang: str = Form("en")):
    if not expected_text.strip():
        raise HTTPException(status_code=400, detail="expected_text is required")
    wav = _load_wav(file)
    return _call_assess(wav, expected_text.strip(), lang=lang)

@app.post("/free")
def free(file: UploadFile = File(...), lang: str = Form("en")):
    wav = _load_wav(file)
    return _call_assess(wav, None, lang=lang)

@app.post("/speech2text")
def speech2text(file: UploadFile = File(...), lang: str = Form("en")):
    wav = _load_wav(file)
    res = _call_assess(wav, None, lang=lang)
    transcript = ""
    if isinstance(res, dict):
        transcript = str(res.get("transcribe") or res.get("transcript") or "").strip()
    return {"transcript": transcript}

@app.post("/tts")
def tts(text: str = Form(...), lang: str = Form("en")):
    try:
        from openpronounce import speech
        if hasattr(speech, "synthesize"):
            wav_bytes = speech.synthesize(text, lang=lang)
            if isinstance(wav_bytes, (bytes, bytearray)):
                return Response(content=bytes(wav_bytes), media_type="audio/wav")
    except Exception as exc:
        raise HTTPException(status_code=501, detail=str(exc))
    raise HTTPException(status_code=501, detail="OpenPronounce TTS is unavailable in this installation.")
`

interface ManagedProcessEntry {
  process: ChildProcess | null
  state: ServiceProcessState
  port: number
  url: string
  lastError?: string
  logs: string[]
}

export interface LocalServiceManagerOptions {
  dataDir?: string
  getConfig: () => LanguageLearningConfig
  fetchImpl?: typeof fetch
}

function defaultDataDir(): string {
  const fromEnv = process.env.DSH_LL_DATA_DIR?.trim()
  if (fromEnv) return fromEnv
  return join(homedir(), '.dsh-language-learning')
}

function venvKey(id: ManagedServiceId): 'openpronounce' | 'pronunciada' {
  return id === 'pronunciada' ? 'pronunciada' : 'openpronounce'
}

function venvPythonPath(venvDir: string): string {
  return process.platform === 'win32'
    ? join(venvDir, 'Scripts', 'python.exe')
    : join(venvDir, 'bin', 'python')
}

function venvBinPath(venvDir: string, name: string): string {
  return process.platform === 'win32'
    ? join(venvDir, 'Scripts', `${name}.exe`)
    : join(venvDir, 'bin', name)
}

function serviceDefaultUrl(id: ManagedServiceId, cfg: LanguageLearningConfig): string {
  if (id === 'openpronounce') return cfg.openPronounceUrl || DEFAULT_OPENPRONOUNCE_URL
  if (id === 'openpronounce-distilled') return cfg.openPronounceDistilledUrl || DEFAULT_OPENPRONOUNCE_DISTILLED_URL
  return cfg.pronunciadaUrl || DEFAULT_PRONUNCIADA_URL
}

function serviceDefaultPort(id: ManagedServiceId, cfg: LanguageLearningConfig): number {
  const fallback = id === 'openpronounce' ? 8000 : id === 'openpronounce-distilled' ? 8001 : 8765
  return parsePortFromUrl(serviceDefaultUrl(id, cfg), fallback)
}

function execText(command: string, args: string[], timeoutMs = 8000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        resolve({ ok: false, stdout: String(stdout ?? ''), stderr: String(stderr ?? error.message) })
        return
      }
      resolve({ ok: true, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
    })
  })
}

async function fileExists(target: string): Promise<boolean> {
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

export class LocalServiceManager {
  private readonly dataDir: string
  private readonly getConfig: () => LanguageLearningConfig
  private readonly fetchImpl: typeof fetch
  private readonly entries = new Map<ManagedServiceId, ManagedProcessEntry>()

  constructor(options: LocalServiceManagerOptions) {
    this.dataDir = options.dataDir ?? defaultDataDir()
    this.getConfig = options.getConfig
    this.fetchImpl = options.fetchImpl ?? fetch
    for (const id of MANAGED_SERVICE_IDS) {
      this.entries.set(id, {
        process: null,
        state: 'stopped',
        port: 0,
        url: '',
        logs: [],
      })
    }
  }

  getVenvDir(id: ManagedServiceId): string {
    return join(this.dataDir, 'runtimes', venvKey(id), 'venv')
  }

  private getBridgePath(): string {
    return join(this.dataDir, 'runtimes', 'openpronounce', 'bridge.py')
  }

  private appendLog(id: ManagedServiceId, line: string): void {
    const entry = this.entries.get(id)
    if (!entry) return
    const clean = line.trimEnd()
    if (!clean) return
    entry.logs.push(clean)
    if (entry.logs.length > MAX_LOG_LINES) {
      entry.logs.splice(0, entry.logs.length - MAX_LOG_LINES)
    }
  }

  private async detectPython(preferred?: string): Promise<{ found: boolean; command?: string; version?: string }> {
    const candidates = [
      ...(preferred?.trim() ? [preferred.trim()] : []),
      'python3',
      'python',
    ]
    for (const cmd of candidates) {
      const res = await execText(cmd, ['--version'])
      if (res.ok) {
        const version = `${res.stdout} ${res.stderr}`.trim().replace(/^Python\s+/i, '')
        return { found: true, command: cmd, version }
      }
    }
    return { found: false }
  }

  private async probePackageVersion(venvDir: string, pkgName: 'openpronounce' | 'pronunciada'): Promise<{ installed: boolean; version?: string }> {
    const py = venvPythonPath(venvDir)
    if (!(await fileExists(py))) return { installed: false }
    const res = await execText(py, ['-c', `import importlib.metadata as m; print(m.version(${JSON.stringify(pkgName)}))`])
    if (!res.ok) return { installed: false }
    return { installed: true, version: res.stdout.trim() || undefined }
  }

  private async checkExternalHealth(id: ManagedServiceId, url: string): Promise<boolean> {
    const healthPath = id === 'pronunciada' ? '/healthz' : '/health'
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 1200)
      try {
        const res = await this.fetchImpl(`${url.replace(/\/+$/, '')}${healthPath}`, { signal: ctrl.signal })
        return res.ok
      } finally {
        clearTimeout(timer)
      }
    } catch {
      return false
    }
  }

  async getStatus(): Promise<RuntimeEnvironmentStatus> {
    const cfg = this.getConfig()
    const [python, ffmpegRes, espeakRes] = await Promise.all([
      this.detectPython(cfg.pythonPath),
      execText('ffmpeg', ['-version']),
      execText('espeak-ng', ['--version']),
    ])

    const opVenv = this.getVenvDir('openpronounce')
    const pnVenv = this.getVenvDir('pronunciada')
    const [opPkg, pnPkg] = await Promise.all([
      this.probePackageVersion(opVenv, 'openpronounce'),
      this.probePackageVersion(pnVenv, 'pronunciada'),
    ])

    const services: LocalServiceStatus[] = await Promise.all(
      MANAGED_SERVICE_IDS.map(async (id) => {
        const entry = this.entries.get(id)!
        const pkg = id === 'pronunciada' ? pnPkg : opPkg
        const url = entry.url || serviceDefaultUrl(id, cfg)
        const port = entry.port || serviceDefaultPort(id, cfg)
        const managedRunning = entry.process !== null && entry.process.exitCode === null
        let state: ServiceProcessState = entry.state
        let managed = managedRunning

        if (!managedRunning && state === 'running') {
          state = 'stopped'
          entry.state = 'stopped'
        }
        if (!managedRunning && state === 'stopped') {
          const externalUp = await this.checkExternalHealth(id, url)
          if (externalUp) {
            state = 'running'
            managed = false
          }
        }

        return {
          id,
          installed: pkg.installed,
          ...(pkg.version ? { version: pkg.version } : {}),
          venvPath: id === 'pronunciada' ? pnVenv : opVenv,
          state,
          managed,
          url,
          port,
          ...(managedRunning && entry.process?.pid ? { pid: entry.process.pid } : {}),
          ...(entry.lastError ? { lastError: entry.lastError } : {}),
          logs: entry.logs.slice(-40),
        }
      }),
    )

    return {
      pythonFound: python.found,
      ...(python.command ? { pythonCommand: python.command } : {}),
      ...(python.version ? { pythonVersion: python.version } : {}),
      ffmpegFound: ffmpegRes.ok,
      espeakFound: espeakRes.ok,
      dataDir: this.dataDir,
      services,
    }
  }

  private runStreamingStep(
    command: string,
    args: string[],
    onLog: (line: string, stream: 'stdout' | 'stderr') => void,
    signal?: AbortSignal,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      const onAbort = (): void => {
        child.kill('SIGTERM')
      }
      if (signal?.aborted) {
        onAbort()
        reject(new Error('Installation cancelled.'))
        return
      }
      signal?.addEventListener('abort', onAbort, { once: true })

      const pipeLines = (stream: NodeJS.ReadableStream | null, kind: 'stdout' | 'stderr'): void => {
        if (!stream) return
        let buf = ''
        stream.on('data', (chunk: Buffer) => {
          buf += chunk.toString('utf8')
          let nl = buf.indexOf('\n')
          while (nl !== -1) {
            const line = buf.slice(0, nl).trimEnd()
            buf = buf.slice(nl + 1)
            if (line) onLog(line, kind)
            nl = buf.indexOf('\n')
          }
        })
        stream.on('end', () => {
          const rest = buf.trimEnd()
          if (rest) onLog(rest, kind)
        })
      }

      pipeLines(child.stdout, 'stdout')
      pipeLines(child.stderr, 'stderr')

      child.once('error', (err) => {
        signal?.removeEventListener('abort', onAbort)
        reject(err)
      })
      child.once('close', (code) => {
        signal?.removeEventListener('abort', onAbort)
        if (signal?.aborted) {
          reject(new Error('Installation cancelled.'))
        } else if (code === 0) {
          resolve()
        } else {
          reject(new Error(`Command "${command}" exited with code ${code}.`))
        }
      })
    })
  }

  async installService(
    id: ManagedServiceId,
    options: { allLanguages?: boolean; onLog: (line: string, stream: 'stdout' | 'stderr' | 'info') => void; signal?: AbortSignal },
  ): Promise<RuntimeEnvironmentStatus> {
    const cfg = this.getConfig()
    const python = await this.detectPython(cfg.pythonPath)
    if (!python.found || !python.command) {
      throw new Error('Python 3.10+ was not found. Configure Python path in Settings or install Python 3.10+.')
    }

    const venvDir = this.getVenvDir(id)
    const runtimeRoot = join(this.dataDir, 'runtimes', venvKey(id))
    await mkdir(runtimeRoot, { recursive: true })

    const venvPy = venvPythonPath(venvDir)
    if (!(await fileExists(venvPy))) {
      options.onLog(`Creating virtualenv at ${venvDir}…`, 'info')
      await this.runStreamingStep(python.command, ['-m', 'venv', venvDir], options.onLog, options.signal)
    }

    options.onLog('Upgrading pip…', 'info')
    await this.runStreamingStep(venvPy, ['-m', 'pip', 'install', '--upgrade', 'pip'], options.onLog, options.signal)

    if (id === 'pronunciada') {
      const wantAll = options.allLanguages ?? cfg.pronunciadaAllLanguages
      const spec = wantAll ? 'pronunciada[all]' : 'pronunciada'
      options.onLog(`Installing ${spec} (Apache-2.0)…`, 'info')
      await this.runStreamingStep(venvPy, ['-m', 'pip', 'install', '--upgrade', spec], options.onLog, options.signal)
    } else {
      options.onLog('Installing PyTorch (CPU wheels) and openpronounce[app]>=1.1 (AGPL-3.0)…', 'info')
      await this.runStreamingStep(
        venvPy,
        ['-m', 'pip', 'install', 'torch', '--index-url', 'https://download.pytorch.org/whl/cpu'],
        options.onLog,
        options.signal,
      )
      await this.runStreamingStep(
        venvPy,
        ['-m', 'pip', 'install', '--upgrade', 'openpronounce[app]>=1.1'],
        options.onLog,
        options.signal,
      )
      await writeFile(this.getBridgePath(), OPENPRONOUNCE_BRIDGE_PY, 'utf8')
      options.onLog(`Wrote local FastAPI bridge to ${this.getBridgePath()}`, 'info')
    }

    options.onLog('Installation complete.', 'info')
    return await this.getStatus()
  }

  async startService(id: ManagedServiceId): Promise<LocalServiceStatus> {
    const cfg = this.getConfig()
    const entry = this.entries.get(id)!
    if (entry.process && entry.process.exitCode === null) {
      const status = await this.getStatus()
      return status.services.find(s => s.id === id)!
    }

    const venvDir = this.getVenvDir(id)
    const venvPy = venvPythonPath(venvDir)
    if (!(await fileExists(venvPy))) {
      throw new Error(`Service "${id}" is not installed yet. Click Install first.`)
    }

    const port = serviceDefaultPort(id, cfg)
    const url = `http://127.0.0.1:${port}`
    entry.port = port
    entry.url = url
    entry.lastError = undefined
    entry.state = 'starting'
    entry.logs = []

    let child: ChildProcess
    if (id === 'pronunciada') {
      const bin = venvBinPath(venvDir, 'pronunciada')
      const cmd = (await fileExists(bin)) ? bin : venvPy
      const args = cmd === venvPy
        ? ['-m', 'pronunciada', 'serve', '--host', '127.0.0.1', '--port', String(port)]
        : ['serve', '--host', '127.0.0.1', '--port', String(port)]
      this.appendLog(id, `Starting: ${cmd} ${args.join(' ')}`)
      child = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } else {
      const bridgePath = this.getBridgePath()
      await mkdir(join(this.dataDir, 'runtimes', 'openpronounce'), { recursive: true })
      await writeFile(bridgePath, OPENPRONOUNCE_BRIDGE_PY, 'utf8')
      const bridgeDir = join(this.dataDir, 'runtimes', 'openpronounce')
      const env: NodeJS.ProcessEnv = { ...process.env }
      if (id === 'openpronounce-distilled') {
        env.OPENPRONOUNCE_PHONEME_MODEL = cfg.openPronounceDistilledModel || DEFAULT_OPENPRONOUNCE_DISTILLED_MODEL
      }
      const args = ['-m', 'uvicorn', 'bridge:app', '--app-dir', bridgeDir, '--host', '127.0.0.1', '--port', String(port)]
      this.appendLog(id, `Starting: ${venvPy} ${args.join(' ')}`)
      child = spawn(venvPy, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    }

    entry.process = child

    const capture = (stream: NodeJS.ReadableStream | null): void => {
      if (!stream) return
      let buf = ''
      stream.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8')
        let nl = buf.indexOf('\n')
        while (nl !== -1) {
          this.appendLog(id, buf.slice(0, nl))
          buf = buf.slice(nl + 1)
          nl = buf.indexOf('\n')
        }
      })
      stream.on('end', () => {
        if (buf.trim()) this.appendLog(id, buf)
      })
    }
    capture(child.stdout)
    capture(child.stderr)

    child.once('error', (err) => {
      entry.lastError = err.message
      entry.state = 'error'
      entry.process = null
      this.appendLog(id, `Process error: ${err.message}`)
    })
    child.once('exit', (code, signal) => {
      const wasStarting = entry.state === 'starting'
      entry.process = null
      if (wasStarting || (code !== null && code !== 0)) {
        entry.state = 'error'
        entry.lastError = `Exited with code ${code ?? 'null'}${signal ? ` (${signal})` : ''}`
      } else {
        entry.state = 'stopped'
      }
      this.appendLog(id, `Process exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`)
    })

    // Poll health briefly so the UI reflects real readiness quickly.
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      if (!entry.process || entry.process.exitCode !== null) break
      if (await this.checkExternalHealth(id, url)) {
        entry.state = 'running'
        break
      }
      await new Promise(r => setTimeout(r, 400))
    }

    const status = await this.getStatus()
    return status.services.find(s => s.id === id)!
  }

  async stopService(id: ManagedServiceId): Promise<LocalServiceStatus> {
    const entry = this.entries.get(id)!
    const child = entry.process
    if (child && child.exitCode === null) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          try {
            child.kill('SIGKILL')
          } catch {
            // Ignore already exited.
          }
          resolve()
        }, 4000)
        child.once('exit', () => {
          clearTimeout(timer)
          resolve()
        })
        try {
          child.kill('SIGTERM')
        } catch {
          clearTimeout(timer)
          resolve()
        }
      })
    }
    entry.process = null
    entry.state = 'stopped'
    entry.lastError = undefined
    const status = await this.getStatus()
    return status.services.find(s => s.id === id)!
  }

  async uninstallService(id: ManagedServiceId): Promise<RuntimeEnvironmentStatus> {
    if (id === 'pronunciada') {
      await this.stopService('pronunciada')
    } else {
      await this.stopService('openpronounce')
      await this.stopService('openpronounce-distilled')
    }
    const runtimeRoot = join(this.dataDir, 'runtimes', venvKey(id))
    await rm(runtimeRoot, { recursive: true, force: true })
    return await this.getStatus()
  }

  async stopAll(): Promise<void> {
    await Promise.all(MANAGED_SERVICE_IDS.map(id => this.stopService(id)))
  }
}
