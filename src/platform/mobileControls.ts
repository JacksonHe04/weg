import { combineSignals } from './signals.ts'
import { createChannel, sameFields } from './session/snapshot.ts'
import type { MovementModes } from './world'

export interface MobileInteractionTarget {
  hasTarget: boolean
  key: 'E' | 'F' | null
  label: string
}

export interface MobileControlsOptions {
  getIframeWindow: () => Window | null | undefined
  getMovementModes: () => MovementModes
  isBlocked: () => boolean
  onTouchAction?: (detail: { action: string; targetLabel?: string }) => void
}

export interface MobileControlsController {
  releaseInput(): void
  syncModes: (modes: MovementModes) => void
  setInteractionTarget: (target: MobileInteractionTarget | null) => void
  setSceneReady: (ready: boolean) => void
  bindSceneWindow: (target: Window, signal?: AbortSignal) => void
  isTouchActive: () => boolean
  destroy: () => void
}

const HINT_STORAGE_KEY = 'weg.mobile.hint.v1'
const JOY_SPRINT_ON = 0.82
const JOY_SPRINT_OFF = 0.72

function isSwimmingActive(modes: MovementModes, iframeWin: Window | null | undefined): boolean {
  if (modes.swimming !== undefined) return modes.swimming
  try {
    return Boolean(iframeWin?.document?.body?.classList.contains('swim-mode'))
  } catch {
    return false
  }
}

function detectTouchCapable(): boolean {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  if (params.get('touch') === '1') return true
  if (params.get('touch') === '0') return false
  if (window.matchMedia('(pointer: coarse)').matches) return true
  if (window.matchMedia('(any-pointer: coarse)').matches && Math.min(window.innerWidth, window.innerHeight) <= 1024) {
    return true
  }
  return 'ontouchstart' in window && navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) <= 1024
}

export type TouchPad = 'joystick' | 'jump' | 'descend' | 'interact' | 'vehicle'
type Mode = 'jump' | 'fly' | 'swim' | 'drive'

export function createMobileControls(opts: MobileControlsOptions) {
  const ac = new AbortController()
  const { signal } = ac
  const params = new URLSearchParams(window.location.search)
  const forceOff = params.get('touch') === '0'

  let touchActive = detectTouchCapable()
  let sceneReady = false
  let modes: MovementModes = opts.getMovementModes()
  let targetState: MobileInteractionTarget = { hasTarget: false, key: null, label: '' }
  let hintDismissed = false
  try {
    hintDismissed = localStorage.getItem(HINT_STORAGE_KEY) === '1'
  } catch {
    hintDismissed = false
  }

  let cancelPointers: ((verticalOnly?: boolean) => void) | undefined
  let scene: AbortController | undefined
  let sceneWindow: Window | undefined
  let releasing = false
  let mode = readMode()
  const heldKeys = new Map<string, Window>()
  const actions = new Map<TouchPad, string>()
  let joySprint = false
  let jumpHeld = false
  let descendHeld = false
  let hintTimer = 0
  const state = createChannel(snapshot())

  function readMode(): Mode {
    if (modes.fly) return 'fly'
    if (isSwimmingActive(modes, opts.getIframeWindow())) return 'swim'
    return modes.driving ? 'drive' : 'jump'
  }

  function snapshot() {
    const visible = touchActive && sceneReady && !opts.isBlocked()
    return { visible, touchActive, hint: visible && !hintDismissed, mode, seated: modes.seated, ...targetState }
  }

  function keyNameForCode(code: string): string {
    if (code === 'Space') return ' '
    if (code === 'ShiftLeft') return 'Shift'
    if (code.startsWith('Key')) return code.slice(3).toLowerCase()
    return code
  }

  function dispatchKey(type: 'keydown' | 'keyup', code: string) {
    const down = type === 'keydown'
    if (heldKeys.has(code) === down || (down && releasing)) return
    const win = down ? sceneWindow ?? opts.getIframeWindow() : heldKeys.get(code)
    if (!win) return
    // Send keyup to the original recipient, even during iframe replacement.
    if (down) heldKeys.set(code, win)
    else heldKeys.delete(code)
    try {
      const Ev = (win as Window & { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent || KeyboardEvent
      win.dispatchEvent(
        new Ev(type, {
          code,
          key: keyNameForCode(code),
          bubbles: true,
          cancelable: true,
        }),
      )
    } catch {
      /* ignore cross-window dispatch issues */
    }
  }

  function setVirtualKey(code: string, down: boolean) {
    dispatchKey(down ? 'keydown' : 'keyup', code)
  }

  function releaseAllVirtualKeys() {
    releasing = true
    cancelPointers?.()
    for (const code of [...heldKeys.keys()]) dispatchKey('keyup', code)
    jumpHeld = descendHeld = joySprint = false
    actions.clear()
    releasing = false
  }

  function emitTouchAction(action: string, phase: 'start' | 'end' | 'tap' = 'tap', targetLabel?: string) {
    const detail = { action, phase, targetLabel }
    try {
      window.dispatchEvent(new CustomEvent('weg:touch-action', { detail }))
    } catch {
      /* ignore */
    }
    const win = sceneWindow ?? opts.getIframeWindow()
    if (win) {
      try {
        const CustomEv = (win as Window & { CustomEvent: typeof CustomEvent }).CustomEvent || CustomEvent
        win.dispatchEvent(new CustomEv('weg:touch-action', { detail }))
      } catch {
        /* ignore */
      }
    }
    if (phase === 'start' || phase === 'tap') {
      opts.onTouchAction?.({ action, targetLabel })
    }
  }

  function dismissHint() {
    if (hintDismissed) return
    hintDismissed = true
    clearTimeout(hintTimer)
    refresh()
    try {
      localStorage.setItem(HINT_STORAGE_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  function syncIframeTouchFlag(win = sceneWindow ?? opts.getIframeWindow()) {
    try {
      const body = win?.document?.body
      if (body) body.dataset.wegMobileHost = cancelPointers && touchActive ? '1' : '0'
    } catch { /* The outgoing frame may have navigated away. */ }
  }

  function refresh() {
    const nextMode = readMode()
    if (mode !== nextMode) {
      // A held jump must not become brake, lift or dive when the mode changes.
      cancelPointers?.(true)
      mode = nextMode
      syncVertical()
    }
    const next = snapshot()
    if (sameFields(state.read.getSnapshot(), next)) return
    if (!next.visible) releaseAllVirtualKeys()
    if (next.hint && !hintTimer) hintTimer = window.setTimeout(dismissHint, 9000)
    state.publish(next)
  }

  function syncVertical() {
    // Flight uses Shift+Space to descend. Swimming uses Shift alone, Space wins.
    const shift = descendHeld || (joySprint && mode !== 'swim' && !(jumpHeld && mode === 'fly'))
    const space = descendHeld ? mode === 'fly' : jumpHeld
    setVirtualKey('ShiftLeft', shift)
    setVirtualKey('Space', space)
  }

  function joystick(nx: number, ny: number) {
    const norm = Math.hypot(nx, ny)
    setVirtualKey('KeyW', ny < -0.24)
    setVirtualKey('KeyS', ny > 0.24)
    setVirtualKey('KeyA', nx < -0.24)
    setVirtualKey('KeyD', nx > 0.24)
    joySprint = norm >= (joySprint ? JOY_SPRINT_OFF : JOY_SPRINT_ON)
    syncVertical()
    return joySprint && mode !== 'swim'
  }

  function press(pad: TouchPad) {
    dismissHint()
    if (pad === 'joystick') return
    if (pad === 'interact' || pad === 'vehicle') {
      const code = pad === 'vehicle' ? 'KeyF' : 'KeyE'
      // A tap is one edge-triggered command, with no delayed keyup to lose on blur.
      const label = targetState.hasTarget ? targetState.label : undefined
      setVirtualKey(code, true)
      setVirtualKey(code, false)
      emitTouchAction(pad, 'tap', label)
      return
    }
    const action = pad === 'descend'
      ? (mode === 'swim' ? 'swim-down' : 'fly-down')
      : ({ jump: 'jump', fly: 'fly-up', swim: 'swim-up', drive: 'brake' } as const)[mode]
    actions.set(pad, action)
    if (pad === 'jump') jumpHeld = true
    else descendHeld = true
    emitTouchAction(action, 'start')
    syncVertical()
  }

  function release(pad: TouchPad) {
    if (pad === 'joystick') {
      joystick(0, 0)
      return
    }
    const action = actions.get(pad)
    if (!action) return
    actions.delete(pad)
    if (pad === 'jump') jumpHeld = false
    else descendHeld = false
    emitTouchAction(action, 'end')
    syncVertical()
  }

  function activateFromTouch() {
    if (forceOff || touchActive) return
    touchActive = true
    refresh()
  }

  window.addEventListener('touchstart', activateFromTouch, { passive: true, capture: true, signal })
  window.addEventListener('resize', () => {
    releaseAllVirtualKeys()
    if (!touchActive && detectTouchCapable()) activateFromTouch()
  }, { signal })
  window.addEventListener('orientationchange', releaseAllVirtualKeys, { signal })
  window.addEventListener('blur', releaseAllVirtualKeys, { signal })
  window.addEventListener('pagehide', releaseAllVirtualKeys, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAllVirtualKeys()
  }, { signal })

  function setInteractionTarget(target: MobileInteractionTarget | null) {
    // CustomEvent.detail can be allocated in the scene's browsing context.
    targetState = target
      ? { hasTarget: target.hasTarget, key: target.key, label: target.label }
      : { hasTarget: false, key: null, label: '' }
    refresh()
  }

  window.addEventListener('weg:interaction-target', e => {
    setInteractionTarget((e as CustomEvent<MobileInteractionTarget | null>).detail)
  }, { signal })

  return {
    state: state.read,
    releaseInput: releaseAllVirtualKeys,
    press, release, joystick,
    canPress: () => !signal.aborted && touchActive && sceneReady && !opts.isBlocked(),
    connect(cancel: NonNullable<typeof cancelPointers>) {
      cancelPointers = cancel
      document.body.classList.add('weg-touch-active')
      syncIframeTouchFlag()
      return () => {
        releaseAllVirtualKeys()
        cancelPointers = undefined
        document.body.classList.remove('weg-touch-active')
        syncIframeTouchFlag()
      }
    },
    syncModes(next: MovementModes) {
      modes = next
      refresh()
    },
    setInteractionTarget,
    setSceneReady(ready: boolean) {
      const visible = touchActive && ready && !opts.isBlocked()
      if (sceneReady === ready && state.read.getSnapshot().visible === visible) return
      sceneReady = ready
      refresh()
    },
    bindSceneWindow(target: Window, sceneSignal?: AbortSignal) {
      scene?.abort()
      scene = new AbortController()
      const life = combineSignals(scene.signal, signal)
      const bindSignal = sceneSignal ? combineSignals(life, sceneSignal) : life
      if (bindSignal.aborted) return
      sceneWindow = target
      target.addEventListener('touchstart', activateFromTouch, { passive: true, capture: true, signal: bindSignal })
      target.addEventListener('blur', releaseAllVirtualKeys, { signal: bindSignal })
      target.addEventListener('pagehide', releaseAllVirtualKeys, { signal: bindSignal })
      target.addEventListener('orientationchange', releaseAllVirtualKeys, { signal: bindSignal })
      target.addEventListener('resize', releaseAllVirtualKeys, { signal: bindSignal })
      bindSignal.addEventListener('abort', () => {
        releaseAllVirtualKeys()
        sceneWindow = undefined
        sceneReady = false
        setInteractionTarget(null)
      }, { once: true })
      syncIframeTouchFlag(target)
      return bindSignal
    },
    isTouchActive: () => touchActive,
    destroy() {
      clearTimeout(hintTimer)
      releaseAllVirtualKeys()
      ac.abort()
    },
  }
}

export type MobileInput = ReturnType<typeof createMobileControls>
