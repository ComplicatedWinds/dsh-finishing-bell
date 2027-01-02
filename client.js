(() => {
  // src/settings.js
  var defaults = {
    enabled: true,
    volume: 100,
    tone: "classic",
    approvalTone: "drop",
    errorTone: "wood",
    backgroundOnly: false,
    approvalDelay: 0,
    toneMuted: false,
    approvalToneMuted: false,
    errorToneMuted: false,
    toneVolume: 100,
    approvalToneVolume: 100,
    errorToneVolume: 100,
    mutedSessions: [],
    minSeconds: 0,
    quietUntil: 0,
    quietScope: "all"
  };
  var thresholds = [0, 5, 10, 15, 30, 60, 120, 300];
  var scopes = ["all", "exceptErrors", "completionOnly"];
  var delays = [0, 5, 15];
  var maxVolume = 200;
  var toneIds = ["classic", "wood", "drop", "wind"];
  var alerts = ["tone", "approvalTone", "errorTone"];
  var sampleRate = 16e3;
  var clipSeconds = 3;
  var maxFileMB = 4;
  var clipPrefix = "pcm:";
  var maxClipLength = clipPrefix.length + sampleRate * clipSeconds * 8 / 3;
  function isMuted(settings, key) {
    return settings[key] === "off" || !!settings[key + "Muted"];
  }
  function eventVolume(settings, key) {
    return Math.min(maxVolume, settings.volume * (settings[key + "Volume"] ?? 100) / 100);
  }
  function toggleSession(ids, id2) {
    return ids.includes(id2) ? ids.filter((item) => item !== id2) : [...ids, id2];
  }
  function silenceReason(s, key, id2, focused) {
    if (s.mutedSessions?.includes(id2)) return "sessionMuted";
    if (isQuiet(s, key)) return "quiet";
    if (!s.enabled || isMuted(s, key) || !eventVolume(s, key)) return "off";
    if (s.backgroundOnly && focused?.()) return "foreground";
    return "";
  }
  function toggleSound(settings, key, change) {
    if (settings[key] === "off") return change(key, defaults[key]);
    change(key + "Muted", !settings[key + "Muted"]);
  }
  function isQuiet(settings, key, now = Date.now()) {
    if ((settings.quietUntil ?? 0) <= now) return false;
    if (settings.quietScope === "completionOnly") return key === "tone";
    if (settings.quietScope === "exceptErrors") return key !== "errorTone";
    return true;
  }
  function quietStatus(until, now = Date.now()) {
    const remaining = Math.max(0, Math.ceil((until - now) / 6e4));
    const ended = until > 0 && !remaining && now < until + 6e4;
    const next = remaining || ended ? until + (1 - remaining) * 6e4 : 0;
    return { remaining, ended, next };
  }
  function watchDeadline(subscribe, snapshot, refresh) {
    let timer, deadline;
    function check() {
      const remaining = deadline - Date.now();
      if (remaining > 0) timer = setTimeout(check, Math.min(remaining, 864e5));
      else refresh();
    }
    function schedule() {
      if (deadline === snapshot().quietUntil) return;
      clearTimeout(timer);
      deadline = snapshot().quietUntil;
      if (deadline > Date.now()) check();
    }
    schedule();
    const stop = subscribe(schedule);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }
  function restoreDefaults(state, change) {
    for (const [key, value] of Object.entries(defaults)) {
      if (key === "mutedSessions" && !state[key]?.length) continue;
      if (state[key] !== value) change(key, value);
    }
  }

  // src/clip.js
  async function importClip(file) {
    if (file.size > maxFileMB * 1024 * 1024) return { error: "tooLarge" };
    try {
      const decoder = new OfflineAudioContext(1, 1, sampleRate);
      const audio = await decoder.decodeAudioData(await file.arrayBuffer());
      return encodeClip(audio);
    } catch {
      return { error: "invalid" };
    }
  }
  function encodeClip(audio) {
    const n = Math.min(audio.length, sampleRate * clipSeconds);
    const samples = new Float32Array(n);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const channel = audio.getChannelData(c);
      for (let i = 0; i < n; i++) samples[i] += channel[i] / audio.numberOfChannels;
    }
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    if (!peak) return { error: "empty" };
    const scale = 0.44 * 32767 / peak;
    const bytes = new DataView(new ArrayBuffer(Math.ceil(n / 3) * 6));
    for (let i = 0; i < n; i++) {
      const fade = Math.min(1, (i + 1) / 32, (n - i) / 160);
      bytes.setInt16(i * 2, Math.round(samples[i] * scale * fade), true);
    }
    let raw = "";
    for (let i = 0; i < bytes.byteLength; i += 8192) {
      raw += String.fromCharCode(...new Uint8Array(bytes.buffer, i, Math.min(8192, bytes.byteLength - i)));
    }
    return { tone: clipPrefix + btoa(raw) };
  }
  function playClip(audio, volume, tone) {
    const raw = atob(tone.slice(clipPrefix.length));
    const buffer = audio.createBuffer(1, raw.length / 2, sampleRate);
    const samples = buffer.getChannelData(0);
    const bytes = new DataView(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer);
    for (let i = 0; i < samples.length; i++) samples[i] = bytes.getInt16(i * 2, true) / 32768;
    const source = audio.createBufferSource();
    const output = audio.createGain();
    source.buffer = buffer;
    output.gain.value = volume / 100;
    source.connect(output).connect(audio.destination);
    const start = audio.currentTime;
    source.start(start);
    return { gain: output.gain, end: start + buffer.duration };
  }

  // src/reminder.js
  function approvalTimers(ctx, ring, delay) {
    const timers = /* @__PURE__ */ new Map();
    function clear() {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    }
    ctx.effect(() => clear);
    function changed(id2, waiting) {
      clearTimeout(timers.get(id2));
      timers.delete(id2);
      if (!waiting) return;
      const policy = delay(id2);
      if (policy === null) return;
      const seconds = policy.seconds ?? policy;
      const notify = () => ring("approvalTone", [{ id: id2, reason: policy.reason }]);
      if (!seconds) return notify();
      timers.set(id2, setTimeout(() => {
        timers.delete(id2);
        notify();
      }, seconds * 1e3));
    }
    function cancelMissing(hasRequest) {
      for (const id2 of timers.keys()) if (!hasRequest(id2)) changed(id2, false);
    }
    return { changed, clear, cancelMissing };
  }
  function watch(ctx, ring, delay = () => 0, minSeconds = () => 0) {
    const list = ctx.sessions.list;
    const approvals = approvalTimers(ctx, ring, delay);
    let previous = list.getSnapshot();
    const reset = () => {
      previous = void 0;
      approvals.clear();
    };
    const generation = ctx.get("connection")?.generation;
    if (generation) ctx.effect(() => generation.subscribe(reset));
    else ctx.on("connection/reset", reset);
    ctx.effect(() => list.subscribe(() => {
      const current = list.getSnapshot();
      const before = previous;
      previous = current;
      if (!before || before.phase === "pending" || current.phase === "pending") return approvals.clear();
      const alerts2 = { tone: [], errorTone: [] };
      approvals.cancelMissing((id2) => current.byId[id2]?.pendingInteraction === "approval");
      for (const id2 of current.ids) {
        const row = current.byId[id2];
        const old = before.byId[id2];
        if (!old || row === old || row.origin === "subagent") continue;
        if (row.pendingInteraction === "approval" && old.pendingInteraction !== "approval") approvals.changed(id2, true);
        const now = row.projectionValues?.finishingBell;
        if (!now?.completed && !now?.error) continue;
        const prior = old.projectionValues?.finishingBell;
        if (!prior || prior.completed || prior.error || prior.turn !== now.turn) continue;
        const elapsed = now.time - prior.time;
        if (now.completed && elapsed >= 0 && elapsed < minSeconds() * 1e3) continue;
        alerts2[now.error ? "errorTone" : "tone"].push({ id: id2, elapsed: elapsed >= 0 ? elapsed : void 0 });
      }
      for (const [key, entries] of Object.entries(alerts2)) if (entries.length) ring(key, entries);
    }));
  }
  function watchApprovals(ctx, ring, delay = () => 0) {
    const stream = ctx.uiSession.pendingInteractions ?? ctx.uiSession.sessionStatus;
    const approvals = approvalTimers(ctx, ring, delay);
    const request = (row) => row?.pendingInteraction ?? row;
    let previous = stream.getSnapshot();
    const generation = ctx.get("connection")?.generation;
    if (generation) ctx.effect(() => generation.subscribe(approvals.clear));
    else ctx.on("connection/reset", approvals.clear);
    ctx.effect(() => stream.subscribe(() => {
      const current = stream.getSnapshot();
      const before = previous;
      previous = current;
      const list = ctx.sessions.list.getSnapshot();
      if (list.phase === "pending") return approvals.clear();
      approvals.cancelMissing((id2) => current.has(id2));
      for (const [id2, entry] of current) {
        const next = request(entry);
        const prior = request(before.get(id2));
        if (next.key === prior?.key && next.kind === prior?.kind) continue;
        const row = list.byId[id2];
        approvals.changed(id2, next.kind === "approval" && row && row.origin !== "subagent");
      }
    }));
  }
  function bindSettings(ctx, form, update) {
    if (!form) return (key, value) => update({ [key]: value });
    let pending = {};
    const failed = /* @__PURE__ */ new Set();
    const timers = /* @__PURE__ */ new Map();
    function sync() {
      const saved = form.getSnapshot().value;
      if (saved) update(Object.fromEntries(Object.keys(defaults).map((key) => [key, pending[key]?.value ?? saved[key] ?? defaults[key]])));
    }
    ctx.effect(() => form.subscribe(sync));
    ctx.effect(() => () => {
      for (const timer of timers.values()) clearTimeout(timer);
      pending = {};
    });
    sync();
    return (key, value) => {
      const edit = { value };
      pending[key] = edit;
      update({ [key]: value });
      async function save() {
        const ok = await form.set(key, value).catch(() => false);
        if (pending[key] !== edit) return;
        delete pending[key];
        if (ok === false) {
          failed.add(key);
          sync();
        } else failed.delete(key);
        update({ unsaved: failed.size > 0 });
      }
      if (key !== "volume" && !key.endsWith("Volume")) return save();
      clearTimeout(timers.get(key));
      timers.set(key, setTimeout(save, 200));
    };
  }
  function createPlayer(ctx, notice, focused = () => document.hasFocus()) {
    let audio, last;
    const nextAlert = /* @__PURE__ */ new Map();
    ctx.effect(() => () => audio?.close());
    return async function play(settings, preview = false, key = "tone") {
      const volume = eventVolume(settings, key);
      const tone = settings[key] ?? defaults[key];
      if (tone === "off" || volume === 0) return;
      if (!preview && silenceReason(settings, key, void 0, focused)) return;
      try {
        audio ??= new AudioContext();
        if (preview && audio.state === "suspended") await audio.resume();
        if (audio.state !== "running") return notice("unlock");
        const now = audio.currentTime;
        if (!preview && now < (nextAlert.get(key) ?? 0)) return;
        if (last && now < last.end) last.gain.setTargetAtTime(0, now, 3e-3);
        last = strike(audio, volume, tone);
        if (!preview) nextAlert.set(key, now + alertWindow);
        notice("");
      } catch {
        notice("failed");
      }
    };
  }
  var alertWindow = 0.5;
  var sounds = {
    classic: { attack: 9e-3, partials: [
      { hz: 880, level: 0.28, length: alertWindow },
      { hz: 2113, level: 0.055, length: 0.22 }
    ] },
    wood: { attack: 2e-3, partials: [
      { hz: 725, level: 0.3, length: 0.16 },
      { hz: 1940, level: 0.083, length: 0.075 },
      { hz: 3230, level: 0.035, length: 0.035 },
      { delay: 0.18, hz: 490, level: 0.29, length: 0.22 },
      { delay: 0.18, hz: 1370, level: 0.072, length: 0.09 },
      { delay: 0.18, hz: 2590, level: 0.03, length: 0.04 }
    ] },
    drop: { attack: 5e-3, partials: [
      { hz: 420, riseTo: 940, level: 0.265, length: 0.26 },
      { hz: 840, riseTo: 1880, level: 0.04, length: 0.12 },
      { delay: 0.21, hz: 610, riseTo: 1280, level: 0.21, length: 0.21 },
      { delay: 0.21, hz: 1220, riseTo: 2560, level: 0.03, length: 0.1 },
      { delay: 0.34, hz: 860, riseTo: 1650, level: 0.15, length: 0.16 },
      { delay: 0.34, hz: 1720, riseTo: 3300, level: 0.02, length: 0.085 }
    ] },
    wind: { attack: 0.012, partials: [
      { hz: 1174, level: 0.19, length: 0.49 },
      { hz: 2796, level: 0.03, length: 0.24 },
      { delay: 0.085, hz: 1976, level: 0.115, length: 0.41 },
      { delay: 0.085, hz: 4740, level: 0.015, length: 0.16 },
      { delay: 0.215, hz: 1480, level: 0.16, length: 0.28 },
      { delay: 0.215, hz: 3532, level: 0.022, length: 0.13 },
      { delay: 0.31, hz: 2349, level: 0.1, length: 0.19 },
      { delay: 0.31, hz: 5628, level: 0.01, length: 0.08 }
    ] }
  };
  function strike(audio, volume, tone = defaults.tone) {
    if (tone.startsWith(clipPrefix)) return playClip(audio, volume, tone);
    const { attack, partials } = sounds[tone];
    const t = audio.currentTime;
    const tail = 1e-5 * Math.max(1, volume / 100);
    const output = audio.createGain();
    output.connect(audio.destination);
    for (const { hz, level, length, delay = 0, riseTo } of partials) {
      const start = t + delay;
      const wave = audio.createOscillator();
      const gain = audio.createGain();
      wave.frequency.setValueAtTime(hz, start);
      if (riseTo) wave.frequency.exponentialRampToValueAtTime(riseTo, start + 0.075);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level * volume / 100, start + attack);
      gain.gain.exponentialRampToValueAtTime(tail, start + length);
      wave.connect(gain).connect(output);
      wave.start(start);
      wave.stop(start + length);
    }
    return { gain: output.gain, end: t + alertWindow };
  }

  // src/history.js
  var historyLimit = 20;
  function createAlerts(snapshot, update, play, focused = () => document.hasFocus()) {
    let serial = 0;
    function delay(id2) {
      const s = snapshot();
      return { seconds: s.approvalDelay, reason: silenceReason(s, "approvalTone", id2) };
    }
    function ring(key, entries) {
      const s = snapshot();
      const time = Date.now();
      const rows = entries.map(({ id: id2, elapsed, reason }) => ({
        serial: ++serial,
        id: id2,
        key,
        time,
        elapsed,
        reason: reason || silenceReason(s, key, id2, focused)
      }));
      update({ recent: rows.concat(s.recent).slice(0, historyLimit) });
      if (rows.some((row) => !row.reason)) play(s, false, key);
    }
    return { delay, ring };
  }
  function openSession(ctx, id2) {
    if (!ctx.sessions.list.getSnapshot().byId[id2]) return false;
    const workspace = ctx.get("uiWorkspace");
    if (!workspace?.openSession) return false;
    workspace.openSession(id2);
    return true;
  }

  // src/panel.js
  function openPreferences(ctx, id2, close) {
    const navigation = ctx.get("pluginNavigation");
    if (!navigation?.openBundle || !ctx.slots.spec("plugins.bundle.config")) return false;
    close();
    navigation.openBundle(id2);
    return true;
  }
  function panelLayout({ left, top, bottom }, { innerWidth, innerHeight }, above) {
    const gap = 8;
    const width = Math.min(280, innerWidth - 2 * gap);
    const edge = (above ? innerHeight - top : bottom) + gap;
    return {
      width: `${width}px`,
      left: `${Math.max(gap, Math.min(left, innerWidth - width - gap))}px`,
      [above ? "bottom" : "top"]: `${edge}px`,
      maxHeight: `${innerHeight - edge - gap}px`
    };
  }
  function attachPanel(button, panel, above) {
    const view = button.ownerDocument.defaultView;
    const position = () => Object.assign(panel.style, panelLayout(button.getBoundingClientRect(), view, above));
    function toggle({ newState }) {
      if (newState === "open") {
        position();
        view.addEventListener("resize", position);
      } else view.removeEventListener("resize", position);
    }
    button.popoverTargetElement = panel;
    panel.addEventListener("beforetoggle", toggle);
    return () => {
      panel.removeEventListener("beforetoggle", toggle);
      view.removeEventListener("resize", position);
    };
  }

  // src/styles.js
  var css = `
.fb-bell, .fb-settings button, .fb-settings select {
  font:inherit; color:inherit; background:transparent; cursor:pointer; box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover)); border-radius:var(--dsw-radius-md);
  min-height:30px; padding:3px 8px; }
.fb-bell, .fb-settings button { display:inline-flex; align-items:center; justify-content:center; gap:4px; }
.fb-bell { position:relative; width:28px; height:28px; min-height:0; flex:none; padding:0; border:0;
  color:var(--dsw-alias-label-secondary,var(--dsw-alias-label-primary)); }
.fb-bell .fb-warning { position:absolute; right:0; top:0; width:13px; line-height:13px; text-align:center;
  font-weight:700; font-size:11px; border-radius:50%; background:var(--dsw-alias-label-primary); color:var(--dsw-alias-bg-module-platform); }
.fb-bell .fb-clock { position:absolute; right:0; bottom:0; width:14px; height:14px;
  fill:var(--dsw-alias-bg-module-platform); stroke:currentColor; stroke-width:1.5; stroke-linecap:round; }
.fb-bell:hover, .fb-settings button:not(:disabled,.fb-switch):hover, .fb-settings select:hover {
  background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-primary); }
.fb-bell:focus-visible, .fb-settings :focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.fb-panel { position:fixed; inset:auto; box-sizing:border-box; margin:0; padding:14px;
  overflow:auto; overscroll-behavior:contain; color:var(--dsw-alias-label-primary);
  background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-module-platform)); border:1px solid var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover));
  box-shadow:var(--dsw-elevation-prominent); border-radius:var(--dsw-radius-lg); font:inherit; }
@media (prefers-reduced-motion:no-preference) {
  .fb-panel.fb-above:popover-open { animation:fb-bell-rise 140ms ease-out; }
  @keyframes fb-bell-rise { from { opacity:0; transform:translateY(8px); } }
}
.fb-settings { font-size:13px; line-height:20px; width:100%; max-width:560px; box-sizing:border-box;
  color:var(--dsw-alias-label-primary); container-type:inline-size; }
.fb-settings .fb-row { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
.fb-settings .fb-star { margin-bottom:14px; padding:6px 10px; gap:2px 8px; border-radius:var(--dsw-radius-md);
  background:color-mix(in srgb, var(--dsw-alias-state-warn-primary, currentColor) 9%, transparent); overflow-wrap:anywhere; }
.fb-settings .fb-star a { display:inline-flex; align-items:center; gap:4px; min-height:32px; margin-inline-start:auto;
  color:inherit; font-weight:600; text-decoration:none; }
.fb-settings .fb-star a span:first-child { color:var(--dsw-alias-state-warn-primary, currentColor); }
.fb-settings .fb-star a:hover, .fb-settings .fb-star a:focus-visible { text-decoration:underline; text-underline-offset:3px; }
.fb-settings strong { font-weight:600; font-size:14px; }
.fb-settings p { font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); margin:6px 0 10px; }
.fb-settings .fb-volume { margin:12px 0; }
.fb-settings .fb-sound .fb-volume { margin:6px 0; font-size:12px; color:var(--dsw-alias-label-secondary); }
.fb-settings .fb-recent { margin-top:12px; }
.fb-settings .fb-sessions select { width:100%; }
.fb-settings .fb-log { margin:0; padding:0 4px; list-style:none; max-height:192px; overflow:auto; }
.fb-settings .fb-entry { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:8px; padding:5px 0; }
.fb-settings .fb-entry + .fb-entry { border-top:1px solid var(--dsw-alias-border-l3); }
.fb-settings .fb-jump { min-width:0; border:0; flex-direction:column; align-items:stretch; text-align:start; gap:1px; padding:5px; }
.fb-settings .fb-session { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.fb-settings .fb-meta { font-size:12px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.fb-settings .fb-jump:disabled { opacity:1; }
.fb-settings .fb-quiet { display:grid; gap:8px; margin:10px 0; border-block:1px solid var(--dsw-alias-border-l3); padding:10px 0; }
.fb-settings .fb-quiet p { margin:0; }
.fb-settings .fb-presets { display:flex; flex-wrap:wrap; gap:4px; }
.fb-settings .fb-presets button { padding-inline:5px; min-width:44px; }
.fb-settings input[type=number] { font:inherit; color:inherit; background:transparent; box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l3); border-radius:var(--dsw-radius-md); width:6em; min-height:30px; cursor:text; padding:3px 6px; }
.fb-settings .fb-sound { padding:5px 0; }
.fb-settings .fb-name { flex:1 0 5em; overflow-wrap:anywhere; }
.fb-settings select { min-width:0; max-width:100%; padding-inline:6px; }
.fb-settings option { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-module-platform); }
.fb-settings .fb-sound select { flex:2 1 8em; }
.fb-settings input { margin:0; accent-color:var(--dsw-alias-brand-primary); cursor:pointer; }
.fb-settings input[type=range] { flex:1; min-width:48px; }
.fb-settings output { min-width:5ch; text-align:right; font-variant-numeric:tabular-nums; }
.fb-settings .fb-switch { width:36px; min-height:20px; padding:2px; border:0; border-radius:999px; justify-content:flex-start;
  background:var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover)); }
.fb-settings .fb-switch::before { content:''; width:16px; height:16px; border-radius:50%; background:var(--dsw-alias-switch-thumb,var(--dsw-alias-label-primary)); }
.fb-settings .fb-switch[aria-checked=true] { background:var(--dsw-alias-brand-primary,var(--dsw-alias-label-primary)); }
.fb-settings .fb-switch[aria-checked=true]::before { transform:translateX(16px); background:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-module-platform)); }
.fb-settings .fb-more { width:100%; margin-top:8px; justify-content:space-between; }
.fb-settings .fb-reset { margin-top:14px; }
.fb-settings .fb-reset p { width:100%; margin:0; }
.fb-settings .fb-delay { margin-top:12px; border-top:1px solid var(--dsw-alias-border-l3); padding-top:12px; }
.fb-settings .fb-check { display:flex; align-items:center; gap:8px; cursor:pointer; padding:4px 0; }
.fb-settings :disabled { opacity:.5; cursor:default; }
@container (max-width: 355px) {
  .fb-settings .fb-name { flex-basis:100%; font-weight:500; }
  .fb-settings .fb-sound select { flex-basis:6em; }
  .fb-settings .fb-sound button { padding-inline:5px; }
}
@container (min-width: 208px) {
  .fb-settings .fb-quick .fb-name { flex:0 0 7em; }
  .fb-settings .fb-quick select { flex:1 1 0; }
}
.fb-settings .fb-quick button { min-width:32px; }
@media (pointer:coarse) {
  .fb-settings .fb-quick button { min-width:44px; }
  .fb-settings :is(button:not(.fb-switch),select,.fb-check,input[type=number],.fb-star a) { min-height:44px; }
  .fb-settings .fb-switch { position:relative; }
  .fb-settings .fb-switch::after { content:''; position:absolute; inset:-12px -4px; }
}
`;

  // src/client.js
  var id = "dsh-finishing-bell";
  var strings = {
    zh: {
      title: "完成提示音",
      enabled: "启用提示音",
      muted: "完成提示音已静音",
      starHint: "如果觉得此插件有用，请帮忙点星。",
      starLink: "前往原仓库",
      starTarget: "在新窗口打开 GitHub 原仓库",
      tone: "完成",
      approvalTone: "等待审批",
      errorTone: "出错",
      quiet: "快捷勿扰",
      until: "勿扰至",
      resume: "结束勿扰",
      minutes: " 分钟",
      hour: "1 小时",
      remaining: "剩余",
      expired: "勿扰已结束，继续按原设置提醒。",
      paused: "勿扰中",
      foreground: "窗口在前台",
      recent: "最近提醒",
      clear: "清空记录",
      noEvents: "当前窗口还没有提醒。",
      recentHint: `只保留当前窗口最近 ${historyLimit} 条。点击会话名称可返回对话。`,
      zeroGain: "该项音量为 0，请在「更多设置」中调高后试听。",
      mute: "静音此会话",
      unmute: "解除静音",
      sessionMuted: "会话已静音",
      sessions: "会话静音",
      chooseSession: "选择要静音的主会话",
      unavailable: "会话不可用",
      noNavigation: "当前版本不支持跳转",
      muteHint: "静音后仍会记录提醒。清空记录不会解除静音。",
      master: "总音量",
      effective: "实际音量",
      gainHint: "各项音量按总音量的比例调节。100% 沿用总音量，实际音量最高 200%。",
      quietScope: "勿扰范围",
      all: "全部提醒",
      exceptErrors: "保留出错提醒",
      completionOnly: "只暂停完成提醒",
      customTime: "自定义时长（1–1440 分钟）",
      startQuiet: "开始勿扰",
      minSeconds: "完成提醒最短用时",
      always: "不限",
      sec: " 秒",
      minHint: "按本轮从开始到结束的时间计算。等待审批和出错提醒不受影响。",
      soundHint: "取消勾选仅暂停该类提醒，保留铃声，仍可试听。",
      legacyMute: "旧版静音项需先勾选恢复默认铃声，再更换或导入。",
      classic: "原声",
      wood: "木敲",
      drop: "水滴",
      wind: "风铃",
      off: "静音",
      custom: "自定义",
      volume: "音量",
      preview: "试听",
      more: "更多设置",
      less: "收起设置",
      hint: "主会话提醒 · 更改自动保存",
      backgroundOnly: "仅在 DSH 窗口失去焦点时提醒",
      approvalDelay: "审批等待时间",
      now: "立即",
      seconds: " 秒后",
      delayHint: "等待期间已处理的审批不会响铃。",
      import: "导入",
      replace: "替换",
      loading: "读取中…",
      removeHint: "切换将移除此自定义片段。",
      confirm: "确认切换",
      cancel: "取消",
      reset: "恢复默认设置",
      resetHint: "将结束勿扰、解除所有会话静音、移除自定义片段、开启全部提醒，并恢复默认音量、铃声和提醒方式。",
      resetConfirm: "确认恢复",
      formats: `支持客户端可解码的 MP3、WAV、OGG 等音频，最大 ${maxFileMB} MB。前 ${clipSeconds} 秒将存入 DSH 配置。切换铃声会移除该项的自定义片段。`,
      tooLarge: `文件超过 ${maxFileMB} MB，请先剪短。`,
      invalid: "无法解码，请换用 MP3 或 WAV。",
      empty: "片段没有声音，请换一个文件。",
      unlock: "请点一下 ▶ 试听以启用声音。",
      failed: "无法播放，请检查音频输出。",
      unsaved: "设置未保存，请重试。",
      temporary: "设置仅在当前窗口有效。",
      silent: "音量为零，调高后可试听。"
    },
    en: {
      title: "Finishing bell",
      enabled: "Enable sounds",
      muted: "Finishing bell muted",
      starHint: "If you find this plugin useful, please give it a star.",
      starLink: "Star on GitHub",
      starTarget: "Opens the original GitHub repository in a new window",
      tone: "Completed",
      approvalTone: "Approval",
      errorTone: "Error",
      quiet: "Do not disturb",
      until: "Quiet until",
      resume: "End quiet time",
      minutes: " min",
      hour: "1 hour",
      remaining: "Remaining",
      expired: "Quiet time ended. Your usual settings apply.",
      paused: "Quiet time",
      foreground: "Window focused",
      recent: "Recent alerts",
      clear: "Clear history",
      noEvents: "No alerts in this window yet.",
      recentHint: `Last ${historyLimit} alerts in this window only. Select a session to open it.`,
      zeroGain: "This sound is at 0%. Raise its volume in More settings to preview it.",
      mute: "Mute session",
      unmute: "Unmute",
      sessionMuted: "Session muted",
      sessions: "Session muting",
      chooseSession: "Choose a main session to mute",
      unavailable: "Session unavailable",
      noNavigation: "Navigation unavailable in this version",
      muteHint: "Muted sessions still appear in history. Clearing history keeps them muted.",
      master: "Master volume",
      effective: "Output",
      gainHint: "Each sound scales the master volume. At 100% it matches the master. Output is capped at 200%.",
      quietScope: "During quiet time",
      all: "Mute all alerts",
      exceptErrors: "Allow errors",
      completionOnly: "Mute completions only",
      customTime: "Custom duration (1–1440 min)",
      startQuiet: "Start quiet time",
      minSeconds: "Minimum turn duration",
      always: "Any duration",
      sec: " s",
      minHint: "Only completed turns are filtered by elapsed time. Approvals and errors are unaffected.",
      soundHint: "Uncheck an alert to mute it. Its sound stays available for preview.",
      legacyMute: "Check a previously muted alert to restore its default sound before choosing or importing another.",
      classic: "Original",
      wood: "Wood block",
      drop: "Water drop",
      wind: "Wind chimes",
      off: "Muted",
      custom: "Custom",
      volume: "Volume",
      preview: "Preview",
      more: "More settings",
      less: "Fewer settings",
      hint: "Main sessions · Changes save automatically",
      backgroundOnly: "Only alert when the DSH window loses focus",
      approvalDelay: "Approval delay",
      now: "Immediately",
      seconds: " s",
      delayHint: "Approvals handled during the delay stay silent.",
      import: "Import",
      replace: "Replace",
      loading: "Reading…",
      removeHint: "Switching removes this custom clip.",
      confirm: "Switch sound",
      cancel: "Cancel",
      reset: "Restore defaults",
      resetHint: "This ends quiet time, unmutes all sessions, removes all custom clips, enables all alerts and resets volume, tones and preferences.",
      resetConfirm: "Restore",
      formats: `Choose a supported audio file such as MP3, WAV or OGG up to ${maxFileMB} MB. The first ${clipSeconds} seconds are saved in the DSH configuration. Changing a sound removes its custom clip.`,
      tooLarge: `Trim the file to ${maxFileMB} MB or less.`,
      invalid: "Cannot decode this file. Try MP3 or WAV.",
      empty: "This clip is silent. Choose another file.",
      unlock: "Click ▶ to preview a sound and enable audio.",
      failed: "Check your audio output and try again.",
      unsaved: "Changes not saved. Try again.",
      temporary: "Changes apply to this window only.",
      silent: "Raise the volume to preview a sound."
    }
  };
  window.__ModuleLoader__.load({
    id,
    factory(require2) {
      const React = require2("react");
      const h = React.createElement;
      function apply(ctx) {
        ctx.effect(() => ctx.locale.register(id, strings));
        const form = ctx.get("configForms")?.get(id) ?? ctx.get("settingsScope")?.bind({ namespace: id });
        const listeners = /* @__PURE__ */ new Set();
        const subscribe = (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        };
        let state = { ...defaults, audioNotice: "", unsaved: false, imports: {}, recent: [] };
        const snapshot = () => state;
        function update(fields) {
          state = { ...state, ...fields };
          for (const listener of listeners) listener();
        }
        const change = bindSettings(ctx, form, update);
        const play = createPlayer(ctx, (audioNotice) => update({ audioNotice }));
        const { ring, delay } = createAlerts(snapshot, update, play);
        watch(ctx, ring, delay, () => state.minSeconds);
        ctx.inject(["uiSession"], (scope) => watchApprovals(scope, ring, delay));
        ctx.effect(() => watchDeadline(subscribe, snapshot, () => update({})));
        ctx.effect(() => () => {
          state = { ...state, imports: {} };
        });
        function importStatus(key, status) {
          update({ imports: { ...state.imports, [key]: status } });
        }
        async function load(key, file) {
          importStatus(key, "loading");
          const result = await importClip(file);
          if (state.imports[key] !== "loading") return;
          importStatus(key, result.error);
          if (result.tone) change(key, result.tone);
        }
        function Volume({ label, field, value, output }) {
          const sliderId = React.useId();
          return h(
            "div",
            { className: "fb-row fb-volume" },
            h("label", { htmlFor: sliderId }, label),
            h("input", {
              id: sliderId,
              type: "range",
              min: 0,
              max: maxVolume,
              value,
              "aria-valuetext": `${value}%`,
              onChange: (e) => change(field, e.target.valueAsNumber)
            }),
            h("output", { htmlFor: sliderId }, `${value}%`),
            output && h("span", null, output)
          );
        }
        function Sound({ t, field, detailed, value, status, volume, gain, muted }) {
          const file = React.useRef(null);
          const [pending, setPending] = React.useState(null);
          React.useEffect(() => setPending(null), [value]);
          const custom = value.startsWith(clipPrefix);
          const busy = status === "loading";
          const action = busy ? "loading" : custom ? "replace" : "import";
          function select(next) {
            setPending(null);
            importStatus(field);
            change(field, next);
          }
          return h(
            "div",
            { className: "fb-sound" },
            h(
              "div",
              { className: detailed ? "fb-row" : "fb-row fb-quick" },
              h(
                "label",
                { className: "fb-name fb-check" },
                h("input", {
                  type: "checkbox",
                  checked: !muted,
                  disabled: busy,
                  onChange: () => toggleSound(state, field, change)
                }),
                t(field)
              ),
              h(
                "select",
                {
                  "aria-label": t(field),
                  value: custom ? "custom" : value,
                  disabled: busy || value === "off",
                  onChange: (e) => custom ? setPending(e.target.value) : select(e.target.value)
                },
                custom && h("option", { value: "custom" }, t("custom")),
                value === "off" && h("option", { value: "off", disabled: true }, t("off")),
                toneIds.map((key) => h("option", { key, value: key }, t(key)))
              ),
              h(
                "button",
                {
                  type: "button",
                  title: t("preview"),
                  "aria-label": `${t("preview")} · ${t(field)}`,
                  disabled: !volume || value === "off" || busy,
                  onClick: () => play(state, true, field)
                },
                h(
                  "svg",
                  { viewBox: "0 0 12 12", width: 10, height: 10, "aria-hidden": true },
                  h("path", { d: "M2.5 1.2v9.6L10 6z", fill: "currentColor" })
                ),
                detailed && t("preview")
              ),
              detailed && h("button", {
                type: "button",
                "aria-label": `${t(action)} · ${t(field)}`,
                disabled: busy || value === "off",
                onClick: () => {
                  setPending(null);
                  file.current.click();
                }
              }, t(action)),
              detailed && h("input", {
                type: "file",
                hidden: true,
                ref: file,
                accept: "audio/*,.mp3,.wav,.ogg,.m4a,.flac,.opus,.aac,.m4r",
                onChange: (e) => {
                  const selected = e.target.files[0];
                  e.target.value = "";
                  if (selected) load(field, selected);
                }
              })
            ),
            !detailed && gain === 0 && h("p", null, t("zeroGain")),
            detailed && h(Volume, {
              label: `${t(field)} · ${t("volume")}`,
              field: field + "Volume",
              value: gain,
              output: `${t("effective")} ${Number(volume.toFixed(2))}%`
            }),
            pending && custom && h(
              "div",
              { className: "fb-row" },
              h("p", { role: "status" }, `${t(pending)} · ${t("removeHint")}`),
              h("button", { type: "button", onClick: () => setPending(null) }, t("cancel")),
              h("button", { type: "button", onClick: () => select(pending) }, t("confirm"))
            ),
            detailed && status && !busy && h("p", { role: "alert" }, t(status))
          );
        }
        function quietLabel(t, s) {
          const end = new Date(s.quietUntil);
          const today = end.toDateString() === (/* @__PURE__ */ new Date()).toDateString();
          const time = end.toLocaleString(void 0, {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            ...!today && { month: "numeric", day: "numeric" }
          });
          return `${t("until")} ${time} · ${t(s.quietScope)}`;
        }
        function Quiet({ t, s, detailed }) {
          const [duration, setDuration] = React.useState("25");
          const [, tick] = React.useReducer((n) => n + 1, 0);
          const minutes = Number(duration);
          const { remaining, ended, next } = quietStatus(s.quietUntil);
          const active = remaining > 0;
          React.useEffect(() => {
            if (!next) return;
            const timer = setTimeout(tick, Math.max(0, next - Date.now()));
            return () => clearTimeout(timer);
          }, [next]);
          const pause = (n) => change("quietUntil", Date.now() + n * 6e4);
          return h(
            "div",
            { className: "fb-quiet" },
            h(
              "div",
              { className: "fb-row" },
              h("span", { role: "status" }, active ? quietLabel(t, s) : t("quiet")),
              active ? h("button", { type: "button", onClick: () => change("quietUntil", 0) }, t("resume")) : h("div", { className: "fb-presets" }, [15, 30, 60].map((n) => h("button", { key: n, type: "button", onClick: () => pause(n) }, n === 60 ? t("hour") : n + t("minutes"))))
            ),
            active && h("p", null, `${t("remaining")} ${remaining}${t("minutes")}`),
            ended && h("p", { role: "status" }, t("expired")),
            !detailed && !active && s.quietScope !== "all" && h("p", null, t(s.quietScope)),
            detailed && h(
              "label",
              { className: "fb-row" },
              t("quietScope"),
              h(
                "select",
                { value: s.quietScope, onChange: (e) => change("quietScope", e.target.value) },
                scopes.map((key) => h("option", { key, value: key }, t(key)))
              )
            ),
            detailed && !active && h(
              "div",
              { className: "fb-row" },
              h(
                "label",
                { className: "fb-row" },
                t("customTime"),
                h("input", { type: "number", min: 1, max: 1440, value: duration, onChange: (e) => setDuration(e.target.value) })
              ),
              h("button", {
                type: "button",
                disabled: !Number.isInteger(minutes) || minutes < 1 || minutes > 1440,
                onClick: () => pause(minutes)
              }, t("startQuiet"))
            )
          );
        }
        const sessions = ctx.sessions.list;
        const followSessions = (fn) => sessions.subscribe(fn);
        const sessionSnapshot = () => sessions.getSnapshot();
        function SessionSettings({ t, s, showHistory }) {
          const { ids, byId } = React.useSyncExternalStore(followSessions, sessionSnapshot);
          const [show, setShow] = React.useState(false);
          const [failed, setFailed] = React.useState(false);
          const canOpen = !!ctx.get("uiWorkspace")?.openSession;
          const title = (id2) => byId[id2]?.displayTitle || byId[id2]?.title || id2;
          const toggle = (id2) => change("mutedSessions", toggleSession(state.mutedSessions, id2));
          function jump(id2) {
            try {
              setFailed(!openSession(ctx, id2));
            } catch {
              setFailed(true);
            }
          }
          function muteButton(id2) {
            const label = t(s.mutedSessions.includes(id2) ? "unmute" : "mute");
            return h("button", { type: "button", "aria-label": `${label} · ${title(id2)}`, onClick: () => toggle(id2) }, label);
          }
          function record({ serial, id: id2, time, key, elapsed, reason }) {
            const date = new Date(time);
            const duration = elapsed == null ? "" : Math.round(elapsed / 1e3) + t("sec");
            const when = date.toDateString() === (/* @__PURE__ */ new Date()).toDateString() ? date.toLocaleTimeString() : date.toLocaleString();
            const info = [
              when,
              t(key),
              duration,
              reason && t(reason === "quiet" ? "paused" : reason),
              !byId[id2] && t("unavailable")
            ].filter(Boolean).join(" · ");
            return h(
              "li",
              { key: serial, className: "fb-entry" },
              h(
                "button",
                {
                  type: "button",
                  className: "fb-jump",
                  title: `${title(id2)} · ${date.toLocaleString()}`,
                  disabled: !byId[id2] || !canOpen,
                  onClick: () => jump(id2)
                },
                h("span", { className: "fb-session" }, title(id2)),
                h("span", { className: "fb-meta" }, info)
              ),
              (byId[id2] || s.mutedSessions.includes(id2)) && muteButton(id2)
            );
          }
          return h(
            React.Fragment,
            null,
            showHistory && h(
              "section",
              { className: "fb-recent", "aria-label": t("recent") },
              h(
                "div",
                { className: "fb-row" },
                h("strong", null, t("recent")),
                h("button", {
                  type: "button",
                  disabled: !s.recent.length,
                  onClick: () => {
                    update({ recent: [] });
                    setFailed(false);
                  }
                }, t("clear"))
              ),
              h("p", null, t(!s.recent.length ? "noEvents" : canOpen ? "recentHint" : "noNavigation")),
              failed && h("p", { role: "status" }, t("unavailable")),
              !!s.recent.length && h("ol", { className: "fb-log" }, s.recent.map(record))
            ),
            h(
              "button",
              { type: "button", className: "fb-more", "aria-expanded": show, onClick: () => setShow(!show) },
              `${t("sessions")} (${s.mutedSessions.length})`,
              h("span", { "aria-hidden": true }, show ? "−" : "+")
            ),
            show && h(
              "div",
              { className: "fb-sessions" },
              h("p", null, t("muteHint")),
              h(
                "select",
                { value: "", "aria-label": t("chooseSession"), onChange: (e) => toggle(e.target.value) },
                h("option", { value: "", disabled: true }, t("chooseSession")),
                ids.filter((id2) => byId[id2].origin !== "subagent" && !s.mutedSessions.includes(id2)).map((id2) => h("option", { value: id2, key: id2 }, title(id2)))
              ),
              s.mutedSessions.map((id2) => h(
                "div",
                { key: id2, className: "fb-entry" },
                h("span", { className: "fb-session", title: title(id2) }, title(id2)),
                muteButton(id2)
              ))
            )
          );
        }
        function Reset({ t, busy }) {
          const [confirm, setConfirm] = React.useState(false);
          function restore() {
            update({ imports: {} });
            restoreDefaults(state, change);
            setConfirm(false);
          }
          return h("div", { className: "fb-reset" }, confirm ? h(
            "div",
            { className: "fb-row" },
            h("p", { role: "status" }, t("resetHint")),
            h("button", { type: "button", onClick: () => setConfirm(false) }, t("cancel")),
            h("button", { type: "button", disabled: busy, onClick: restore }, t("resetConfirm"))
          ) : h("button", { type: "button", disabled: busy, onClick: () => setConfirm(true) }, t("reset")));
        }
        function Preferences({ t, closePanel, view }) {
          const s = React.useSyncExternalStore(subscribe, snapshot);
          const compact = !!closePanel;
          const [expanded, expand] = React.useState(false);
          const detailed = !compact || expanded;
          function more() {
            if (expanded) expand(false);
            else if (!openPreferences(ctx, id, closePanel)) expand(true);
          }
          return h(
            "section",
            { className: "fb-settings", "aria-label": t("title") },
            !compact && h("style", null, css),
            !compact && view !== "summary" && h(
              "div",
              { className: "fb-row fb-star" },
              h("span", null, t("starHint")),
              h(
                "a",
                {
                  href: "https://github.com/ComplicatedWinds/dsh-finishing-bell",
                  target: "_blank",
                  rel: "noopener noreferrer",
                  "aria-label": `${t("starLink")} · ${t("starTarget")}`,
                  title: t("starTarget")
                },
                h("span", { "aria-hidden": true }, "★"),
                t("starLink"),
                h("span", { "aria-hidden": true }, "↗")
              )
            ),
            h(
              "div",
              { className: "fb-row" },
              h("strong", null, t(compact ? "title" : "enabled")),
              h("button", {
                className: "fb-switch",
                type: "button",
                role: "switch",
                "aria-label": t("enabled"),
                "aria-checked": s.enabled,
                onClick: () => change("enabled", !s.enabled)
              })
            ),
            !compact && form && h("p", null, t("hint")),
            detailed && view !== "summary" && h(SessionSettings, { t, s, showHistory: !compact }),
            h(Quiet, { t, s, detailed }),
            h(Volume, { label: t("master"), field: "volume", value: s.volume }),
            detailed && h("p", null, t("gainHint")),
            detailed && h("p", null, t("soundHint")),
            alerts.map((field) => h(Sound, {
              key: field,
              field,
              t,
              detailed,
              value: s[field],
              muted: isMuted(s, field),
              status: s.imports[field],
              volume: eventVolume(s, field),
              gain: s[field + "Volume"]
            })),
            alerts.some((key) => s[key] === "off") && h("p", null, t("legacyMute")),
            (s.volume === 0 || s.audioNotice) && h("p", { role: "status" }, t(s.volume === 0 ? "silent" : s.audioNotice)),
            (!form || s.unsaved) && h("p", { role: "status" }, t(form ? "unsaved" : "temporary")),
            compact && h(
              "button",
              {
                type: "button",
                className: "fb-more",
                onClick: more,
                "aria-expanded": expanded ? true : void 0
              },
              t(expanded ? "less" : "more"),
              h("span", { "aria-hidden": true }, expanded ? "↑" : "→")
            ),
            detailed && h(
              React.Fragment,
              null,
              h("p", null, t("formats")),
              h(
                "label",
                { className: "fb-row fb-delay" },
                t("minSeconds"),
                h(
                  "select",
                  { value: s.minSeconds, onChange: (e) => change("minSeconds", Number(e.target.value)) },
                  thresholds.map((n) => h("option", { key: n, value: n }, !n ? t("always") : n < 60 ? n + t("sec") : n / 60 + t("minutes")))
                )
              ),
              h("p", null, t("minHint")),
              h(
                "label",
                { className: "fb-row fb-delay" },
                t("approvalDelay"),
                h(
                  "select",
                  { value: s.approvalDelay, onChange: (e) => change("approvalDelay", Number(e.target.value)) },
                  delays.map((n) => h("option", { key: n, value: n }, n ? n + t("seconds") : t("now")))
                )
              ),
              h("p", null, t("delayHint")),
              h("label", { className: "fb-check" }, h("input", {
                type: "checkbox",
                checked: s.backgroundOnly,
                onChange: (e) => change("backgroundOnly", e.target.checked)
              }), t("backgroundOnly")),
              h(Reset, { t, busy: Object.values(s.imports).includes("loading") })
            )
          );
        }
        function Bell({ t, above }) {
          const s = React.useSyncExternalStore(subscribe, snapshot);
          const trigger = React.useRef(null);
          const panel = React.useRef(null);
          const panelId = React.useId();
          const muted = !s.enabled || alerts.every((key) => isMuted(s, key) || !eventVolume(s, key));
          const quiet = s.quietUntil > Date.now();
          const warning = !muted && s.audioNotice;
          const label = [t(muted ? "muted" : "title"), quiet && quietLabel(t, s), warning && t(warning)].filter(Boolean).join(" · ");
          React.useLayoutEffect(() => attachPanel(trigger.current, panel.current, above), [above]);
          return h(
            React.Fragment,
            null,
            h("style", null, css),
            h(
              "button",
              {
                ref: trigger,
                className: "fb-bell",
                type: "button",
                title: label,
                "aria-label": label,
                "aria-haspopup": "dialog",
                "aria-controls": panelId
              },
              h(
                "svg",
                {
                  viewBox: "0 0 24 24",
                  width: 18,
                  height: 18,
                  fill: "none",
                  stroke: "currentColor",
                  strokeWidth: 1.8,
                  strokeLinecap: "round",
                  strokeLinejoin: "round",
                  "aria-hidden": true
                },
                h("path", { d: "M12 3v1m-6 6a6 6 0 0 1 12 0c0 5 2.5 5.5 2.5 7.5h-17C3.5 15.5 6 15 6 10ZM10 20a2.4 2.4 0 0 0 4 0" }),
                muted && h("path", { d: "M3 3l18 18" })
              ),
              warning ? h("span", { className: "fb-warning", "aria-hidden": true }, "!") : quiet && h(
                "svg",
                { className: "fb-clock", "aria-hidden": true, viewBox: "0 0 14 14" },
                h("circle", { cx: 7, cy: 7, r: 6 }),
                h("path", { d: "M7 3v4l3 2" })
              )
            ),
            h("div", {
              ref: panel,
              id: panelId,
              popover: "auto",
              role: "dialog",
              "aria-label": t("title"),
              className: above ? "fb-panel fb-above" : "fb-panel"
            }, h(Preferences, { t, closePanel: () => panel.current.hidePopover() }))
          );
        }
        const config = "plugins.bundle.config";
        ctx.slots.inject(config, () => ctx.slots.register({ name: config, key: id, locale: id }, Preferences));
        const add = (name) => ctx.slots.register(
          { name, id, locale: id, order: 20 },
          ({ t }) => h(Bell, { t, above: name === "sidebar.footer.action" })
        );
        ctx.slots.inject("sidebar.footer.action", () => add("sidebar.footer.action"));
        ctx.slots.inject("settings.action", () => ctx.slots.spec("sidebar.footer.action") ? [] : add("settings.action"));
      }
      return { inject: ["slots", "sessions", "locale"], apply };
    }
  });
})();
/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
