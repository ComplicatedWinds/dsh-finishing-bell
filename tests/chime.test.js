/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { apply, Config, name } from '../src/host.js'
import { openPreferences, panelLayout } from '../src/panel.js'
import { createAlerts, historyLimit, openSession } from '../src/history.js'
import { bindSettings, createPlayer, watch, watchApprovals } from '../src/reminder.js'
import { alerts, defaults, eventVolume, isMuted, isQuiet, maxClipLength, quietStatus, restoreDefaults,
  sampleRate, scopes, thresholds, toggleSession, toggleSound, toneIds, watchDeadline } from '../src/settings.js'
import { encodeClip, importClip, playClip } from '../src/clip.js'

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

test('published bundles contain no string-based code execution', () => {
  for (const file of ['index.js', 'client.js']) {
    const code = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    assert.doesNotMatch(code, /\b(?:eval|Function)\s*\(/, file)
  }
})

test('bundled settings accept saved values and reject invalid audio', async () => {
  const { Config: bundled } = await import('../index.js')
  const saved = { volume: 138, enabled: false, tone: 'pcm:AAAAAAAA', mutedSessions: ['work'] }
  const output = bundled(saved)
  for (const [key, value] of Object.entries(saved)) assert.deepEqual(output[key].get(), value)
  assert.throws(() => bundled({ tone: 'pcm:BAD' }), /tone/)
})

test('More settings closes the popover before opening this bundle on supported clients', () => {
  const calls = []
  const ctx = {
    get(key) { assert.equal(key, 'pluginNavigation'); return { openBundle: id => calls.push(id) } },
    slots: { spec(key) { assert.equal(key, 'plugins.bundle.config'); return {} } },
  }
  assert.equal(openPreferences(ctx, name, () => calls.push('close')), true)
  assert.deepEqual(calls, ['close', 'dsh-finishing-bell'])
})

test('the panel stays open for inline settings without the bundle service or config slot', () => {
  const navigation = { openBundle: () => assert.fail('must not navigate') }
  for (const service of [undefined, {}, navigation]) {
    const ctx = { get: () => service, slots: { spec: () => undefined } }
    assert.equal(openPreferences(ctx, name, () => assert.fail('must not close')), false)
  }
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
  const open = fold([{ ...start(1), time: 1000 }])
  assert.equal(projection.apply(open, event('tool/result', {})), open)
  assert.deepEqual(projection.view(open), { turn: 1, completed: false, time: 1000 })
  const state = projection.apply(open, { ...end(1), time: 6000 })
  const parsed = projection.stateSchema.parse(state)
  const signal = projection.wire.viewSchema.parse(projection.wire.view(parsed))
  assert.deepEqual(signal, { turn: 1, completed: true, time: 6000 })
  assert.deepEqual(projection.schema.parse(projection.view(state)), signal)
})

test('aborted, interrupted, blocked and child turns stay silent', () => {
  for (const kind of ['aborted', 'interrupted', 'blocked', 'max-tokens', 'forked']) {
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
function feed(legacy = false, delay, minSeconds, notify) {
  let snapshot = { phase: 'pending', ids: [], byId: {} }
  let listener, reset, rings = 0
  const disposers = [], keys = []
  const list = {
    getSnapshot: () => snapshot,
    subscribe(fn) { listener = fn; return () => { listener = undefined } },
  }
  watch({
    sessions: { list },
    get: () => legacy ? undefined : { generation: { subscribe(fn) { reset = fn; return () => {} } } },
    on(event, fn) { assert.equal(event, 'connection/reset'); reset = fn },
    effect(fn) { disposers.push(fn()) },
  }, (key, entries) => { keys.push(key); rings++; notify?.(key, entries) }, delay, minSeconds)
  return {
    keys, reset, dispose: () => disposers.forEach(fn => fn()),
    send(byId) {
      snapshot = { phase: 'ready', ids: Object.keys(byId), byId }
      listener?.()
      return rings
    },
  }
}
const row = (turn, completed, origin) => ({ origin, projectionValues: { [projection.key]: { turn, completed } } })

test('host timestamps filter short completions per turn before coalescing, never errors', () => {
  const projected = (...events) => ({ projectionValues: { finishingBell: projection.view(fold(events)) } })
  const open = { ...start(1), time: 1000 }
  const done = ms => projected(open, { ...end(1), time: 1000 + ms })
  for (const seconds of thresholds) {
    const f = feed(false, undefined, () => seconds)
    const running = projected(open)
    const short = done(Math.max(0, seconds * 1000 - 1))
    f.send({ a: running })
    assert.equal(f.send({ a: short }), seconds ? 0 : 1)
    f.send({ a: running, b: running, c: running })
    f.send({ a: short, b: done(seconds * 1000), c: projected(open, { ...end(1, 'error'), time: 1001 }) })
    assert.deepEqual(f.keys.slice(-2), ['tone', 'errorTone'])
    f.dispose()
  }
  const f = feed(true, undefined, () => 30)
  f.send({ a: row(1, false) })
  assert.equal(f.send({ a: row(1, true) }), 1) // Older snapshots lack event times.
  f.dispose()
})

test('an immediate approval uses the current quiet scope and records the reason', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const { state, ring, delay, sounds } = history({ quietUntil: 2000 })
  const f = feed(true, delay, undefined, ring)
  f.send({ a: {} })
  f.send({ a: { pendingInteraction: 'approval' } })
  assert.equal(state.recent[0].reason, 'quiet')
  assert.deepEqual(sounds, [])
  state.quietScope = 'completionOnly'
  f.send({ a: {} })
  f.send({ a: { pendingInteraction: 'approval' } })
  assert.deepEqual(sounds, ['approvalTone'])
  f.dispose()
})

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

test('relisting a released session or restoring its cached result stays silent until a new live turn', () => {
  // DSH 0.4.1-alpha.2 keeps stored sessions listed on release, with or without cached projections.
  for (const released of [{ running: false }, { running: false, ...row(1, true) }]) {
    const f = feed()
    f.send({ a: row(1, false) })
    f.send({ a: row(1, true) })
    f.send({ a: released })
    f.send({ a: row(1, true) })
    assert.deepEqual(f.keys, ['tone'])
    f.send({ a: row(2, false) })
    f.send({ a: row(2, true) })
    assert.deepEqual(f.keys, ['tone', 'tone'])
    f.dispose()
  }
})

test('permanent removal discards an open turn without interrupting other sessions', () => {
  const notified = []
  const f = feed(false, undefined, undefined, (_, entries) => notified.push(...entries.map(entry => entry.id)))
  f.send({ a: row(1, false), b: row(1, false) })
  f.send({ b: row(1, false) })
  f.send({ a: row(1, true), b: row(1, true) })
  assert.deepEqual(notified, ['b'])
  f.dispose()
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

test('live errors have their own signal and never repeat on list refresh', () => {
  const failed = fold([start(9), end(9, 'error')])
  const signal = projection.wire.viewSchema.parse(projection.view(failed))
  assert.deepEqual(signal, { turn: 9, completed: false, error: true })
  assert.equal(projection.view(fold([start(9), end(9, 'error')], { origin: 'subagent' })), null)
  const f = feed()
  const error = { projectionValues: { finishingBell: signal } }
  f.send({ a: error })
  f.send({ a: row(9, false), b: row(1, false) })
  f.send({ a: error, b: row(1, true) })
  f.send({ a: { ...error }, b: row(1, true) })
  assert.deepEqual(f.keys, ['tone', 'errorTone'])
  f.dispose()
})

test('legacy approval delay ignores baseline, answered, disconnected and child requests', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const f = feed(true, history({ approvalDelay: 5 }).delay)
  const waiting = { pendingInteraction: 'approval' }
  f.send({ a: waiting })
  f.send({ a: { pendingInteraction: 'question' }, b: {} })
  f.send({ a: waiting, b: { ...waiting, origin: 'subagent' } })
  t.mock.timers.tick(4900)
  f.send({ a: {} })
  t.mock.timers.tick(5000)
  assert.deepEqual(f.keys, [])
  f.send({ a: waiting })
  f.send({ a: { ...waiting } })
  t.mock.timers.tick(5000)
  f.send({ a: {} })
  f.send({ a: waiting })
  f.reset()
  t.mock.timers.tick(5000)
  assert.deepEqual(f.keys, ['approvalTone'])
  f.dispose()
})

for (const api of ['pendingInteractions', 'sessionStatus']) {
  test(`${api} tracks distinct approvals and cancels delayed alerts on removal and unload`, t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const keys = [], cleanup = []
    const approval = key => ({ kind: 'approval', key })
    const { state, delay } = history()
    let snapshot, listener, reset
    function send(a, b) {
      snapshot = new Map()
      for (const [id, value] of Object.entries({ a, b })) {
        if (api === 'sessionStatus') snapshot.set(id, { pendingInteraction: value })
        else if (value) snapshot.set(id, value)
      }
      listener?.()
    }
    send(approval('existing'))
    watchApprovals({
      uiSession: { [api]: {
        getSnapshot: () => snapshot,
        subscribe(fn) { listener = fn; return () => { listener = undefined } },
      } },
      sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: { a: {}, b: { origin: 'subagent' } } }) } },
      get: () => undefined, on(_, fn) { reset = fn }, effect(fn) { cleanup.push(fn()) },
    }, key => keys.push(key), delay)
    send(approval('existing'), approval('child'))
    send({ kind: 'plan-review', key: 'one' })
    assert.deepEqual(keys, [])
    send(approval('one'))
    send(approval('one'))
    assert.deepEqual(keys, ['approvalTone'])
    state.approvalDelay = 15
    send(approval('two'))
    t.mock.timers.tick(14000)
    send(approval('three'))
    t.mock.timers.tick(14999)
    assert.equal(keys.length, 1)
    t.mock.timers.tick(1)
    assert.equal(keys.length, 2)
    send(approval('four'))
    send()
    t.mock.timers.tick(15000)
    send(approval('five'))
    send({ kind: 'question', key: 'five' })
    t.mock.timers.tick(15000)
    send(approval('six'))
    reset()
    t.mock.timers.tick(15000)
    send(approval('seven'))
    for (const dispose of cleanup) dispose()
    t.mock.timers.tick(15000)
    assert.equal(keys.length, 2)
  })
}

// Exercise the same split as the client: automatic alerts go through history, previews play directly.
function playback(ctx, notice, focused) {
  const play = createPlayer(ctx, notice)
  let state
  const { ring } = createAlerts(() => state, fields => Object.assign(state, fields), play, focused)
  return (settings, preview = false, key = 'tone') => {
    state = { ...defaults, recent: [], ...settings }
    return preview ? play(state, true, key) : ring(key, [{ id: 'main' }])
  }
}

test('muting and zero volume need no audio device, even with a zero-volume preview', async () => {
  let dispose
  const notices = []
  const play = playback({ effect(fn) { dispose = fn() } }, message => notices.push(message))
  await play({ enabled: false, volume: 100 })
  await play({ enabled: true, volume: 0 })
  await play({ enabled: true, volume: 0 }, true)
  assert.deepEqual(notices, [])
  await dispose()
})

function player(t, focused) {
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
  const play = playback({ effect(fn) { t.after(fn()) } }, message => assert.equal(message, ''), focused)
  return { play, audio, starts, fades, peaks, tails, pitches }
}

test('independent mute keeps selected clips and honours legacy off until re-enabled', () => {
  for (const key of alerts) {
    const state = { ...defaults, [key]: 'pcm:AAAAAAAA' }
    const change = (k, value) => { state[k] = value }
    toggleSound(state, key, change)
    assert.deepEqual(alerts.filter(k => isMuted(state, k)), [key])
    toggleSound(state, key, change)
    assert.deepEqual(state, { ...defaults, [key]: 'pcm:AAAAAAAA' })
    state[key] = 'off'
    assert.ok(isMuted(state, key))
    toggleSound(state, key, change)
    assert.deepEqual(state, defaults)
  }
})

test('quiet scopes honour the exact deadline and preserve permanent mute and preview', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const { play, pitches } = player(t)
  const s = { ...defaults, quietUntil: 2000, approvalToneMuted: true }
  for (const [quietScope, silent] of [['all', alerts], ['exceptErrors', ['tone', 'approvalTone']], ['completionOnly', ['tone']]]) {
    assert.deepEqual(alerts.filter(k => isQuiet({ ...s, quietScope }, k)), silent)
  }
  for (const key of alerts) await play(s, false, key)
  assert.deepEqual(pitches, [])
  await play(s, true, 'approvalTone')
  assert.equal(pitches.splice(0)[0], 420)
  t.mock.timers.tick(999)
  await play(s)
  assert.deepEqual(pitches, [])
  t.mock.timers.tick(1)
  await play(s, false, 'approvalTone')
  await play(s)
  assert.deepEqual(pitches, [880, 2113])
})

test('quiet timer resumes after reload, follows extensions and stops on cancellation or unload', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  let listener, refreshes = 0
  const state = { quietUntil: 2000 }
  const stop = watchDeadline(fn => { listener = fn; return () => { listener = undefined } }, () => state, () => refreshes++)
  t.mock.timers.tick(500)
  state.quietUntil = 3000
  listener()
  t.mock.timers.tick(1499)
  assert.equal(refreshes, 0)
  t.mock.timers.tick(1)
  assert.equal(refreshes, 1)
  assert.equal(state.quietUntil, 3000)
  for (const until of [4000, 0]) { state.quietUntil = until; listener() }
  t.mock.timers.tick(1000)
  state.quietUntil = 5000
  listener()
  stop()
  assert.equal(listener, undefined)
  t.mock.timers.tick(2000)
  assert.equal(refreshes, 1)
})

test('a single automatic alert checks focus once and previews never check it', async t => {
  let checks = 0
  const { play, pitches } = player(t, () => { checks++; return false })
  const settings = { backgroundOnly: true }
  await play(settings)
  assert.equal(checks, 1)
  assert.deepEqual(pitches.splice(0), [880, 2113])
  await play(settings, true)
  assert.equal(checks, 1)
  assert.deepEqual(pitches, [880, 2113])
})

test('background mode respects window focus, manual previews and individual mute', async t => {
  let focus = true
  const { play, pitches } = player(t, () => focus)
  const settings = { ...defaults, backgroundOnly: true, errorTone: 'off' }
  await play(settings)
  await play(settings, true, 'errorTone')
  assert.deepEqual(pitches, [])
  await play(settings, true)
  assert.deepEqual(pitches.splice(0), [880, 2113])
  focus = false
  await play(settings, false, 'approvalTone')
  assert.equal(pitches.splice(0)[0], 420)
  await play(settings, false, 'approvalTone')
  await play(settings, false, 'errorTone')
  assert.deepEqual(pitches, [])
  await play(defaults, false, 'errorTone')
  assert.equal(pitches[0], 725)
})

test('custom audio is bounded, mixed to mono and safe at maximum volume', async () => {
  assert.deepEqual(await importClip({ size: 4 * 1024 * 1024 + 1 }), { error: 'tooLarge' })
  const samples = new Float32Array(4 * sampleRate)
  const input = { length: samples.length, numberOfChannels: 2, getChannelData: () => samples }
  assert.deepEqual(encodeClip(input), { error: 'empty' })
  samples[100] = -0.5
  samples[200] = 0.25
  samples[3 * sampleRate] = 1
  const { tone } = encodeClip(input)
  assert.equal(tone.length, maxClipLength)
  assert.equal(Config({ tone }).tone.get(), tone)
  let data
  const audio = {
    currentTime: 2,
    createBuffer(channels, length, rate) {
      assert.equal(channels, 1)
      assert.equal(rate, sampleRate)
      data = new Float32Array(length)
      return { duration: length / rate, getChannelData: () => data }
    },
    createBufferSource: () => ({ connect: node => node, start: time => assert.equal(time, 2) }),
    createGain: () => ({ gain: {}, connect() {} }),
  }
  const { end, gain } = playClip(audio, 200, tone)
  assert.equal(end, 5)
  assert.equal(gain.value, 2)
  assert.ok(Math.abs(data[100] * 2 + 0.88) < 0.001)
  assert.ok(Math.abs(data[200] - 0.22) < 0.001)
})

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

test('restore resets custom clips, mute and policies, overriding a queued volume edit', async t => {
  const { state, change, writes, publish } = settings(t, {
    enabled: false, tone: 'pcm:AAAAAAAA', errorTone: 'off', approvalTone: 'wind',
    backgroundOnly: true, approvalDelay: 15,
    toneMuted: true, approvalToneMuted: true, errorToneMuted: true,
    toneVolume: 0, approvalToneVolume: 25, errorToneVolume: 200, mutedSessions: ['work'],
    minSeconds: 30, quietUntil: Date.now() + 60000, quietScope: 'exceptErrors',
  })
  change('volume', 180)
  restoreDefaults(state, change)
  assert.deepEqual(state, defaults)
  t.mock.timers.tick(200)
  assert.equal(writes.length, Object.keys(defaults).length)
  assert.deepEqual(Object.fromEntries(writes.map(({ key, next }) => [key, next])), defaults)
  publish(defaults)
  for (const write of writes) write.resolve(true)
  await new Promise(setImmediate)
  assert.deepEqual(state, { ...defaults, unsaved: false })
  restoreDefaults(state, change)
  t.mock.timers.tick(200)
  assert.equal(writes.length, Object.keys(defaults).length)
})

test('missing settings use 100% for alerts and previews without overwriting saved preferences', async t => {
  const { state, publish, writes } = settings(t, {})
  assert.deepEqual(state, defaults)
  const { play, audio, peaks } = player(t)
  await play(state)
  audio.currentTime = 0.5
  await play(state, true)
  assert.deepEqual(peaks, [0.28, 0.055, 0.28, 0.055])
  publish({ enabled: false, volume: 50 })
  assert.deepEqual(state, { ...defaults, enabled: false, volume: 50 })
  publish({ volume: 0 })
  assert.deepEqual(state, { ...defaults, enabled: false, volume: 0 })
  publish({ volume: undefined })
  assert.deepEqual(state, { ...defaults, enabled: false })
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
  assert.deepEqual(updates[0], { ...defaults, volume: 138 })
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
  assert.deepEqual(state, { ...defaults, tone: 'wind', volume: 135, enabled: false, unsaved: false })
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
    assert.deepEqual(legacy(input), Object.fromEntries(Object.entries(live).map(([key, field]) => [key, field.get()])))
    assert.equal(live.volume.get(), input.volume ?? 100)
    assert.equal(live.tone.get(), input.tone ?? 'classic')
  }
  for (const volume of [-1, 201]) {
    assert.throws(() => Config({ volume }))
    assert.throws(() => legacy({ volume }))
  }
  assert.throws(() => Config({ tone: 'unknown' }), /tone/)
  assert.throws(() => legacy({ tone: 'unknown' }), /tone/)
  assert.deepEqual(legacy({}), defaults)
  assert.deepEqual(legacy({ volume: 138, tone: 'wind' }), { ...defaults, volume: 138, tone: 'wind' })
  for (const key of alerts) {
    for (const n of [0, 75, 200]) {
      const field = key + 'Volume'
      assert.equal(legacy({ [field]: n })[field], n)
      assert.equal(Config({ [field]: n })[field].get(), n)
    }
    for (const value of [...toneIds, 'off', 'pcm:AAAAAAAA']) {
      assert.equal(legacy({ [key]: value })[key], value)
      assert.equal(Config({ [key]: value })[key].get(), value)
    }
    for (const value of ['pcm:BAD', 'https://example.org/test.wav', 'pcm:' + 'A'.repeat(maxClipLength + 4)]) {
      assert.throws(() => Config({ [key]: value }))
      assert.throws(() => legacy({ [key]: value }))
    }
  }
  assert.throws(() => Config({ approvalDelay: -1 }))
  for (const quietScope of scopes) {
    const prefs = { quietScope, quietUntil: 1800000000000, minSeconds: 15, toneMuted: true }
    assert.deepEqual(legacy(prefs), { ...defaults, ...prefs })
    for (const [key, value] of Object.entries(prefs)) assert.equal(Config(prefs)[key].get(), value)
  }
  assert.deepEqual(Config({ mutedSessions: ['work'] }).mutedSessions.get(), ['work'])
  assert.deepEqual(legacy({ mutedSessions: ['work'] }).mutedSessions, ['work'])
  for (const invalid of [{ quietUntil: -1 }, { quietScope: 'invalid' }, { minSeconds: 13 },
    { toneVolume: 201 }, { errorToneVolume: -1 }, { mutedSessions: [3] }, { mutedSessions: [''] }]) {
    assert.throws(() => Config(invalid))
    assert.throws(() => legacy(invalid))
  }
})

function history(initial = {}) {
  const state = { ...defaults, recent: [], ...initial }
  const sounds = []
  const { ring, delay } = createAlerts(() => state, fields => Object.assign(state, fields),
    (_, preview, key) => sounds.push(key), () => true)
  return { state, sounds, ring, delay }
}

test('simultaneous main sessions retain individual records but play once for audible sessions', () => {
  const { state, sounds, ring } = history({ mutedSessions: ['a'] })
  const f = feed(false, undefined, undefined, ring)
  const timed = (done, time) => ({ title: 'private', projectionValues: { finishingBell: { completed: done, turn: 1, time } } })
  f.send({ a: timed(false, 100), b: timed(false, 200) })
  f.send({ a: timed(true, 1800), b: timed(true, 5200) })
  assert.deepEqual(sounds, ['tone'])
  assert.deepEqual(state.recent.map(r => [r.id, r.elapsed, r.reason]), [['a', 1700, 'sessionMuted'], ['b', 5000, '']])
  assert.ok(!JSON.stringify(state.recent).includes('private'))
  ring('errorTone', [{ id: 'a' }])
  assert.deepEqual(sounds, ['tone'])
  state.recent = []
  assert.deepEqual(state.mutedSessions, ['a'])
  state.mutedSessions = toggleSession(state.mutedSessions, 'a')
  ring('errorTone', [{ id: 'a' }])
  assert.deepEqual(sounds, ['tone', 'errorTone'])
  f.dispose()
})

test('records are bounded, newest first and independent of other windows', () => {
  const { state, ring, sounds } = history({ backgroundOnly: true })
  for (let i = 0; i <= historyLimit; i++) ring('tone', [{ id: String(i) }])
  assert.equal(state.recent.length, 20)
  assert.equal(state.recent[0].id, '20')
  assert.equal(state.recent.at(-1).id, '1')
  assert.equal(state.recent[0].reason, 'foreground')
  assert.deepEqual(sounds, [])
  assert.deepEqual(history().state.recent, [])
})

test('delayed approvals observe session mute and quiet scope at receipt and at expiry', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  const { state, ring, delay, sounds } = history({ approvalDelay: 5, quietUntil: 4000 })
  const f = feed(true, delay, undefined, ring)
  const waiting = { pendingInteraction: 'approval' }
  f.send({ a: {} }); f.send({ a: waiting })
  t.mock.timers.tick(5000)
  assert.equal(state.recent[0].reason, 'quiet')
  f.send({ a: {} }); f.send({ a: waiting })
  state.mutedSessions = toggleSession([], 'a')
  t.mock.timers.tick(5000)
  assert.equal(state.recent[0].reason, 'sessionMuted')
  assert.deepEqual(sounds, [])
  state.quietScope = 'completionOnly'; state.quietUntil = 30000
  ring('errorTone', [{ id: 'b' }])
  assert.deepEqual(sounds, ['errorTone'])
  f.dispose()
})

test('quiet status updates on minute boundaries and clears one minute after natural expiry', () => {
  const end = 180000
  assert.deepEqual(quietStatus(end, 119999), { remaining: 2, ended: false, next: 120000 })
  assert.deepEqual(quietStatus(end, 120000), { remaining: 1, ended: false, next: end })
  assert.deepEqual(quietStatus(end, end), { remaining: 0, ended: true, next: 240000 })
  assert.deepEqual(quietStatus(end, 240000), { remaining: 0, ended: false, next: 0 })
  assert.deepEqual(quietStatus(0, 1000), { remaining: 0, ended: false, next: 0 })
})

test('session navigation uses only known ids and the official workspace service', () => {
  const opened = []
  const ctx = { sessions: { list: { getSnapshot: () => ({ byId: { live: {} } }) } },
    get: name => name === 'uiWorkspace' ? { openSession: id => opened.push(id) } : undefined }
  assert.equal(openSession(ctx, 'live'), true)
  assert.equal(openSession(ctx, 'gone'), false)
  assert.equal(openSession({ ...ctx, get: () => undefined }, 'live'), false)
  assert.deepEqual(opened, ['live'])
})

test('event and master volume edits debounce separately and preserve zero', t => {
  const { change, state, writes } = settings(t)
  change('volume', 150); change('toneVolume', 10); change('toneVolume', 50)
  change('approvalToneVolume', 0); change('errorToneVolume', 200)
  assert.deepEqual(alerts.map(k => eventVolume(state, k)), [75, 0, 200])
  t.mock.timers.tick(200)
  assert.equal(writes.length, 4)
  assert.deepEqual(Object.fromEntries(writes.map(w => [w.key, w.next])),
    { volume: 150, toneVolume: 50, approvalToneVolume: 0, errorToneVolume: 200 })
})

test('preview and automatic playback use the same event-specific gain', async t => {
  const { play, peaks } = player(t)
  const s = { ...defaults, volume: 150, toneVolume: 50, approvalToneVolume: 0 }
  await play(s); await play(s, true); await play(s, true, 'approvalTone')
  assert.deepEqual(peaks.slice(0, 2), peaks.slice(2))
  assert.ok(Math.abs(peaks[0] - 0.21) < 1e-6)
})
