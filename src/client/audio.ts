export type RecordingErrorKind =
  | 'unavailable'
  | 'permission'
  | 'empty'
  | 'cancelled'
  | 'interrupted'
  | 'deviceMissing'

export class RecordingError extends Error {
  readonly kind: RecordingErrorKind

  constructor(kind: RecordingErrorKind) {
    super(kind)
    this.name = 'RecordingError'
    this.kind = kind
  }
}

/**
 * Encode mono floating-point 16 kHz samples into a canonical PCM16 little-endian RIFF/WAVE buffer.
 */
export function encodePcm16Wav(samples: Float32Array, sampleRate = 16000): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const writeAscii = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i++) {
      bytes[offset + i] = text.charCodeAt(i)
    }
  }
  writeAscii(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true)  // PCM format
  view.setUint16(22, 1, true)  // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true)  // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(36, 'data')
  view.setUint32(40, samples.length * 2, true)

  for (let i = 0; i < samples.length; i++) {
    const raw = samples[i] ?? 0
    const clamped = Math.max(-1, Math.min(1, raw))
    const int16 = Math.round(clamped * (clamped < 0 ? 32768 : 32767))
    view.setInt16(44 + i * 2, int16, true)
  }
  return bytes
}

export interface RecordedClip {
  wavBytes: Uint8Array
  playbackBlob: Blob
  durationMs: number
}

export class AudioRecorder {
  private stream: MediaStream | undefined
  private recorder: MediaRecorder | undefined
  private context: AudioContext | undefined
  private analyser: AnalyserNode | undefined
  private readonly samples = new Float32Array(256)
  private chunks: Blob[] = []
  private readonly lifetime = new AbortController()
  private disposed = false
  private readonly deviceId: string

  constructor(deviceId = '') {
    this.deviceId = deviceId
  }

  async start(onError?: (err: RecordingError) => void): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      throw new RecordingError('unavailable')
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          ...(this.deviceId ? { deviceId: { exact: this.deviceId } } : {}),
        },
        video: false,
      })
    } catch (error) {
      if (error instanceof DOMException) {
        if (error.name === 'NotAllowedError') throw new RecordingError('permission')
        if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
          throw new RecordingError('deviceMissing')
        }
      }
      throw new RecordingError('unavailable')
    }

    if (this.lifetime.signal.aborted) {
      stream.getTracks().forEach(track => track.stop())
      throw new RecordingError('cancelled')
    }

    this.stream = stream
    try {
      const ctx = new AudioContext()
      this.context = ctx
      const analyser = ctx.createAnalyser()
      analyser.fftSize = this.samples.length
      ctx.createMediaStreamSource(stream).connect(analyser)
      this.analyser = analyser

      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          if (!this.lifetime.signal.aborted) {
            void this.dispose()
            onError?.(new RecordingError('interrupted'))
          }
        }, { signal: this.lifetime.signal })
      }

      const recorder = new MediaRecorder(stream)
      this.recorder = recorder
      recorder.ondataavailable = (event) => {
        if (!this.lifetime.signal.aborted && event.data.size > 0) {
          this.chunks.push(event.data)
        }
      }
      recorder.onerror = () => {
        if (!this.lifetime.signal.aborted) {
          void this.dispose()
          onError?.(new RecordingError('interrupted'))
        }
      }
      recorder.start()
    } catch {
      await this.dispose()
      throw new RecordingError('unavailable')
    }
  }

  amplitude(): number {
    if (!this.analyser) return 0
    this.analyser.getFloatTimeDomainData(this.samples)
    let sum = 0
    for (let i = 0; i < this.samples.length; i++) {
      const v = this.samples[i] ?? 0
      sum += v * v
    }
    return Math.min(1, Math.sqrt(sum / this.samples.length) * 4.2)
  }

  async stop(maxDurationSeconds: number): Promise<RecordedClip> {
    const recorder = this.recorder
    const context = this.context
    if (!recorder || !context || recorder.state !== 'recording') {
      await this.dispose()
      throw new RecordingError('empty')
    }

    try {
      await new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve()
        recorder.onerror = () => reject(new RecordingError('empty'))
        recorder.stop()
      })
      this.stream?.getTracks().forEach(track => track.stop())
      if (this.lifetime.signal.aborted) throw new RecordingError('cancelled')

      const mimeType = recorder.mimeType || 'audio/webm'
      const playbackBlob = new Blob(this.chunks, { type: mimeType })
      if (playbackBlob.size === 0) throw new RecordingError('empty')

      const decoded = await context.decodeAudioData(await playbackBlob.arrayBuffer())
      if (this.lifetime.signal.aborted) throw new RecordingError('cancelled')

      const cappedDuration = Math.min(decoded.duration, Math.max(1, maxDurationSeconds))
      const frameCount = Math.max(1, Math.floor(cappedDuration * 16000))
      const offline = new OfflineAudioContext(1, frameCount, 16000)
      const source = offline.createBufferSource()
      source.buffer = decoded
      source.connect(offline.destination)
      source.start()
      const resampled = await offline.startRendering()
      if (this.lifetime.signal.aborted) throw new RecordingError('cancelled')

      const wavBytes = encodePcm16Wav(resampled.getChannelData(0), 16000)
      return {
        wavBytes,
        playbackBlob,
        durationMs: Math.round(cappedDuration * 1000),
      }
    } finally {
      await this.dispose()
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    this.lifetime.abort()
    try {
      if (this.recorder && this.recorder.state === 'recording') {
        this.recorder.stop()
      }
    } catch {
      // Ignore already-stopped recorder.
    }
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = undefined
    this.recorder = undefined
    this.analyser = undefined
    this.chunks = []
    const ctx = this.context
    this.context = undefined
    if (ctx && ctx.state !== 'closed') {
      try {
        await ctx.close()
      } catch {
        // Ignore close errors.
      }
    }
  }
}
