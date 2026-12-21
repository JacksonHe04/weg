import { createRef } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { isLocalDebugAllowed } from './localDebug'
import type { LocalDebugSectionHandle, LocalDebugSectionOptions } from './debugTypes'
import { createChannel, sameFields } from '../../platform/session/snapshot'
import { combineSignals } from '../../platform/signals'
import type { Moment, TimelineMode } from '../../platform/world'
import type { WorldControls } from '../../platform/world/capabilities'
import { readSettings } from './model'
import { SettingsPanel, type Overlay } from './SettingsPanel'

export interface SettingsPanelOptions {
  settingsBtn: HTMLButtonElement
  canSelectAvatar(): boolean
  getControls: () => WorldControls | undefined
  subscribeClock?: (notify: () => void) => () => void
  mountDebug(options: Omit<LocalDebugSectionOptions, 'getSchool'>): LocalDebugSectionHandle
  getTimeline: () => TimelineMode
  getActiveMoment: () => Moment
  getMoments: () => readonly Moment[]
  showPresent: () => void
  showMoment: (moment: Moment) => void
  captureScreenshot: (opts?: { pure?: boolean }) => void
  onClose?: () => void
  onOpen?: () => void
  onChangelogOpen?: () => void
  notice: (message: string) => void
}

export interface SettingsPanelController {
  isOpen(): boolean
  close(): void
  bindSceneWindow(target: Window, signal?: AbortSignal): void
  destroy(): void
}

// Keep the button in the static HUD. React owns its icon and both overlays.
export function mountSettingsPanel(opts: SettingsPanelOptions): SettingsPanelController {
  const { settingsBtn, getControls, notice } = opts
  const lifetime = new AbortController()
  const { signal } = lifetime
  const overlay = createChannel<Overlay>('closed')
  const display = createChannel(readSettings(undefined, 'present'))
  const panel = createRef<HTMLElement>()
  const debugSlot = createRef<HTMLDivElement>()
  const local = isLocalDebugAllowed()
  let debug: LocalDebugSectionHandle | undefined
  let scene: AbortController | undefined
  let unsubscribe: (() => void) | undefined
  let timer: number | undefined
  let openedByKeyboard = false

  const isOpen = () => overlay.read.getSnapshot() !== 'closed'
  function refresh() {
    if (overlay.read.getSnapshot() !== 'settings') return
    const next = readSettings(getControls(), opts.getTimeline())
    if (!sameFields(display.read.getSnapshot(), next)) display.publish(next)
  }

  function change(next: Overlay) {
    if (signal.aborted || !overlay.publish(next)) return
    unsubscribe?.()
    unsubscribe = undefined
    clearInterval(timer)
    const open = next === 'settings'
    settingsBtn.setAttribute('aria-pressed', String(open))
    settingsBtn.setAttribute('aria-expanded', String(open))
    if (next === 'closed') {
      opts.onClose?.()
      if ((openedByKeyboard || !opts.onClose) && !settingsBtn.hidden) {
        settingsBtn.focus({ preventScroll: true })
      }
      openedByKeyboard = false
      return
    }
    getControls()?.releasePointerLock?.()
    if (next === 'changelog') {
      opts.onChangelogOpen?.()
      return
    }
    unsubscribe = opts.subscribeClock?.(refresh)
    refresh()
    debug?.refresh(true)
    // Older adapters expose only getters. Live debug counters have their own cadence.
    if (!unsubscribe || debug) {
      timer = window.setInterval(() => {
        if (!unsubscribe) refresh()
        debug?.refresh()
      }, 260)
    }
    opts.onOpen?.()
  }

  const close = () => change('closed')
  function dismiss(event: KeyboardEvent) {
    if (!isOpen() || event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopImmediatePropagation()
    close()
  }

  const root = createRoot(settingsBtn)
  // The host may bind the scene immediately after mount, before the next paint.
  flushSync(() => root.render(
    <SettingsPanel canSelectAvatar={opts.canSelectAvatar} overlay={overlay.read} display={display.read} panel={panel} debugSlot={debugSlot}
      local={local} change={change} refresh={refresh} getControls={getControls} notice={notice} />,
  ))
  settingsBtn.title = local ? '设置（含本地开发调试）' : '设置 · 时间、天空与天气'
  settingsBtn.setAttribute('aria-label', '设置')
  settingsBtn.setAttribute('aria-pressed', 'false')
  settingsBtn.setAttribute('aria-expanded', 'false')
  settingsBtn.setAttribute('aria-controls', 'settings-panel')
  settingsBtn.setAttribute('aria-haspopup', 'dialog')
  if (local) settingsBtn.dataset.local = 'true'
  else delete settingsBtn.dataset.local

  if (local && panel.current && debugSlot.current) {
    debug = opts.mountDebug({
      container: debugSlot.current, panel: panel.current,
      getTimeline: opts.getTimeline, getActiveMoment: opts.getActiveMoment, getMoments: opts.getMoments,
      showPresent: opts.showPresent, showMoment: opts.showMoment, captureScreenshot: opts.captureScreenshot,
      notice,
      onRefresh() {
        refresh()
        debug?.refresh(true)
      },
      isPanelOpen: () => overlay.read.getSnapshot() === 'settings',
    })
  }
  settingsBtn.addEventListener('click', event => {
    if (!isOpen()) openedByKeyboard = event.detail === 0
    change(isOpen() ? 'closed' : 'settings')
  }, { signal })
  window.addEventListener('keydown', dismiss, { capture: true, signal })
  document.addEventListener('pointerdown', event => {
    if (overlay.read.getSnapshot() !== 'settings') return
    const target = event.target as Node | null
    if (!panel.current?.contains(target) && !settingsBtn.contains(target)) close()
  }, { capture: true, signal })

  return {
    isOpen, close,
    bindSceneWindow(target, sceneSignal) {
      if (signal.aborted || sceneSignal?.aborted) return
      scene?.abort()
      scene = new AbortController()
      const bound = sceneSignal ? combineSignals(scene.signal, sceneSignal) : scene.signal
      target.addEventListener('keydown', dismiss, { capture: true, signal: bound })
      target.addEventListener('pointerdown', close, { capture: true, signal: bound })
    },
    destroy() {
      if (signal.aborted) return
      close()
      lifetime.abort()
      scene?.abort()
      debug?.destroy()
      root.unmount()
      settingsBtn.removeAttribute('aria-controls')
      settingsBtn.removeAttribute('aria-haspopup')
    },
  }
}
