(() => {
  // src/settings.js
  var defaults = { enabled: true, volume: 100 };
  var maxVolume = 200;

  // src/reminder.js
  function watch(ctx, ring) {
    const list = ctx.sessions.list;
    let previous = list.getSnapshot();
    const reset = () => {
      previous = void 0;
    };
    const generation = ctx.get("connection")?.generation;
    if (generation) ctx.effect(() => generation.subscribe(reset));
    else ctx.on("connection/reset", reset);
    ctx.effect(() => list.subscribe(() => {
      const current = list.getSnapshot();
      const before = previous;
      previous = current;
      if (!before || before.phase === "pending") return;
      for (const id2 of current.ids) {
        const row = current.byId[id2];
        const now = row.projectionValues?.finishingBell;
        if (!now?.completed || row.origin === "subagent") continue;
        const prior = before.byId[id2]?.projectionValues?.finishingBell;
        if (prior && !prior.completed && prior.turn === now.turn) {
          ring();
          break;
        }
      }
    }));
  }
  function bindSettings(ctx, form, update) {
    if (!form) return (key, value) => update({ [key]: value });
    const pending = {};
    const failed = /* @__PURE__ */ new Set();
    let timer;
    function sync() {
      const saved = form.getSnapshot().value;
      if (saved) update({
        enabled: pending.enabled?.value ?? saved.enabled ?? defaults.enabled,
        volume: pending.volume?.value ?? saved.volume ?? defaults.volume
      });
    }
    ctx.effect(() => form.subscribe(sync));
    ctx.effect(() => () => clearTimeout(timer));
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
      if (key === "enabled") return save();
      clearTimeout(timer);
      timer = setTimeout(save, 200);
    };
  }
  function createPlayer(ctx, notice) {
    let audio, last;
    let nextAlert = 0;
    ctx.effect(() => () => audio?.close());
    return async function play({ enabled, volume }, preview = false) {
      if (volume === 0 || !enabled && !preview) return;
      try {
        audio ??= new AudioContext();
        if (preview && audio.state === "suspended") await audio.resume();
        if (audio.state !== "running") return notice("unlock");
        const now = audio.currentTime;
        if (!preview && now < nextAlert) return;
        if (last && now < last.end) last.gain.setTargetAtTime(0, now, 3e-3);
        last = strike(audio, volume);
        if (!preview) nextAlert = last.end;
        notice("");
      } catch {
        notice("failed");
      }
    };
  }
  function strike(audio, volume) {
    const t = audio.currentTime;
    const duration = 0.5;
    const tail = 1e-5 * Math.max(1, volume / 100);
    const output = audio.createGain();
    output.connect(audio.destination);
    for (const [hz, level, length] of [[880, 0.28, duration], [2113, 0.055, 0.22]]) {
      const wave = audio.createOscillator();
      const gain = audio.createGain();
      wave.frequency.value = hz;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level * volume / 100, t + 9e-3);
      gain.gain.exponentialRampToValueAtTime(tail, t + length);
      wave.connect(gain).connect(output);
      wave.start(t);
      wave.stop(t + length);
    }
    return { gain: output.gain, end: t + duration };
  }

  // src/client.js
  var id = "dsh-finishing-bell";
  window.__ModuleLoader__.load({
    id,
    factory(require2) {
      const React = require2("react");
      const h = React.createElement;
      const strings = {
        zh: {
          title: "完成提示音",
          enabled: "启用提示音",
          muted: "完成提示音已静音",
          hint: `主会话正常完成一轮时响一声。音量默认 ${defaults.volume}%，最高 ${maxVolume}%。`,
          volume: "音量",
          preview: "试听",
          unlock: "请点一下「试听」启用声音。",
          failed: "无法播放，请检查音频输出。",
          unsaved: "设置未保存，请重试。",
          temporary: "设置仅在当前窗口有效。",
          silent: "音量为零，调高后可试听。"
        },
        en: {
          title: "Finishing bell",
          enabled: "Enable chime",
          muted: "Finishing bell muted",
          hint: `Chime when a main session finishes a turn. Volume defaults to ${defaults.volume}% and goes up to ${maxVolume}%.`,
          volume: "Volume",
          preview: "Preview",
          unlock: "Click Preview to enable audio.",
          failed: "Check your audio output and try again.",
          unsaved: "Changes not saved. Try again.",
          temporary: "Changes apply to this window only.",
          silent: "Raise the volume to preview the chime."
        }
      };
      function apply(ctx) {
        ctx.effect(() => ctx.locale.register(id, strings));
        const form = ctx.get("configForms")?.get(id) ?? ctx.get("settingsScope")?.bind({ namespace: id });
        const listeners = /* @__PURE__ */ new Set();
        const subscribe = (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        };
        let state = { ...defaults, audioNotice: "", unsaved: false };
        const snapshot = () => state;
        function update(fields) {
          state = { ...state, ...fields };
          for (const listener of listeners) listener();
        }
        const change = bindSettings(ctx, form, update);
        const play = createPlayer(ctx, (audioNotice) => update({ audioNotice }));
        watch(ctx, () => play(state));
        function Bell({ t }) {
          const { enabled, volume, audioNotice, unsaved } = React.useSyncExternalStore(subscribe, snapshot);
          const trigger = React.useRef(null);
          const panel = React.useRef(null);
          const panelId = React.useId();
          const muted = !enabled || volume === 0;
          const warning = !muted && audioNotice;
          const label = t(muted ? "muted" : "title") + (warning ? ` · ${t(warning)}` : "");
          React.useLayoutEffect(() => {
            trigger.current.popoverTargetElement = panel.current;
          }, []);
          function position() {
            const rect = trigger.current.getBoundingClientRect();
            const style = panel.current.style;
            style.left = `clamp(8px, ${rect.left}px, 100vw - 272px)`;
            const above = rect.top > window.innerHeight / 2;
            style.bottom = above ? `${window.innerHeight - rect.top + 8}px` : "auto";
            style.top = above ? "auto" : `${rect.bottom + 8}px`;
            style.maxHeight = `${(above ? rect.top : window.innerHeight - rect.bottom) - 16}px`;
          }
          return h(
            React.Fragment,
            null,
            h("style", null, css),
            h(
              "button",
              {
                ref: trigger,
                className: "ac-bell",
                type: "button",
                title: label,
                "aria-label": label,
                "aria-haspopup": "dialog",
                "aria-controls": panelId,
                onClick: position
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
              warning && h("span", { className: "ac-warning", "aria-hidden": true }, "!")
            ),
            h(
              "div",
              { ref: panel, id: panelId, popover: "auto", role: "dialog", "aria-label": t("title"), className: "ac-panel" },
              h(
                "div",
                { className: "ac-row" },
                h("strong", null, t("title")),
                h("button", {
                  className: "ac-switch",
                  type: "button",
                  role: "switch",
                  "aria-label": t("enabled"),
                  "aria-checked": enabled,
                  onClick: () => change("enabled", !enabled)
                })
              ),
              h("p", null, t("hint")),
              h(
                "div",
                { className: "ac-row" },
                h("label", { htmlFor: `${panelId}-volume` }, t("volume")),
                h("input", {
                  id: `${panelId}-volume`,
                  type: "range",
                  min: 0,
                  max: maxVolume,
                  value: volume,
                  "aria-valuetext": `${volume}%`,
                  onChange: (e) => change("volume", e.target.valueAsNumber)
                }),
                h("output", null, `${volume}%`)
              ),
              h(
                "button",
                { className: "ac-preview", type: "button", disabled: volume === 0, onClick: () => play(state, true) },
                h(
                  "svg",
                  { viewBox: "0 0 12 12", width: 12, height: 12, "aria-hidden": true },
                  h("path", { d: "M2.5 1.2v9.6L10 6z", fill: "currentColor" })
                ),
                t("preview")
              ),
              (volume === 0 || audioNotice) && h("p", { role: "status" }, t(volume === 0 ? "silent" : audioNotice)),
              (!form || unsaved) && h("p", { role: "status" }, t(form ? "unsaved" : "temporary"))
            )
          );
        }
        const add = (name) => ctx.slots.register({ name, id, locale: id, order: 20 }, Bell);
        ctx.slots.inject("sidebar.footer.action", () => add("sidebar.footer.action"));
        ctx.slots.inject("settings.action", () => ctx.slots.spec("sidebar.footer.action") ? [] : add("settings.action"));
      }
      const css = `
      .ac-bell, .ac-panel button { display:inline-flex; align-items:center; justify-content:center;
        font:inherit; color:inherit; background:transparent; border:0; padding:0; cursor:pointer;
        border-radius:var(--dsw-radius-md); }
      .ac-bell { position:relative; width:28px; height:28px; flex:none; color:var(--dsw-alias-label-secondary,var(--dsw-alias-label-primary)); }
      .ac-bell .ac-warning { position:absolute; right:0; top:0; width:13px; line-height:13px; text-align:center;
        font-weight:700; font-size:11px; border-radius:50%; background:var(--dsw-alias-label-primary); color:var(--dsw-alias-bg-module-platform); }
      .ac-bell:hover, .ac-panel .ac-preview:hover { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-primary); }
      .ac-bell:focus-visible, .ac-panel :focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
      .ac-panel { position:fixed; inset:auto; box-sizing:border-box; margin:0; width:min(264px, 100vw - 16px);
        padding:16px; max-height:calc(100dvh - 48px); overflow:auto; color:var(--dsw-alias-label-primary);
        background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-module-platform)); border:1px solid var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover));
        box-shadow:var(--dsw-elevation-prominent); border-radius:var(--dsw-radius-lg); font:inherit; font-size:13px; line-height:20px; }
      .ac-panel .ac-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
      .ac-panel strong { font-weight:600; font-size:14px; }
      .ac-panel p { font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); margin:6px 0 12px; }
      .ac-panel input { flex:1; min-width:0; margin:0; accent-color:var(--dsw-alias-brand-primary); cursor:pointer; }
      .ac-panel output { min-width:5ch; text-align:right; font-variant-numeric:tabular-nums; }
      .ac-panel .ac-switch { width:36px; height:20px; padding:2px; border-radius:999px; justify-content:flex-start;
        background:var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover)); }
      .ac-panel .ac-switch::before { content:''; width:16px; height:16px; border-radius:50%; background:var(--dsw-alias-switch-thumb,var(--dsw-alias-label-primary)); }
      .ac-panel .ac-switch[aria-checked=true] { background:var(--dsw-alias-brand-primary,var(--dsw-alias-label-primary)); }
      .ac-panel .ac-switch[aria-checked=true]::before { transform:translateX(16px); background:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-module-platform)); }
      .ac-panel .ac-preview { margin-top:14px; width:100%; height:30px; gap:5px; border:1px solid var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover)); }
      .ac-panel .ac-preview:disabled { opacity:.45; cursor:default; }
    `;
      return { inject: ["slots", "sessions", "locale"], apply };
    }
  });
})();
/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
