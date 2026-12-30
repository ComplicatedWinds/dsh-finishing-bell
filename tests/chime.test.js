/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { apply, Config, name } from '../src/host.js'
import { panelLayout } from '../src/panel.js'
import { bindSettings, createPlayer, watch } from '../src/reminder.js'
import { toneIds } from '../src/settings.js'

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

test('the sidebar panel opens above the bell, clamped to the viewport after resize', () => {
  const bell = { left: 110, top: 700, bottom: 728 }
  assert.deepEqual(panelLayout(bell, { innerWidth: 1024, innerHeight: 750 }, true),
    { left: '110px', width: '280px', bottom: '58px', maxHeight: '684px' })
  const short = { left: 2, top: 90, bottom: 118 }
  assert.deepEqual(panelLayout(short, { innerWidth: 248, innerHeight: 200 }, true),
    { left: '8px', width: '232px', bottom: '118px', maxHeight: '74px' })
})

test('the old settings header opens below the bell with room on the right', () => {
  const header = { left: 750, top: 12, bottom: 40 }
  assert.deepEqual(panelLayout(header, { innerWidth: 800, innerHeight: 480 }, false),
    { left: '512px', width: '280px', top: '48px', maxHeight: '424px' })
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
  const pitches = []
  const audio = {
    currentTime: 0, state: 'running',
    createOscillator: () => ({
      frequency: {
        setValueAtTime: hz => pitches.push(hz),
        exponentialRampToValueAtTime: hz => pitches.push(hz),
      },
      connect: node => node, start: time => starts.push(time), stop() {},
    }),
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
  return { play, audio, starts, fades, peaks, tails, pitches }
}

test('each sound has its own rhythm and pitch profile, shared by alerts and previews', async t => {
  const { play, audio, pitches, peaks, starts } = player(t)
  async function playOnce(tone, preview) {
    const time = audio.currentTime
    await play({ enabled: !preview, volume: 100, tone }, preview)
    audio.currentTime += 1
    const offsets = starts.splice(0).map(start => Math.round((start - time) * 1000))
    return { pitches: pitches.splice(0), peaks: peaks.splice(0), offsets }
  }
  const original = await playOnce(undefined, false)
  assert.deepEqual(original, { pitches: [880, 2113], peaks: [0.28, 0.055], offsets: [0, 0] })
  const rhythms = { classic: [0], wood: [0, 180], drop: [0, 210, 340], wind: [0, 85, 215, 310] }
  const heard = new Set()
  for (const tone of toneIds) {
    const alert = await playOnce(tone, false)
    if (tone === 'classic') assert.deepEqual(alert, original)
    assert.deepEqual([...new Set(alert.offsets)], rhythms[tone])
    assert.deepEqual(await playOnce(tone, true), alert)
    assert.ok(alert.peaks.length && alert.peaks.every(peak => peak > 0))
    heard.add(alert.pitches.join(','))
  }
  assert.equal(heard.size, Object.keys(rhythms).length)
})

test('200% doubles all partials of each sound for alerts and previews', async t => {
  const { play, audio, peaks, tails } = player(t)
  for (const tone of toneIds) {
    await play({ enabled: true, volume: 100, tone })
    const expectedPeaks = peaks.splice(0).map(n => 2 * n)
    const expectedTails = tails.splice(0).map(n => 2 * n)
    assert.ok(expectedPeaks.length > 0)
    assert.equal(expectedTails.length, expectedPeaks.length)
    for (const preview of [false, true]) {
      audio.currentTime += 0.5
      await play({ enabled: !preview, volume: 200, tone }, preview)
      assert.deepEqual(peaks.splice(0), expectedPeaks)
      assert.deepEqual(tails.splice(0), expectedTails)
    }
  }
})

test('the full alert window stays reserved across changes of rhythm', async t => {
  const { play, audio, starts, fades } = player(t)
  const auto = { enabled: true, volume: 100 }
  await play({ ...auto, tone: 'wood' })
  starts.length = 0
  audio.currentTime = 0.09
  await play({ ...auto, tone: 'drop' }, true)
  assert.deepEqual(fades, [[0, 0.09]])
  starts.length = 0
  audio.currentTime = 0.499
  await play({ ...auto, tone: 'wind' })
  assert.deepEqual(starts, [])
  audio.currentTime = 0.5
  await play(auto)
  assert.deepEqual(starts, [0.5, 0.5])
  assert.deepEqual(fades, [[0, 0.09], [0, 0.5]])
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
  assert.deepEqual(state, { enabled: true, volume: 100, tone: 'classic' })
  const { play, audio, peaks } = player(t)
  await play(state)
  audio.currentTime = 0.5
  await play(state, true)
  assert.deepEqual(peaks, [0.28, 0.055, 0.28, 0.055])
  publish({ enabled: false, volume: 50 })
  assert.deepEqual(state, { enabled: false, volume: 50, tone: 'classic' })
  publish({ volume: 0 })
  assert.deepEqual(state, { enabled: false, volume: 0, tone: 'classic' })
  publish({ volume: undefined })
  assert.deepEqual(state, { enabled: false, volume: 100, tone: 'classic' })
  assert.equal(writes.length, 0)
})

test('unloading cancels queued volume saves and ignores late replies from the old instance', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const disposers = [], writes = [], updates = [], listeners = new Set()
  const ctx = { effect(fn) { disposers.push(fn()) } }
  const form = {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    getSnapshot: () => ({ value: { volume: 138 } }),
    set: key => new Promise(resolve => writes.push({ key, resolve })),
  }
  const change = bindSettings(ctx, form, fields => updates.push(fields))
  assert.deepEqual(updates[0], { enabled: true, volume: 138, tone: 'classic' })
  const saving = change('tone', 'wind')
  change('volume', 90)
  for (const dispose of disposers) dispose()
  assert.equal(listeners.size, 0)
  updates.length = 0
  t.mock.timers.tick(200)
  assert.deepEqual(writes.map(w => w.key), ['tone'])
  writes[0].resolve(false)
  await saving
  assert.deepEqual(updates, [])
})

test('changing the sound cannot cancel a pending volume save or restore an older selection', async t => {
  const { change, state, writes, publish } = settings(t, { enabled: false, volume: 50, tone: 'wood' })
  assert.equal(state.tone, 'wood')
  change('volume', 135)
  const first = change('tone', 'drop')
  const last = change('tone', 'wind')
  assert.equal(state.tone, 'wind')
  assert.equal(writes.length, 2)
  t.mock.timers.tick(200)
  assert.deepEqual(writes.map(w => [w.key, w.next]), [['tone', 'drop'], ['tone', 'wind'], ['volume', 135]])
  publish({ tone: 'drop' })
  writes[0].resolve(true)
  await first
  assert.equal(state.tone, 'wind')
  assert.equal(state.volume, 135)
  writes[1].resolve(true)
  await last
  publish({ tone: 'wind', volume: 135 })
  writes[2].resolve(true)
  await new Promise(setImmediate)
  assert.deepEqual(state, { tone: 'wind', volume: 135, enabled: false, unsaved: false })
  publish({ tone: 'classic' })
  assert.equal(state.tone, 'classic')
})

test('a rejected sound selection restores the saved sound and reports the failure', async t => {
  const { change, state, writes } = settings(t, { tone: 'drop' })
  const saved = change('tone', 'wood')
  writes[0].resolve(false)
  await saved
  assert.equal(state.tone, 'drop')
  assert.equal(state.unsaved, true)
})

test('clients without a settings service can change the sound for this window', () => {
  const local = {}
  bindSettings({}, undefined, fields => Object.assign(local, fields))('tone', 'wind')
  assert.deepEqual(local, { tone: 'wind' })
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

test('legacy and live settings agree on the original sound, allowed sounds and 0 through 200% volume', async () => {
  let legacy
  await apply({
    inject(_, fn) { fn({ settings: { register(id, schema) { assert.equal(id, name); legacy = schema } } }) },
    sessionProjections: { register() {} },
  })
  for (const input of [{}, { enabled: false }, { volume: 0 }, { volume: 50 }, { volume: 100 }, { volume: 200 }, ...toneIds.map(tone => ({ tone }))]) {
    const live = Config(input)
    assert.deepEqual(legacy(input), { enabled: live.enabled.get(), volume: live.volume.get(), tone: live.tone.get() })
    assert.equal(live.volume.get(), input.volume ?? 100)
    assert.equal(live.tone.get(), input.tone ?? 'classic')
  }
  for (const volume of [-1, 201]) {
    assert.throws(() => Config({ volume }))
    assert.throws(() => legacy({ volume }))
  }
  assert.throws(() => Config({ tone: 'unknown' }), /tone/)
  assert.throws(() => legacy({ tone: 'unknown' }), /tone/)
  assert.deepEqual(legacy({}), { enabled: true, volume: 100, tone: 'classic' })
})
