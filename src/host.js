/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import Schema from '@deepseek-ai/schemastery'
import * as z from 'zod/mini'
import { alerts, defaults, delays, maxClipLength, maxVolume, scopes, thresholds, toneIds } from './settings.js'

export const name = 'dsh-finishing-bell'
export const inject = ['sessionProjections']

const enabled = Schema.boolean().default(defaults.enabled)
const volume = Schema.number().min(0).max(maxVolume).default(defaults.volume)
// Three signed 16-bit samples make eight base64 characters, without padding.
const clip = Schema.string().max(maxClipLength).pattern(/^pcm:(?:[A-Za-z0-9+/]{8})+$/)
const fields = {
  enabled, volume,
  mutedSessions: Schema.array(Schema.string().min(1).max(256)).default([]),
  backgroundOnly: Schema.boolean().default(defaults.backgroundOnly),
  approvalDelay: Schema.union(delays).default(defaults.approvalDelay),
  minSeconds: Schema.union(thresholds).default(defaults.minSeconds),
  quietScope: Schema.union(scopes).default(defaults.quietScope),
  quietUntil: Schema.number().min(0).max(8640000000000000).default(defaults.quietUntil),
}
for (const key of alerts) {
  fields[key] = Schema.union([...toneIds, 'off', clip]).default(defaults[key])
  fields[key + 'Muted'] = Schema.boolean().default(defaults[key + 'Muted'])
  fields[key + 'Volume'] = Schema.number().min(0).max(maxVolume).default(defaults[key + 'Volume'])
}
export const Config = Schema.object(Object.fromEntries(Object.entries(fields).map(([k, field]) => [k, field.volatile()])))

// A client must observe the open turn first. Restoring a closed turn is silent.
const signal = z.nullable(z.object({
  turn: z.number(), completed: z.boolean(), error: z.optional(z.boolean()), time: z.optional(z.number()),
}))
const view = state => state.signal

const completion = {
  key: 'finishingBell',
  stateVersion: 3,
  stateSchema: z.object({ child: z.boolean(), activeGoal: z.boolean(), signal }),
  init(header) {
    return { child: header?.origin === 'subagent', activeGoal: false, signal: null }
  },
  apply(state, { type, data, time }) {
    if (state.child) return state
    switch (type) {
      case 'goal/change':
        return { ...state, activeGoal: data.goal?.phase === 'active' }
      case 'turn/start':
        return { ...state, signal: { turn: data.turn, completed: false, time } }
      case 'turn/end':
        if (data.reason.kind === 'error') return { ...state, signal: { turn: data.turn, completed: false, error: true } }
        return { ...state, signal: data.reason.kind === 'completed' && !state.activeGoal
          ? { turn: data.turn, completed: true, time } : null }
      default:
        return state
    }
  },
  wire: { viewSchema: signal, view },
  // Before 0.1.1 the same public projection used top-level schema and view.
  schema: signal, view,
}

export async function apply(ctx) {
  ctx.inject(['settings'], child => {
    const { settings } = child
    if (settings.configure) {
      child.effect(() => settings.configure({ auto: false }, ctx.fiber))
    } else {
      settings.register(name, Schema.object(fields))
    }
  })
  await ctx.sessionProjections.register(completion)
}
