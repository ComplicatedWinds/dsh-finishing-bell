/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { apply, Config, name } from '../src/host.js'
import { bindSettings, createPlayer, watch } from '../src/reminder.js'

let projection
await apply({ inject() {}, sessionProjections: { register(def) { projection = def } } })
const event = (type, data) => ({ type, data })
const start = turn => event('turn/start', { turn })
const end = (turn, kind = 'completed') => event('turn/end', { turn, reason: { kind } })
const fold = (events, header) => events.reduce(projection.apply, projection.init(header))

test('the npm package, host and bundle patch register the same plugin', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, name)
  assert.equal(pkg.main, pkg.exports['.'])
  const patch = read(pkg.dsh.bundle.patch)
  assert.equal(patch.match(/\bid:\s*(\S+)/)[1], name)
  assert.equal(patch.match(/\bname:\s*(\S+)/)[1], name)
})

test('both public projection formats expose the same completion signal', () => {
  const open = fold([start(1)])
  assert.equal(projection.apply(open, event('tool/result', {})), open)
  assert.deepEqual(projection.view(open), { turn: 1, completed: false })
  const state = projection.apply(open, end(1))
  const parsed = projection.stateSchema.parse(state)
  const signal = projection.wire.viewSchema.parse(projection.wire.view(parsed))
  assert.deepEqual(signal, { turn: 1, completed: true })
  assert.deepEqual(projection.schema.parse(projection.view(state)), signal)
})

test('aborted, interrupted, failed and child turns stay silent', () => {
  for (const kind of ['aborted', 'interrupted', 'error', 'blocked', 'max-tokens', 'forked']) {
    assert.equal(projection.view(fold([start(1), end(1, kind)])), null)
  }
  assert.equal(projection.view(fold([start(1), end(1)], { origin: 'subagent' })), null)
})

test('automatic goals signal only after the goal stops and the turn ends normally', () => {
  const goal = phase => event('goal/change', { goal: { phase } })
  const ongoing = [start(1), goal('active'), end(1)]
  assert.equal(projection.view(fold(ongoing)), null)
  const finishing = [...ongoing, start(2), goal('completed')]
  assert.equal(projection.view(fold(finishing)).completed, false)
  assert.equal(projection.view(fold([...finishing, end(2)])).completed, true)
})

// Exercise the public snapshot subscription independently of the sidebar component.
function feed(legacy = false) {
  let snapshot = { phase: 'pending', ids: [], byId: {} }
  let listener, reset, rings = 0
  const disposers = []
  const list = {
    getSnapshot: () => snapshot,
    subscribe(fn) { listener = fn; return () => { listener = undefined } },
  }
  watch({
    sessions: { list },
    get: () => legacy ? undefined : { generation: { subscribe(fn) { reset = fn; return () => {} } } },
    on(event, fn) { assert.equal(event, 'connection/reset'); reset = fn },
    effect(fn) { disposers.push(fn()) },
  }, () => rings++)
  return {
    reset, dispose: () => disposers.forEach(fn => fn()),
    send(byId) {
      snapshot = { phase: 'ready', ids: Object.keys(byId), byId }
      listener?.()
      return rings
    },
  }
}
const row = (turn, completed, origin) => ({ origin, projectionValues: { [projection.key]: { turn, completed } } })

test('history, switching sessions and duplicate snapshots do not ring, live background turns do', () => {
  const f = feed()
  assert.equal(f.send({ a: row(1, true) }), 0)
  assert.equal(f.send({ b: row(2, false), a: row(1, true) }), 0)
  assert.equal(f.send({ a: row(1, true), b: row(2, true) }), 1)
  assert.equal(f.send({ b: row(2, true), a: row(1, true) }), 1)
  assert.equal(f.send({ a: row(2, false), b: row(3, false) }), 1)
  assert.equal(f.send({ a: row(2, true), b: row(3, true) }), 2)
  f.dispose()
  f.send({ a: row(3, false) })
  assert.equal(f.send({ a: row(3, true) }), 2)
})

test('neither connection API replays a completion, a different turn or a child', () => {
  for (const legacy of [true, false]) {
    const f = feed(legacy)
    f.send({ a: row(1, false) })
    f.reset()
    assert.equal(f.send({ a: row(1, true) }), 0)
    f.send({ a: row(2, false), b: row(1, false, 'subagent') })
    assert.equal(f.send({ a: row(3, true), b: row(1, true, 'subagent') }), 0)
    f.send({ a: row(4, false) })
    assert.equal(f.send({ a: row(4, true) }), 1)
    f.dispose()
  }
})

test('muting and zero volume need no audio device, even with a zero-volume preview', async () => {
  let dispose
  const notices = []
  const play = createPlayer({ effect(fn) { dispose = fn() } }, message => notices.push(message))
  await play({ enabled: false, volume: 100 })
  await play({ enabled: true, volume: 0 })
  await play({ enabled: true, volume: 0 }, true)
  assert.deepEqual(notices, [])
  await dispose()
})

function player(t) {
  const starts = [], fades = [], peaks = [], tails = []
  const audio = {
    currentTime: 0, state: 'running',
    createOscillator: () => ({ frequency: {}, connect: node => node, start: time => starts.push(time), stop() {} }),
    createGain: () => ({ connect() {}, gain: {
      setValueAtTime() {}, exponentialRampToValueAtTime: tail => tails.push(tail),
      linearRampToValueAtTime: peak => peaks.push(peak),
      setTargetAtTime: (target, time) => fades.push([target, time]),
    } }),
    close() {},
  }
  const original = globalThis.AudioContext
  globalThis.AudioContext = function () { return audio }
  t.after(() => { if (original) globalThis.AudioContext = original; else delete globalThis.AudioContext })
  const play = createPlayer({ effect(fn) { t.after(fn()) } }, message => assert.equal(message, ''))
  return { play, audio, starts, fades, peaks, tails }
}

test('200% doubles both partials throughout the bell for alerts and previews', async t => {
  const { play, audio, peaks, tails } = player(t)
  await play({ enabled: true, volume: 100 })
  audio.currentTime = 0.5
  await play({ enabled: true, volume: 200 })
  audio.currentTime = 1
  await play({ enabled: false, volume: 200 }, true)
  for (const values of [peaks, tails]) {
    assert.equal(values.length, 6)
    const doubled = values.slice(0, 2).map(n => 2 * n)
    assert.deepEqual(values.slice(2, 4), doubled)
    assert.deepEqual(values.slice(4), doubled)
  }
})

test('separate completion updates share one half-second chime, previews replace it immediately', async t => {
  const { play, audio, starts, fades, peaks } = player(t)
  const auto = { enabled: true, volume: 100 }
  await play(auto)
  audio.currentTime = 0.1
  await play(auto)
  assert.deepEqual(starts, [0, 0]) // Each bell has two partials.
  await play({ enabled: false, volume: 25 }, true)
  audio.currentTime = 0.2
  await play({ enabled: false, volume: 75 }, true)
  assert.deepEqual(fades, [[0, 0.1], [0, 0.2]])
  assert.ok(peaks[4] > peaks[2])
  audio.currentTime = 0.499
  await play(auto)
  audio.currentTime = 0.5
  await play(auto)
  assert.deepEqual(starts, [0, 0, 0.1, 0.1, 0.2, 0.2, 0.5, 0.5])
})

function settings(t, value = { enabled: true, volume: 100 }) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const state = {}, writes = []
  let sync
  const form = {
    subscribe(fn) { sync = fn; return () => {} },
    getSnapshot: () => ({ value }),
    set: (key, next) => new Promise(resolve => writes.push({ key, next, resolve })),
  }
  const change = bindSettings({ effect(fn) { t.after(fn()) } }, form, fields => Object.assign(state, fields))
  return { change, state, writes, publish(fields) { Object.assign(value, fields); sync() } }
}

test('missing settings use 100% for alerts and previews without overwriting saved preferences', async t => {
  const { state, publish, writes } = settings(t, {})
  assert.deepEqual(state, { enabled: true, volume: 100 })
  const { play, audio, peaks } = player(t)
  await play(state)
  audio.currentTime = 0.5
  await play(state, true)
  assert.deepEqual(peaks, [0.28, 0.055, 0.28, 0.055])
  publish({ enabled: false, volume: 50 })
  assert.deepEqual(state, { enabled: false, volume: 50 })
  publish({ volume: 0 })
  assert.deepEqual(state, { enabled: false, volume: 0 })
  publish({ volume: undefined })
  assert.deepEqual(state, { enabled: false, volume: 100 })
  assert.equal(writes.length, 0)
})

test('volume keeps the last drag through debounce and in-flight saves, then follows external changes', async t => {
  const { change, state, writes, publish } = settings(t)
  for (let i = 1; i <= 10; i++) change('volume', i)
  t.mock.timers.tick(200)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].next, 10)
  change('volume', 0)
  t.mock.timers.tick(200)
  publish({ volume: 10, enabled: false })
  writes[0].resolve(false)
  await new Promise(setImmediate)
  assert.equal(state.volume, 0)
  assert.equal(state.enabled, false)
  assert.ok(!state.unsaved)
  writes[1].resolve() // Legacy settings resolve without a boolean.
  await new Promise(setImmediate)
  publish({ volume: 80 })
  assert.equal(state.volume, 80)
})

test('a rejected toggle restores the saved setting and a successful retry clears the warning', async t => {
  const { change, state, writes, publish } = settings(t)
  change('enabled', false)
  publish({ enabled: true })
  assert.equal(state.enabled, false)
  writes[0].resolve(false)
  await new Promise(setImmediate)
  assert.equal(state.enabled, true)
  assert.equal(state.unsaved, true)
  change('enabled', false)
  publish({ enabled: false })
  writes[1].resolve(true)
  await new Promise(setImmediate)
  assert.equal(state.enabled, false)
  assert.equal(state.unsaved, false)
})

test('legacy and live settings default to 100% and accept 0 through 200%', async () => {
  let legacy
  await apply({
    inject(_, fn) { fn({ settings: { register(id, schema) { assert.equal(id, name); legacy = schema } } }) },
    sessionProjections: { register() {} },
  })
  for (const input of [{}, { enabled: false }, { volume: 0 }, { volume: 50 }, { volume: 100 }, { volume: 200 }]) {
    const live = Config(input)
    assert.deepEqual(legacy(input), { enabled: live.enabled.get(), volume: live.volume.get() })
    assert.equal(live.volume.get(), input.volume ?? 100)
  }
  for (const volume of [-1, 201]) {
    assert.throws(() => Config({ volume }))
    assert.throws(() => legacy({ volume }))
  }
  assert.deepEqual(legacy({}), { enabled: true, volume: 100 })
})
