/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import { clipPrefix, defaults, eventVolume, silenceReason } from './settings.js'
import { playClip } from './clip.js'

// One timer per waiting session. An answered or replaced prompt loses its timer.
function approvalTimers(ctx, ring, delay) {
  const timers = new Map()
  function clear() {
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
  }
  ctx.effect(() => clear)
  function changed(id, waiting) {
    clearTimeout(timers.get(id))
    timers.delete(id)
    if (!waiting) return
    const policy = delay(id)
    if (policy === null) return
    const seconds = policy.seconds ?? policy
    const notify = () => ring('approvalTone', [{ id, reason: policy.reason }])
    if (!seconds) return notify()
    timers.set(id, setTimeout(() => {
      timers.delete(id)
      notify()
    }, seconds * 1000))
  }
  function cancelMissing(hasRequest) {
    for (const id of timers.keys()) if (!hasRequest(id)) changed(id, false)
  }
  return { changed, clear, cancelMissing }
}

// Only a live transition of the same main-session turn can ring. No history replay.
export function watch(ctx, ring, delay = () => 0, minSeconds = () => 0) {
  const list = ctx.sessions.list
  const approvals = approvalTimers(ctx, ring, delay)
  let previous = list.getSnapshot()
  const reset = () => { previous = undefined; approvals.clear() }
  const generation = ctx.get('connection')?.generation
  if (generation) ctx.effect(() => generation.subscribe(reset))
  else ctx.on('connection/reset', reset)

  ctx.effect(() => list.subscribe(() => {
    const current = list.getSnapshot()
    const before = previous
    previous = current
    if (!before || before.phase === 'pending' || current.phase === 'pending') return approvals.clear()
    const alerts = { tone: [], errorTone: [] }
    approvals.cancelMissing(id => current.byId[id]?.pendingInteraction === 'approval')
    for (const id of current.ids) {
      const row = current.byId[id]
      const old = before.byId[id]
      if (!old || row === old || row.origin === 'subagent') continue
      // Early clients exposed the effective request directly on each list row.
      if (row.pendingInteraction === 'approval' && old.pendingInteraction !== 'approval') approvals.changed(id, true)
      const now = row.projectionValues?.finishingBell
      if (!now?.completed && !now?.error) continue
      const prior = old.projectionValues?.finishingBell
      if (!prior || prior.completed || prior.error || prior.turn !== now.turn) continue
      // Use host event times, including turns already running when the window opened.
      const elapsed = now.time - prior.time
      if (now.completed && elapsed >= 0 && elapsed < minSeconds() * 1000) continue
      alerts[now.error ? 'errorTone' : 'tone'].push({ id, elapsed: elapsed >= 0 ? elapsed : undefined })
    }
    for (const [key, entries] of Object.entries(alerts)) if (entries.length) ring(key, entries)
  }))
}

// Observe the same actionable requests as the approval UI. Never join the answer chain.
export function watchApprovals(ctx, ring, delay = () => 0) {
  const stream = ctx.uiSession.pendingInteractions ?? ctx.uiSession.sessionStatus
  const approvals = approvalTimers(ctx, ring, delay)
  const request = row => row?.pendingInteraction ?? row
  let previous = stream.getSnapshot()
  const generation = ctx.get('connection')?.generation
  if (generation) ctx.effect(() => generation.subscribe(approvals.clear))
  else ctx.on('connection/reset', approvals.clear)
  ctx.effect(() => stream.subscribe(() => {
    const current = stream.getSnapshot()
    const before = previous
    previous = current
    const list = ctx.sessions.list.getSnapshot()
    if (list.phase === 'pending') return approvals.clear()
    approvals.cancelMissing(id => current.has(id))
    for (const [id, entry] of current) {
      const next = request(entry)
      const prior = request(before.get(id))
      if (next.key === prior?.key && next.kind === prior?.kind) continue
      const row = list.byId[id]
      approvals.changed(id, next.kind === 'approval' && row && row.origin !== 'subagent')
    }
  }))
}

export function bindSettings(ctx, form, update) {
  if (!form) return (key, value) => update({ [key]: value })

  // Protect each edited field from older snapshots until its latest write settles.
  let pending = {}
  const failed = new Set()
  const timers = new Map()
  function sync() {
    const saved = form.getSnapshot().value
    if (saved) update(Object.fromEntries(Object.keys(defaults).map(key =>
      [key, pending[key]?.value ?? saved[key] ?? defaults[key]])))
  }
  ctx.effect(() => form.subscribe(sync))
  ctx.effect(() => () => {
    for (const timer of timers.values()) clearTimeout(timer)
    pending = {} // Invalidate replies from saves already in flight at unload.
  })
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
    if (key !== 'volume' && !key.endsWith('Volume')) return save()
    clearTimeout(timers.get(key))
    timers.set(key, setTimeout(save, 200))
  }
}

export function createPlayer(ctx, notice, focused = () => document.hasFocus()) {
  let audio, last
  const nextAlert = new Map()
  ctx.effect(() => () => audio?.close())
  return async function play(settings, preview = false, key = 'tone') {
    const volume = eventVolume(settings, key)
    const tone = settings[key] ?? defaults[key]
    if (tone === 'off' || volume === 0) return
    if (!preview && silenceReason(settings, key, undefined, focused)) return
    try {
      audio ??= new AudioContext()
      // Queue nothing while locked. A later gesture must never replay old alerts.
      if (preview && audio.state === 'suspended') await audio.resume()
      if (audio.state !== 'running') return notice('unlock')
      const now = audio.currentTime
      if (!preview && now < (nextAlert.get(key) ?? 0)) return
      if (last && now < last.end) last.gain.setTargetAtTime(0, now, 0.003)
      last = strike(audio, volume, tone)
      if (!preview) nextAlert.set(key, now + alertWindow)
      notice('')
    } catch {
      notice('failed')
    }
  }
}

// Each group of partials with the same delay forms one hit. Times are in seconds.
const alertWindow = 0.5
const sounds = {
  classic: { attack: 0.009, partials: [
    { hz: 880, level: 0.28, length: alertWindow },
    { hz: 2113, level: 0.055, length: 0.22 },
  ] },
  wood: { attack: 0.002, partials: [
    { hz: 725, level: 0.3, length: 0.16 },
    { hz: 1940, level: 0.083, length: 0.075 },
    { hz: 3230, level: 0.035, length: 0.035 },
    { delay: 0.18, hz: 490, level: 0.29, length: 0.22 },
    { delay: 0.18, hz: 1370, level: 0.072, length: 0.09 },
    { delay: 0.18, hz: 2590, level: 0.03, length: 0.04 },
  ] },
  drop: { attack: 0.005, partials: [
    { hz: 420, riseTo: 940, level: 0.265, length: 0.26 },
    { hz: 840, riseTo: 1880, level: 0.04, length: 0.12 },
    { delay: 0.21, hz: 610, riseTo: 1280, level: 0.21, length: 0.21 },
    { delay: 0.21, hz: 1220, riseTo: 2560, level: 0.03, length: 0.1 },
    { delay: 0.34, hz: 860, riseTo: 1650, level: 0.15, length: 0.16 },
    { delay: 0.34, hz: 1720, riseTo: 3300, level: 0.02, length: 0.085 },
  ] },
  wind: { attack: 0.012, partials: [
    { hz: 1174, level: 0.19, length: 0.49 },
    { hz: 2796, level: 0.03, length: 0.24 },
    { delay: 0.085, hz: 1976, level: 0.115, length: 0.41 },
    { delay: 0.085, hz: 4740, level: 0.015, length: 0.16 },
    { delay: 0.215, hz: 1480, level: 0.16, length: 0.28 },
    { delay: 0.215, hz: 3532, level: 0.022, length: 0.13 },
    { delay: 0.31, hz: 2349, level: 0.1, length: 0.19 },
    { delay: 0.31, hz: 5628, level: 0.01, length: 0.08 },
  ] },
}

export function strike(audio, volume, tone = defaults.tone) {
  if (tone.startsWith(clipPrefix)) return playClip(audio, volume, tone)
  const { attack, partials } = sounds[tone]
  const t = audio.currentTime
  // Scale both ends of the decay above 100% to preserve the original envelope.
  const tail = 0.00001 * Math.max(1, volume / 100)
  const output = audio.createGain()
  output.connect(audio.destination)
  for (const { hz, level, length, delay = 0, riseTo } of partials) {
    const start = t + delay
    const wave = audio.createOscillator()
    const gain = audio.createGain()
    wave.frequency.setValueAtTime(hz, start)
    if (riseTo) wave.frequency.exponentialRampToValueAtTime(riseTo, start + 0.075)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(level * volume / 100, start + attack)
    gain.gain.exponentialRampToValueAtTime(tail, start + length)
    wave.connect(gain).connect(output)
    wave.start(start)
    wave.stop(start + length)
  }
  return { gain: output.gain, end: t + alertWindow }
}
