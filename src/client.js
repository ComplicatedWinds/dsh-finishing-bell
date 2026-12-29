/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import { bindSettings, createPlayer, watch } from './reminder.js'
import { defaults, maxVolume, toneIds } from './settings.js'
import { attachPanel } from './panel.js'

const id = 'dsh-finishing-bell'
window.__ModuleLoader__.load({
  id,
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const strings = {
      zh: {
        title: '完成提示音', enabled: '启用提示音', muted: '完成提示音已静音',
        tone: '铃声', classic: '原声（默认）', wood: '木敲', drop: '水滴', wind: '风铃',
        classicBeat: '清脆单响', woodBeat: '高低双响', dropBeat: '三滴渐快', windBeat: '四声交叠',
        hint: `主会话正常完成一轮时播放。音量默认 ${defaults.volume}%，最高 ${maxVolume}%。`, volume: '音量', preview: '试听',
        unlock: '请点一下「试听」启用声音。', failed: '无法播放，请检查音频输出。',
        unsaved: '设置未保存，请重试。', temporary: '设置仅在当前窗口有效。',
        silent: '音量为零，调高后可试听。',
      },
      en: {
        title: 'Finishing bell', enabled: 'Enable chime', muted: 'Finishing bell muted',
        tone: 'Sound', classic: 'Original (default)', wood: 'Wood block', drop: 'Water drop', wind: 'Wind chimes',
        classicBeat: 'One ring', woodBeat: 'Two knocks', dropBeat: 'Three drops', windBeat: 'Four chimes',
        hint: `Plays when a main session finishes a turn. Volume defaults to ${defaults.volume}% and goes up to ${maxVolume}%.`, volume: 'Volume', preview: 'Preview',
        unlock: 'Click Preview to enable audio.', failed: 'Check your audio output and try again.',
        unsaved: 'Changes not saved. Try again.', temporary: 'Changes apply to this window only.',
        silent: 'Raise the volume to preview the chime.',
      },
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(id, strings))
      const form = ctx.get('configForms')?.get(id) ?? ctx.get('settingsScope')?.bind({ namespace: id })
      const listeners = new Set()
      const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
      let state = { ...defaults, audioNotice: '', unsaved: false }
      const snapshot = () => state
      function update(fields) {
        state = { ...state, ...fields }
        for (const listener of listeners) listener()
      }

      const change = bindSettings(ctx, form, update)
      const play = createPlayer(ctx, audioNotice => update({ audioNotice }))
      watch(ctx, () => play(state))

      function Bell({ t, above }) {
        const { enabled, volume, tone, audioNotice, unsaved } = React.useSyncExternalStore(subscribe, snapshot)
        const trigger = React.useRef(null)
        const panel = React.useRef(null)
        const panelId = React.useId()
        const muted = !enabled || volume === 0
        const warning = !muted && audioNotice
        const label = t(muted ? 'muted' : 'title') + (warning ? ` · ${t(warning)}` : '')
        React.useLayoutEffect(() => attachPanel(trigger.current, panel.current, above), [above])
        return h(React.Fragment, null,
          h('style', null, css),
          h('button', { ref: trigger, className: 'ac-bell', type: 'button', title: label,
            'aria-label': label, 'aria-haspopup': 'dialog', 'aria-controls': panelId },
            h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor',
              strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              h('path', { d: 'M12 3v1m-6 6a6 6 0 0 1 12 0c0 5 2.5 5.5 2.5 7.5h-17C3.5 15.5 6 15 6 10ZM10 20a2.4 2.4 0 0 0 4 0' }),
              muted && h('path', { d: 'M3 3l18 18' })),
            warning && h('span', { className: 'ac-warning', 'aria-hidden': true }, '!')),
          h('div', { ref: panel, id: panelId, popover: 'auto', role: 'dialog', 'aria-label': t('title'),
            className: above ? 'ac-panel ac-above' : 'ac-panel' },
            h('div', { className: 'ac-row' }, h('strong', null, t('title')),
              h('button', { className: 'ac-switch', type: 'button', role: 'switch', 'aria-label': t('enabled'),
                'aria-checked': enabled, onClick: () => change('enabled', !enabled) })),
            h('p', null, t('hint')),
            h('fieldset', null, h('legend', null, t('tone')),
              toneIds.map(key => h('label', { key, className: 'ac-tone' },
                h('input', { type: 'radio', name: `${panelId}-tone`, value: key, checked: key === tone,
                  onChange: () => change('tone', key) }),
                h('span', null, t(key)), h('small', null, t(`${key}Beat`))))),
            h('div', { className: 'ac-row' },
              h('label', { htmlFor: `${panelId}-volume` }, t('volume')),
              h('input', { id: `${panelId}-volume`, type: 'range', min: 0, max: maxVolume, value: volume,
                'aria-valuetext': `${volume}%`, onChange: e => change('volume', e.target.valueAsNumber) }),
              h('output', null, `${volume}%`)),
            h('button', { className: 'ac-preview', type: 'button', disabled: volume === 0, onClick: () => play(state, true) },
              h('svg', { viewBox: '0 0 12 12', width: 12, height: 12, 'aria-hidden': true },
                h('path', { d: 'M2.5 1.2v9.6L10 6z', fill: 'currentColor' })), t('preview')),
            (volume === 0 || audioNotice) && h('p', { role: 'status' }, t(volume === 0 ? 'silent' : audioNotice)),
            (!form || unsaved) && h('p', { role: 'status' }, t(form ? 'unsaved' : 'temporary'))))
      }

      // The first two releases only expose a list of actions inside sidebar settings.
      const add = name => ctx.slots.register({ name, id, locale: id, order: 20 },
        ({ t }) => h(Bell, { t, above: name === 'sidebar.footer.action' }))
      ctx.slots.inject('sidebar.footer.action', () => add('sidebar.footer.action'))
      ctx.slots.inject('settings.action', () => ctx.slots.spec('sidebar.footer.action') ? [] : add('settings.action'))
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
      .ac-panel { position:fixed; inset:auto; box-sizing:border-box; margin:0; padding:14px;
        overflow:auto; overscroll-behavior:contain; color:var(--dsw-alias-label-primary);
        background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-module-platform)); border:1px solid var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover));
        box-shadow:var(--dsw-elevation-prominent); border-radius:var(--dsw-radius-lg); font:inherit; font-size:13px; line-height:20px; }
      @media (prefers-reduced-motion:no-preference) {
        .ac-panel.ac-above:popover-open { animation:ac-bell-rise 140ms ease-out; }
        @keyframes ac-bell-rise { from { opacity:0; transform:translateY(8px); } }
      }
      .ac-panel .ac-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
      .ac-panel strong { font-weight:600; font-size:14px; }
      .ac-panel p { font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); margin:6px 0 12px; }
      .ac-panel fieldset { border:0; min-width:0; margin:0 0 12px; padding:0; }
      .ac-panel legend { padding:0; margin:0 0 4px; font-weight:500; }
      .ac-panel .ac-tone { display:flex; align-items:center; gap:8px; min-height:34px; padding:0 8px;
        border-radius:var(--dsw-radius-md); cursor:pointer; }
      .ac-panel .ac-tone:hover, .ac-panel .ac-tone:has(:checked) { background:var(--dsw-alias-interactive-bg-hover); }
      .ac-panel .ac-tone:has(:checked) span { font-weight:600; }
      .ac-panel .ac-tone small { margin-left:auto; text-align:right; color:var(--dsw-alias-label-secondary); font-size:12px; }
      .ac-panel input { margin:0; accent-color:var(--dsw-alias-brand-primary); cursor:pointer; }
      .ac-panel input[type=radio] { flex:none; width:14px; height:14px; }
      .ac-panel input[type=range] { flex:1; min-width:0; }
      @media (pointer:coarse) { .ac-panel .ac-tone, .ac-panel button.ac-preview { min-height:44px; } }
      .ac-panel output { min-width:5ch; text-align:right; font-variant-numeric:tabular-nums; }
      .ac-panel .ac-switch { width:36px; height:20px; padding:2px; border-radius:999px; justify-content:flex-start;
        background:var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover)); }
      .ac-panel .ac-switch::before { content:''; width:16px; height:16px; border-radius:50%; background:var(--dsw-alias-switch-thumb,var(--dsw-alias-label-primary)); }
      .ac-panel .ac-switch[aria-checked=true] { background:var(--dsw-alias-brand-primary,var(--dsw-alias-label-primary)); }
      .ac-panel .ac-switch[aria-checked=true]::before { transform:translateX(16px); background:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-module-platform)); }
      .ac-panel .ac-preview { margin-top:14px; width:100%; height:30px; gap:5px; border:1px solid var(--dsw-alias-border-l3,var(--dsw-alias-interactive-bg-hover)); }
      .ac-panel .ac-preview:disabled { opacity:.45; cursor:default; }
    `
    return { inject: ['slots', 'sessions', 'locale'], apply }
  },
})
