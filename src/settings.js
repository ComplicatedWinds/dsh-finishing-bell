/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
// Keep the original tone key so upgrades preserve the selected completion sound.
export const defaults = {
  enabled: true, volume: 100, tone: 'classic', approvalTone: 'drop', errorTone: 'wood',
  backgroundOnly: false, approvalDelay: 0,
  toneMuted: false, approvalToneMuted: false, errorToneMuted: false,
  toneVolume: 100, approvalToneVolume: 100, errorToneVolume: 100, mutedSessions: [],
  minSeconds: 0, quietUntil: 0, quietScope: 'all',
}
export const thresholds = [0, 5, 10, 15, 30, 60, 120, 300]
export const scopes = ['all', 'exceptErrors', 'completionOnly']
export const delays = [0, 5, 15]
export const maxVolume = 200
export const toneIds = ['classic', 'wood', 'drop', 'wind']
export const alerts = ['tone', 'approvalTone', 'errorTone']
export const sampleRate = 16000
export const clipSeconds = 3
export const maxFileMB = 4
export const clipPrefix = 'pcm:'
export const maxClipLength = clipPrefix.length + sampleRate * clipSeconds * 8 / 3

// In 0.1.3, 'off' replaced the original sound. Only restore it on explicit opt-in.
export function isMuted(settings, key) {
  return settings[key] === 'off' || !!settings[key + 'Muted']
}

export function eventVolume(settings, key) {
  return Math.min(maxVolume, settings.volume * (settings[key + 'Volume'] ?? 100) / 100)
}

export function toggleSession(ids, id) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]
}

export function silenceReason(s, key, id, focused) {
  if (s.mutedSessions?.includes(id)) return 'sessionMuted'
  if (isQuiet(s, key)) return 'quiet'
  if (!s.enabled || isMuted(s, key) || !eventVolume(s, key)) return 'off'
  if (s.backgroundOnly && focused?.()) return 'foreground'
  return ''
}

export function toggleSound(settings, key, change) {
  if (settings[key] === 'off') return change(key, defaults[key])
  change(key + 'Muted', !settings[key + 'Muted'])
}

export function isQuiet(settings, key, now = Date.now()) {
  if ((settings.quietUntil ?? 0) <= now) return false
  if (settings.quietScope === 'completionOnly') return key === 'tone'
  if (settings.quietScope === 'exceptErrors') return key !== 'errorTone'
  return true
}

// Update only at minute boundaries and for one minute after natural expiry.
export function quietStatus(until, now = Date.now()) {
  const remaining = Math.max(0, Math.ceil((until - now) / 60000))
  const ended = until > 0 && !remaining && now < until + 60000
  const next = remaining || ended ? until + (1 - remaining) * 60000 : 0
  return { remaining, ended, next }
}

// The deadline is shared with other windows. Never overwrite a newer pause on expiry.
export function watchDeadline(subscribe, snapshot, refresh) {
  let timer, deadline
  function check() {
    const remaining = deadline - Date.now()
    if (remaining > 0) timer = setTimeout(check, Math.min(remaining, 86400000))
    else refresh()
  }
  function schedule() {
    if (deadline === snapshot().quietUntil) return
    clearTimeout(timer)
    deadline = snapshot().quietUntil
    if (deadline > Date.now()) check()
  }
  schedule()
  const stop = subscribe(schedule)
  return () => { stop(); clearTimeout(timer) }
}

export function restoreDefaults(state, change) {
  for (const [key, value] of Object.entries(defaults)) {
    if (key === 'mutedSessions' && !state[key]?.length) continue
    if (state[key] !== value) change(key, value)
  }
}
