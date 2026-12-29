/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import { defaults } from './settings.js'

// Only a live transition of the same main-session turn can ring. No history replay.
export function watch(ctx, ring) {
  const list = ctx.sessions.list
  let previous = list.getSnapshot()
  const reset = () => { previous = undefined }
  const generation = ctx.get('connection')?.generation
  if (generation) ctx.effect(() => generation.subscribe(reset))
  else ctx.on('connection/reset', reset)

  ctx.effect(() => list.subscribe(() => {
    const current = list.getSnapshot()
    const before = previous
    previous = current
    if (!before || before.phase === 'pending') return
    for (const id of current.ids) {
      const row = current.byId[id]
      const now = row.projectionValues?.finishingBell
      if (!now?.completed || row.origin === 'subagent') continue
      const prior = before.byId[id]?.projectionValues?.finishingBell
      if (prior && !prior.completed && prior.turn === now.turn) {
        ring()
        break // One sound for all completions in this update.
      }
    }
  }))
}

export function bindSettings(ctx, form, update) {
  if (!form) return (key, value) => update({ [key]: value })

  // Protect each edited field from older snapshots until its latest write settles.
  const pending = {}
  const failed = new Set()
  let timer
  function sync() {
    const saved = form.getSnapshot().value
    if (saved) update({
      enabled: pending.enabled?.value ?? saved.enabled ?? defaults.enabled,
      volume: pending.volume?.value ?? saved.volume ?? defaults.volume,
    })
  }
  ctx.effect(() => form.subscribe(sync))
  ctx.effect(() => () => clearTimeout(timer))
  sync()

  return (key, value) => {
    const edit = { value }
    pending[key] = edit
    update({ [key]: value })
    async function save() {
      const ok = await form.set(key, value).catch(() => false)
      if (pending[key] !== edit) return
      delete pending[key]
      if (ok === false) {
        failed.add(key)
        sync()
      } else failed.delete(key)
      update({ unsaved: failed.size > 0 })
    }
    if (key === 'enabled') return save()
    clearTimeout(timer)
    timer = setTimeout(save, 200)
  }
}

export function createPlayer(ctx, notice) {
  let audio, last
  let nextAlert = 0
  ctx.effect(() => () => audio?.close())
  return async function play({ enabled, volume }, preview = false) {
    if (volume === 0 || (!enabled && !preview)) return
    try {
      audio ??= new AudioContext()
      // Queue nothing while locked. A later gesture must never replay old alerts.
      if (preview && audio.state === 'suspended') await audio.resume()
      if (audio.state !== 'running') return notice('unlock')
      const now = audio.currentTime
      if (!preview && now < nextAlert) return
      if (last && now < last.end) last.gain.setTargetAtTime(0, now, 0.003)
      last = strike(audio, volume)
      if (!preview) nextAlert = last.end
      notice('')
    } catch {
      notice('failed')
    }
  }
}

// A half-second bell with a soft attack and two simultaneous partials.
export function strike(audio, volume) {
  const t = audio.currentTime
  const duration = 0.5
  // Scale both ends of the decay above 100% to preserve the original envelope.
  const tail = 0.00001 * Math.max(1, volume / 100)
  const output = audio.createGain()
  output.connect(audio.destination)
  for (const [hz, level, length] of [[880, 0.28, duration], [2113, 0.055, 0.22]]) {
    const wave = audio.createOscillator()
    const gain = audio.createGain()
    wave.frequency.value = hz
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(level * volume / 100, t + 0.009)
    gain.gain.exponentialRampToValueAtTime(tail, t + length)
    wave.connect(gain).connect(output)
    wave.start(t)
    wave.stop(t + length)
  }
  return { gain: output.gain, end: t + duration }
}
