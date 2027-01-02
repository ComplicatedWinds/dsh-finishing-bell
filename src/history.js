/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import { silenceReason } from './settings.js'

export const historyLimit = 20

// Keep only event metadata in this window. Resolve titles from the live list at render time.
export function createAlerts(snapshot, update, play, focused = () => document.hasFocus()) {
  let serial = 0
  function delay(id) {
    const s = snapshot()
    // Quiet or muted requests must not sound when their timer outlives the pause.
    const seconds = s.approvalDelay
    return { seconds, reason: seconds ? silenceReason(s, 'approvalTone', id) : '' }
  }
  function ring(key, entries) {
    const s = snapshot()
    const time = Date.now()
    const rows = entries.map(({ id, elapsed, reason }) => ({
      serial: ++serial, id, key, time, elapsed,
      reason: reason || silenceReason(s, key, id, focused),
    }))
    update({ recent: rows.concat(s.recent).slice(0, historyLimit) })
    if (rows.some(row => !row.reason)) return play(s, false, key)
  }
  return { delay, ring }
}

export function openSession(ctx, id) {
  if (!ctx.sessions.list.getSnapshot().byId[id]) return false
  const workspace = ctx.get('uiWorkspace')
  if (!workspace?.openSession) return false
  workspace.openSession(id)
  return true
}
