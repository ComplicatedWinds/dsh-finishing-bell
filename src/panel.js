/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */

// Resolve on click because the plugin manager can load after the sidebar.
export function openPreferences(ctx, id, close) {
  const navigation = ctx.get('pluginNavigation')
  if (!navigation?.openBundle || !ctx.slots.spec('plugins.bundle.config')) return false
  close()
  navigation.openBundle(id)
  return true
}

// Keep the sidebar panel above the bell, even when its contents need to scroll.
export function panelLayout({ left, top, bottom }, { innerWidth, innerHeight }, above) {
  const gap = 8
  const width = Math.min(280, innerWidth - 2 * gap)
  const edge = (above ? innerHeight - top : bottom) + gap
  return {
    width: `${width}px`,
    left: `${Math.max(gap, Math.min(left, innerWidth - width - gap))}px`,
    [above ? 'bottom' : 'top']: `${edge}px`,
    maxHeight: `${innerHeight - edge - gap}px`,
  }
}

export function attachPanel(button, panel, above) {
  const view = button.ownerDocument.defaultView
  const position = () => Object.assign(panel.style, panelLayout(button.getBoundingClientRect(), view, above))
  function toggle({ newState }) {
    if (newState === 'open') {
      position()
      view.addEventListener('resize', position)
    } else view.removeEventListener('resize', position)
  }
  button.popoverTargetElement = panel
  panel.addEventListener('beforetoggle', toggle)
  return () => {
    panel.removeEventListener('beforetoggle', toggle)
    view.removeEventListener('resize', position)
  }
}
