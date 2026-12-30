/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import { clipPrefix, clipSeconds, maxFileMB, sampleRate } from './settings.js'

// Save only a bounded mono snippet in the profile. Never store a path or file metadata.
export async function importClip(file) {
  if (file.size > maxFileMB * 1024 * 1024) return { error: 'tooLarge' }
  try {
    const decoder = new OfflineAudioContext(1, 1, sampleRate)
    const audio = await decoder.decodeAudioData(await file.arrayBuffer())
    return encodeClip(audio)
  } catch {
    return { error: 'invalid' }
  }
}

export function encodeClip(audio) {
  const n = Math.min(audio.length, sampleRate * clipSeconds)
  const samples = new Float32Array(n)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    for (let i = 0; i < n; i++) samples[i] += channel[i] / audio.numberOfChannels
  }
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  if (!peak) return { error: 'empty' }
  // Leave headroom for 200% volume and soften the cut at either edge.
  const scale = 0.44 * 32767 / peak
  const bytes = new DataView(new ArrayBuffer(Math.ceil(n / 3) * 6))
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, (i + 1) / 32, (n - i) / 160)
    bytes.setInt16(i * 2, Math.round(samples[i] * scale * fade), true)
  }
  let raw = ''
  for (let i = 0; i < bytes.byteLength; i += 8192) {
    raw += String.fromCharCode(...new Uint8Array(bytes.buffer, i, Math.min(8192, bytes.byteLength - i)))
  }
  return { tone: clipPrefix + btoa(raw) }
}

export function playClip(audio, volume, tone) {
  const raw = atob(tone.slice(clipPrefix.length))
  const buffer = audio.createBuffer(1, raw.length / 2, sampleRate)
  const samples = buffer.getChannelData(0)
  const bytes = new DataView(Uint8Array.from(raw, c => c.charCodeAt(0)).buffer)
  for (let i = 0; i < samples.length; i++) samples[i] = bytes.getInt16(i * 2, true) / 32768
  const source = audio.createBufferSource()
  const output = audio.createGain()
  source.buffer = buffer
  output.gain.value = volume / 100
  source.connect(output).connect(audio.destination)
  const start = audio.currentTime
  source.start(start)
  return { gain: output.gain, end: start + buffer.duration }
}
