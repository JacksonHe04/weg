import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { DebugSection } from './DebugSection'
import type { LocalDebugSectionHandle, LocalDebugSectionOptions } from './debugTypes'

export function isLocalDebugAllowed(): boolean {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  if (params.get('prod') === '1' || params.get('localDebug') === '0') return false
  return Boolean(import.meta.env.DEV || ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname))
}

export function mountLocalDebugSection(opts: LocalDebugSectionOptions): LocalDebugSectionHandle {
  if (!isLocalDebugAllowed()) return { refresh() {}, isInputFocused: () => false, destroy() {} }
  const root = createRoot(opts.container)
  const lifetime = new AbortController()
  const { signal } = lifetime
  let revision = 0
  function refresh(forceInputs = false) {
    if (signal.aborted) return
    if (forceInputs) revision++
    const world = opts.isPanelOpen() ? opts.getSchool() : undefined
    root.render(createElement(DebugSection, {
      opts, revision, signal, stats: world?.getDebugStats(), camera: world?.getCameraState(),
      date: world?.getWorldTime()?.date, landmarks: world?.landmarks ?? [],
      timeline: opts.getTimeline(), activeId: opts.getActiveMoment().id, moments: opts.getMoments(),
    }))
  }
  refresh()
  return {
    refresh,
    isInputFocused() {
      const active = document.activeElement
      return !!active && opts.container.contains(active) && active.matches('input, select')
    },
    destroy() {
      if (signal.aborted) return
      lifetime.abort()
      root.unmount()
    },
  }
}
