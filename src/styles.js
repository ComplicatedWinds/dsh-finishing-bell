/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
export const css = `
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
`
