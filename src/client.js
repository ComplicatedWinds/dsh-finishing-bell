/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import { bindSettings, createPlayer, watch, watchApprovals } from './reminder.js'
import { alerts, clipPrefix, clipSeconds, defaults, delays, isMuted, maxFileMB, maxVolume,
  eventVolume, quietStatus, restoreDefaults, scopes, thresholds, toggleSession, toggleSound, toneIds, watchDeadline } from './settings.js'
import { createAlerts, historyLimit, openSession } from './history.js'
import { importClip } from './clip.js'
import { attachPanel, openPreferences } from './panel.js'
import { css } from './styles.js'

const id = 'dsh-finishing-bell'
const strings = {
  zh: {
    title: '完成提示音', enabled: '启用提示音', muted: '完成提示音已静音',
    starHint: '如果觉得此插件有用，请帮忙点星。', starLink: '前往原仓库',
    starTarget: '在新窗口打开 GitHub 原仓库',
    tone: '完成', approvalTone: '等待审批', errorTone: '出错',
    quiet: '快捷勿扰', until: '勿扰至', resume: '结束勿扰', minutes: ' 分钟', hour: '1 小时',
    remaining: '剩余', expired: '勿扰已结束，继续按原设置提醒。', paused: '勿扰中', foreground: '窗口在前台',
    recent: '最近提醒', clear: '清空记录', noEvents: '当前窗口还没有提醒。',
    recentHint: `只保留当前窗口最近 ${historyLimit} 条。点击会话名称可返回对话。`,
    zeroGain: '该项音量为 0，请在「更多设置」中调高后试听。',
    mute: '静音此会话', unmute: '解除静音', sessionMuted: '会话已静音', sessions: '会话静音',
    chooseSession: '选择要静音的主会话', unavailable: '会话不可用', noNavigation: '当前版本不支持跳转',
    muteHint: '静音后仍会记录提醒。清空记录不会解除静音。',
    master: '总音量', effective: '实际音量', gainHint: '各项音量按总音量的比例调节。100% 沿用总音量，实际音量最高 200%。',
    quietScope: '勿扰范围', all: '全部提醒', exceptErrors: '保留出错提醒', completionOnly: '只暂停完成提醒',
    customTime: '自定义时长（1–1440 分钟）', startQuiet: '开始勿扰',
    minSeconds: '完成提醒最短用时', always: '不限', sec: ' 秒',
    minHint: '按本轮从开始到结束的时间计算。等待审批和出错提醒不受影响。',
    soundHint: '取消勾选仅暂停该类提醒，保留铃声，仍可试听。',
    legacyMute: '旧版静音项需先勾选恢复默认铃声，再更换或导入。',
    classic: '原声', wood: '木敲', drop: '水滴', wind: '风铃', off: '静音', custom: '自定义',
    volume: '音量', preview: '试听', more: '更多设置', less: '收起设置',
    hint: '主会话提醒 · 更改自动保存', backgroundOnly: '仅在 DSH 窗口失去焦点时提醒',
    approvalDelay: '审批等待时间', now: '立即', seconds: ' 秒后',
    delayHint: '等待期间已处理的审批不会响铃。', import: '导入', replace: '替换', loading: '读取中…',
    removeHint: '切换将移除此自定义片段。', confirm: '确认切换', cancel: '取消',
    reset: '恢复默认设置', resetHint: '将结束勿扰、解除所有会话静音、移除自定义片段、开启全部提醒，并恢复默认音量、铃声和提醒方式。', resetConfirm: '确认恢复',
    formats: `支持客户端可解码的 MP3、WAV、OGG 等音频，最大 ${maxFileMB} MB。前 ${clipSeconds} 秒将存入 DSH 配置。切换铃声会移除该项的自定义片段。`,
    tooLarge: `文件超过 ${maxFileMB} MB，请先剪短。`, invalid: '无法解码，请换用 MP3 或 WAV。', empty: '片段没有声音，请换一个文件。',
    unlock: '请点一下 ▶ 试听以启用声音。', failed: '无法播放，请检查音频输出。',
    unsaved: '设置未保存，请重试。', temporary: '设置仅在当前窗口有效。', silent: '音量为零，调高后可试听。',
  },
  en: {
    title: 'Finishing bell', enabled: 'Enable sounds', muted: 'Finishing bell muted',
    starHint: 'If you find this plugin useful, please give it a star.', starLink: 'Star on GitHub',
    starTarget: 'Opens the original GitHub repository in a new window',
    tone: 'Completed', approvalTone: 'Approval', errorTone: 'Error',
    quiet: 'Do not disturb', until: 'Quiet until', resume: 'End quiet time', minutes: ' min', hour: '1 hour',
    remaining: 'Remaining', expired: 'Quiet time ended. Your usual settings apply.', paused: 'Quiet time', foreground: 'Window focused',
    recent: 'Recent alerts', clear: 'Clear history', noEvents: 'No alerts in this window yet.',
    recentHint: `Last ${historyLimit} alerts in this window only. Select a session to open it.`,
    zeroGain: 'This sound is at 0%. Raise its volume in More settings to preview it.',
    mute: 'Mute session', unmute: 'Unmute', sessionMuted: 'Session muted', sessions: 'Session muting',
    chooseSession: 'Choose a main session to mute', unavailable: 'Session unavailable', noNavigation: 'Navigation unavailable in this version',
    muteHint: 'Muted sessions still appear in history. Clearing history keeps them muted.',
    master: 'Master volume', effective: 'Output', gainHint: 'Each sound scales the master volume. At 100% it matches the master. Output is capped at 200%.',
    quietScope: 'During quiet time', all: 'Mute all alerts', exceptErrors: 'Allow errors', completionOnly: 'Mute completions only',
    customTime: 'Custom duration (1–1440 min)', startQuiet: 'Start quiet time',
    minSeconds: 'Minimum turn duration', always: 'Any duration', sec: ' s',
    minHint: 'Only completed turns are filtered by elapsed time. Approvals and errors are unaffected.',
    soundHint: 'Uncheck an alert to mute it. Its sound stays available for preview.',
    legacyMute: 'Check a previously muted alert to restore its default sound before choosing or importing another.',
    classic: 'Original', wood: 'Wood block', drop: 'Water drop', wind: 'Wind chimes', off: 'Muted', custom: 'Custom',
    volume: 'Volume', preview: 'Preview', more: 'More settings', less: 'Fewer settings',
    hint: 'Main sessions · Changes save automatically', backgroundOnly: 'Only alert when the DSH window loses focus',
    approvalDelay: 'Approval delay', now: 'Immediately', seconds: ' s',
    delayHint: 'Approvals handled during the delay stay silent.', import: 'Import', replace: 'Replace', loading: 'Reading…',
    removeHint: 'Switching removes this custom clip.', confirm: 'Switch sound', cancel: 'Cancel',
    reset: 'Restore defaults', resetHint: 'This ends quiet time, unmutes all sessions, removes all custom clips, enables all alerts and resets volume, tones and preferences.', resetConfirm: 'Restore',
    formats: `Choose a supported audio file such as MP3, WAV or OGG up to ${maxFileMB} MB. The first ${clipSeconds} seconds are saved in the DSH configuration. Changing a sound removes its custom clip.`,
    tooLarge: `Trim the file to ${maxFileMB} MB or less.`, invalid: 'Cannot decode this file. Try MP3 or WAV.', empty: 'This clip is silent. Choose another file.',
    unlock: 'Click ▶ to preview a sound and enable audio.', failed: 'Check your audio output and try again.',
    unsaved: 'Changes not saved. Try again.', temporary: 'Changes apply to this window only.', silent: 'Raise the volume to preview a sound.',
  },
}

window.__ModuleLoader__.load({
  id,
  factory(require) {
    const React = require('react')
    const h = React.createElement
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(id, strings))
      const form = ctx.get('configForms')?.get(id) ?? ctx.get('settingsScope')?.bind({ namespace: id })
      const listeners = new Set()
      const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
      let state = { ...defaults, audioNotice: '', unsaved: false, imports: {}, recent: [] }
      const snapshot = () => state
      function update(fields) {
        state = { ...state, ...fields }
        for (const listener of listeners) listener()
      }
      const change = bindSettings(ctx, form, update)
      const play = createPlayer(ctx, audioNotice => update({ audioNotice }))
      const { ring, delay } = createAlerts(snapshot, update, play)
      watch(ctx, ring, delay, () => state.minSeconds)
      ctx.inject(['uiSession'], scope => watchApprovals(scope, ring, delay))

      // Repaint both surfaces at expiry. Playback checks the deadline even after sleep.
      ctx.effect(() => watchDeadline(subscribe, snapshot, () => update({})))

      // Both surfaces share one in-flight import per sound. Ignore decodes after unload.
      ctx.effect(() => () => { state = { ...state, imports: {} } })
      function importStatus(key, status) {
        update({ imports: { ...state.imports, [key]: status } })
      }
      async function load(key, file) {
        importStatus(key, 'loading')
        const result = await importClip(file)
        if (state.imports[key] !== 'loading') return
        importStatus(key, result.error)
        if (result.tone) change(key, result.tone)
      }

      function Volume({ label, field, value, output }) {
        const sliderId = React.useId()
        return h('div', { className: 'fb-row fb-volume' },
          h('label', { htmlFor: sliderId }, label),
          h('input', { id: sliderId, type: 'range', min: 0, max: maxVolume, value,
            'aria-valuetext': `${value}%`, onChange: e => change(field, e.target.valueAsNumber) }),
          h('output', { htmlFor: sliderId }, `${value}%`), output && h('span', null, output))
      }

      function Sound({ t, field, detailed, value, status, volume, gain, muted }) {
        const file = React.useRef(null)
        const [pending, setPending] = React.useState(null)
        React.useEffect(() => setPending(null), [value])
        const custom = value.startsWith(clipPrefix)
        const busy = status === 'loading'
        const action = busy ? 'loading' : custom ? 'replace' : 'import'
        function select(next) {
          setPending(null)
          importStatus(field)
          change(field, next)
        }
        return h('div', { className: 'fb-sound' },
          h('div', { className: detailed ? 'fb-row' : 'fb-row fb-quick' },
            h('label', { className: 'fb-name fb-check' },
              h('input', { type: 'checkbox', checked: !muted, disabled: busy,
                onChange: () => toggleSound(state, field, change) }), t(field)),
            h('select', { 'aria-label': t(field), value: custom ? 'custom' : value, disabled: busy || value === 'off',
              onChange: e => custom ? setPending(e.target.value) : select(e.target.value) },
              custom && h('option', { value: 'custom' }, t('custom')),
              value === 'off' && h('option', { value: 'off', disabled: true }, t('off')),
              toneIds.map(key => h('option', { key, value: key }, t(key)))),
            h('button', { type: 'button', title: t('preview'), 'aria-label': `${t('preview')} · ${t(field)}`,
              disabled: !volume || value === 'off' || busy, onClick: () => play(state, true, field) },
              h('svg', { viewBox: '0 0 12 12', width: 10, height: 10, 'aria-hidden': true },
                h('path', { d: 'M2.5 1.2v9.6L10 6z', fill: 'currentColor' })), detailed && t('preview')),
            detailed && h('button', { type: 'button', 'aria-label': `${t(action)} · ${t(field)}`, disabled: busy || value === 'off',
              onClick: () => { setPending(null); file.current.click() } }, t(action)),
            detailed && h('input', { type: 'file', hidden: true, ref: file, accept: 'audio/*,.mp3,.wav,.ogg,.m4a,.flac,.opus,.aac,.m4r',
              onChange: e => {
                const selected = e.target.files[0]
                e.target.value = ''
                if (selected) load(field, selected)
              } })),
          !detailed && gain === 0 && h('p', null, t('zeroGain')),
          detailed && h(Volume, { label: `${t(field)} · ${t('volume')}`, field: field + 'Volume', value: gain,
            output: `${t('effective')} ${Number(volume.toFixed(2))}%` }),
          pending && custom && h('div', { className: 'fb-row' },
            h('p', { role: 'status' }, `${t(pending)} · ${t('removeHint')}`),
            h('button', { type: 'button', onClick: () => setPending(null) }, t('cancel')),
            h('button', { type: 'button', onClick: () => select(pending) }, t('confirm'))),
          detailed && status && !busy && h('p', { role: 'alert' }, t(status)))
      }

      function quietLabel(t, s) {
        const end = new Date(s.quietUntil)
        const today = end.toDateString() === new Date().toDateString()
        const time = end.toLocaleString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit',
          ...(!today && { month: 'numeric', day: 'numeric' }) })
        return `${t('until')} ${time} · ${t(s.quietScope)}`
      }

      function Quiet({ t, s, detailed }) {
        const [duration, setDuration] = React.useState('25')
        const [, tick] = React.useReducer(n => n + 1, 0)
        const minutes = Number(duration)
        const { remaining, ended, next } = quietStatus(s.quietUntil)
        const active = remaining > 0
        React.useEffect(() => {
          if (!next) return
          const timer = setTimeout(tick, Math.max(0, next - Date.now()))
          return () => clearTimeout(timer)
        }, [next])
        const pause = n => change('quietUntil', Date.now() + n * 60000)
        return h('div', { className: 'fb-quiet' },
          h('div', { className: 'fb-row' },
            h('span', { role: 'status' }, active ? quietLabel(t, s) : t('quiet')),
            active ? h('button', { type: 'button', onClick: () => change('quietUntil', 0) }, t('resume'))
              : h('div', { className: 'fb-presets' }, [15, 30, 60].map(n =>
                h('button', { key: n, type: 'button', onClick: () => pause(n) }, n === 60 ? t('hour') : n + t('minutes')))),
          ),
          active && h('p', null, `${t('remaining')} ${remaining}${t('minutes')}`),
          ended && h('p', { role: 'status' }, t('expired')),
          !detailed && !active && s.quietScope !== 'all' && h('p', null, t(s.quietScope)),
          detailed && h('label', { className: 'fb-row' }, t('quietScope'),
            h('select', { value: s.quietScope, onChange: e => change('quietScope', e.target.value) },
              scopes.map(key => h('option', { key, value: key }, t(key))))),
          detailed && !active && h('div', { className: 'fb-row' },
            h('label', { className: 'fb-row' }, t('customTime'),
              h('input', { type: 'number', min: 1, max: 1440, value: duration, onChange: e => setDuration(e.target.value) })),
            h('button', { type: 'button', disabled: !Number.isInteger(minutes) || minutes < 1 || minutes > 1440,
              onClick: () => pause(minutes) }, t('startQuiet'))))
      }

      const sessions = ctx.sessions.list
      const followSessions = fn => sessions.subscribe(fn)
      const sessionSnapshot = () => sessions.getSnapshot()
      function SessionSettings({ t, s, showHistory }) {
        const { ids, byId } = React.useSyncExternalStore(followSessions, sessionSnapshot)
        const [show, setShow] = React.useState(false)
        const [failed, setFailed] = React.useState(false)
        const canOpen = !!ctx.get('uiWorkspace')?.openSession
        const title = id => byId[id]?.displayTitle || byId[id]?.title || id
        const toggle = id => change('mutedSessions', toggleSession(state.mutedSessions, id))
        function jump(id) {
          try { setFailed(!openSession(ctx, id)) } catch { setFailed(true) }
        }
        function muteButton(id) {
          const label = t(s.mutedSessions.includes(id) ? 'unmute' : 'mute')
          return h('button', { type: 'button', 'aria-label': `${label} · ${title(id)}`, onClick: () => toggle(id) }, label)
        }
        function record({ serial, id, time, key, elapsed, reason }) {
          const date = new Date(time)
          const duration = elapsed == null ? '' : Math.round(elapsed / 1000) + t('sec')
          const when = date.toDateString() === new Date().toDateString() ? date.toLocaleTimeString() : date.toLocaleString()
          const info = [when, t(key), duration,
            reason && t(reason === 'quiet' ? 'paused' : reason), !byId[id] && t('unavailable')].filter(Boolean).join(' · ')
          return h('li', { key: serial, className: 'fb-entry' },
            h('button', { type: 'button', className: 'fb-jump', title: `${title(id)} · ${date.toLocaleString()}`,
              disabled: !byId[id] || !canOpen, onClick: () => jump(id) },
              h('span', { className: 'fb-session' }, title(id)), h('span', { className: 'fb-meta' }, info)),
            (byId[id] || s.mutedSessions.includes(id)) && muteButton(id))
        }
        return h(React.Fragment, null,
          showHistory && h('section', { className: 'fb-recent', 'aria-label': t('recent') },
            h('div', { className: 'fb-row' }, h('strong', null, t('recent')),
              h('button', { type: 'button', disabled: !s.recent.length,
                onClick: () => { update({ recent: [] }); setFailed(false) } }, t('clear'))),
            h('p', null, t(!s.recent.length ? 'noEvents' : canOpen ? 'recentHint' : 'noNavigation')),
            failed && h('p', { role: 'status' }, t('unavailable')),
            !!s.recent.length && h('ol', { className: 'fb-log' }, s.recent.map(record))),
          h('button', { type: 'button', className: 'fb-more', 'aria-expanded': show, onClick: () => setShow(!show) },
            `${t('sessions')} (${s.mutedSessions.length})`, h('span', { 'aria-hidden': true }, show ? '−' : '+')),
          show && h('div', { className: 'fb-sessions' },
            h('p', null, t('muteHint')),
            h('select', { value: '', 'aria-label': t('chooseSession'), onChange: e => toggle(e.target.value) },
              h('option', { value: '', disabled: true }, t('chooseSession')),
              ids.filter(id => byId[id].origin !== 'subagent' && !s.mutedSessions.includes(id))
                .map(id => h('option', { value: id, key: id }, title(id)))),
            s.mutedSessions.map(id => h('div', { key: id, className: 'fb-entry' },
              h('span', { className: 'fb-session', title: title(id) }, title(id)), muteButton(id)))))
      }

      function Reset({ t, busy }) {
        const [confirm, setConfirm] = React.useState(false)
        function restore() {
          update({ imports: {} })
          restoreDefaults(state, change)
          setConfirm(false)
        }
        return h('div', { className: 'fb-reset' }, confirm
          ? h('div', { className: 'fb-row' },
            h('p', { role: 'status' }, t('resetHint')),
            h('button', { type: 'button', onClick: () => setConfirm(false) }, t('cancel')),
            h('button', { type: 'button', disabled: busy, onClick: restore }, t('resetConfirm')))
          : h('button', { type: 'button', disabled: busy, onClick: () => setConfirm(true) }, t('reset')))
      }

      function Preferences({ t, closePanel, view }) {
        const s = React.useSyncExternalStore(subscribe, snapshot)
        const compact = !!closePanel
        const [expanded, expand] = React.useState(false)
        const detailed = !compact || expanded
        function more() {
          if (expanded) expand(false)
          else if (!openPreferences(ctx, id, closePanel)) expand(true)
        }
        return h('section', { className: 'fb-settings', 'aria-label': t('title') },
          !compact && h('style', null, css),
          !compact && view !== 'summary' && h('div', { className: 'fb-row fb-star' },
            h('span', null, t('starHint')),
            h('a', { href: 'https://github.com/ComplicatedWinds/dsh-finishing-bell', target: '_blank', rel: 'noopener noreferrer',
              'aria-label': `${t('starLink')} · ${t('starTarget')}`, title: t('starTarget') },
              h('span', { 'aria-hidden': true }, '★'), t('starLink'), h('span', { 'aria-hidden': true }, '↗'))),
          h('div', { className: 'fb-row' }, h('strong', null, t(compact ? 'title' : 'enabled')),
            h('button', { className: 'fb-switch', type: 'button', role: 'switch', 'aria-label': t('enabled'),
              'aria-checked': s.enabled, onClick: () => change('enabled', !s.enabled) })),
          !compact && form && h('p', null, t('hint')),
          detailed && view !== 'summary' && h(SessionSettings, { t, s, showHistory: !compact }),
          h(Quiet, { t, s, detailed }),
          h(Volume, { label: t('master'), field: 'volume', value: s.volume }),
          detailed && h('p', null, t('gainHint')),
          detailed && h('p', null, t('soundHint')),
          alerts.map(field => h(Sound, { key: field, field, t, detailed, value: s[field], muted: isMuted(s, field),
            status: s.imports[field], volume: eventVolume(s, field), gain: s[field + 'Volume'] })),
          alerts.some(key => s[key] === 'off') && h('p', null, t('legacyMute')),
          (s.volume === 0 || s.audioNotice) && h('p', { role: 'status' }, t(s.volume === 0 ? 'silent' : s.audioNotice)),
          (!form || s.unsaved) && h('p', { role: 'status' }, t(form ? 'unsaved' : 'temporary')),
          compact && h('button', { type: 'button', className: 'fb-more', onClick: more,
            'aria-expanded': expanded ? true : undefined }, t(expanded ? 'less' : 'more'),
            h('span', { 'aria-hidden': true }, expanded ? '↑' : '→')),
          detailed && h(React.Fragment, null,
            h('p', null, t('formats')),
            h('label', { className: 'fb-row fb-delay' }, t('minSeconds'),
              h('select', { value: s.minSeconds, onChange: e => change('minSeconds', Number(e.target.value)) },
                thresholds.map(n => h('option', { key: n, value: n }, !n ? t('always') : n < 60 ? n + t('sec') : n / 60 + t('minutes'))))),
            h('p', null, t('minHint')),
            h('label', { className: 'fb-row fb-delay' }, t('approvalDelay'),
              h('select', { value: s.approvalDelay, onChange: e => change('approvalDelay', Number(e.target.value)) },
                delays.map(n => h('option', { key: n, value: n }, n ? n + t('seconds') : t('now'))))),
            h('p', null, t('delayHint')),
            h('label', { className: 'fb-check' }, h('input', { type: 'checkbox', checked: s.backgroundOnly,
              onChange: e => change('backgroundOnly', e.target.checked) }), t('backgroundOnly')),
            h(Reset, { t, busy: Object.values(s.imports).includes('loading') })))
      }

      function Bell({ t, above }) {
        const s = React.useSyncExternalStore(subscribe, snapshot)
        const trigger = React.useRef(null)
        const panel = React.useRef(null)
        const panelId = React.useId()
        const muted = !s.enabled || alerts.every(key => isMuted(s, key) || !eventVolume(s, key))
        const quiet = s.quietUntil > Date.now()
        const warning = !muted && s.audioNotice
        const label = [t(muted ? 'muted' : 'title'), quiet && quietLabel(t, s), warning && t(warning)].filter(Boolean).join(' · ')
        React.useLayoutEffect(() => attachPanel(trigger.current, panel.current, above), [above])
        return h(React.Fragment, null,
          h('style', null, css),
          h('button', { ref: trigger, className: 'fb-bell', type: 'button', title: label,
            'aria-label': label, 'aria-haspopup': 'dialog', 'aria-controls': panelId },
            h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor',
              strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              h('path', { d: 'M12 3v1m-6 6a6 6 0 0 1 12 0c0 5 2.5 5.5 2.5 7.5h-17C3.5 15.5 6 15 6 10ZM10 20a2.4 2.4 0 0 0 4 0' }),
              muted && h('path', { d: 'M3 3l18 18' })),
            warning ? h('span', { className: 'fb-warning', 'aria-hidden': true }, '!')
              : quiet && h('svg', { className: 'fb-clock', 'aria-hidden': true, viewBox: '0 0 14 14' },
                h('circle', { cx: 7, cy: 7, r: 6 }), h('path', { d: 'M7 3v4l3 2' }))),
          h('div', { ref: panel, id: panelId, popover: 'auto', role: 'dialog', 'aria-label': t('title'),
            className: above ? 'fb-panel fb-above' : 'fb-panel' }, h(Preferences, { t, closePanel: () => panel.current.hidePopover() })))
      }

      const config = 'plugins.bundle.config'
      ctx.slots.inject(config, () => ctx.slots.register({ name: config, key: id, locale: id }, Preferences))
      const add = name => ctx.slots.register({ name, id, locale: id, order: 20 },
        ({ t }) => h(Bell, { t, above: name === 'sidebar.footer.action' }))
      ctx.slots.inject('sidebar.footer.action', () => add('sidebar.footer.action'))
      ctx.slots.inject('settings.action', () => ctx.slots.spec('sidebar.footer.action') ? [] : add('settings.action'))
    }
    return { inject: ['slots', 'sessions', 'locale'], apply }
  },
})
