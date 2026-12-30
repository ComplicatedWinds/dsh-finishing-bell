/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
// Keep the original tone key so upgrades preserve the selected completion sound.
export const defaults = {
  enabled: true, volume: 100, tone: 'classic', approvalTone: 'drop', errorTone: 'wood',
  backgroundOnly: false, approvalDelay: 0,
}
export const delays = [0, 5, 15]
export const maxVolume = 200
export const toneIds = ['classic', 'wood', 'drop', 'wind']
export const alerts = ['tone', 'approvalTone', 'errorTone']
export const sampleRate = 16000
export const clipSeconds = 3
export const maxFileMB = 4
export const clipPrefix = 'pcm:'
export const maxClipLength = clipPrefix.length + sampleRate * clipSeconds * 8 / 3

export function restoreDefaults(state, change) {
  for (const [key, value] of Object.entries(defaults)) {
    if (state[key] !== value) change(key, value)
  }
}
