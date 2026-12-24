import assert from 'node:assert/strict'
import test from 'node:test'
import { encodePcm16Wav } from '../src/client/audio.ts'
import { parseWav } from '../src/host/azure-speech.ts'

test('encodePcm16Wav emits valid 16 kHz mono PCM16 WAV parsed identically by parseWav', () => {
  const samples = new Float32Array(16000) // 1 second
  for (let i = 0; i < samples.length; i++) {
    samples[i] = i % 2 === 0 ? 1.5 : -1.5 // intentionally out of range to verify clamping
  }
  const wav = encodePcm16Wav(samples, 16000)
  assert.equal(wav.byteLength, 44 + 16000 * 2)

  const parsed = parseWav(wav)
  assert.equal(parsed.sampleRate, 16000)
  assert.equal(parsed.channels, 1)
  assert.equal(parsed.bitsPerSample, 16)
  assert.equal(parsed.durationMs, 1000)

  const pcmView = new DataView(parsed.pcmBytes.buffer, parsed.pcmBytes.byteOffset, parsed.pcmBytes.byteLength)
  assert.equal(pcmView.getInt16(0, true), 32767)
  assert.equal(pcmView.getInt16(2, true), -32768)
})
