import { combineSignals } from './signals'
import { ArrowDown, ArrowUp, Bike, Hand, renderIcon } from './icons'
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
  syncModes: (modes: MovementModes) => void
  setInteractionTarget: (target: MobileInteractionTarget | null) => void
  setSceneReady: (ready: boolean) => void
  bindSceneWindow: (target: Window, signal?: AbortSignal) => void
  isTouchActive: () => boolean
  destroy: () => void
}

const HINT_STORAGE_KEY = 'weg.mobile.hint.v1'
const JOY_DEADZONE = 0.2
const JOY_SPRINT_ON = 0.82
const JOY_SPRINT_OFF = 0.72

function isSwimmingActive(modes: MovementModes, iframeWin: Window | null | undefined): boolean {
  const withSwim = modes as MovementModes & { swimming?: boolean }
  if (withSwim.swimming) return true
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

export function mountMobileControls(opts: MobileControlsOptions): MobileControlsController {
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

  const root = document.createElement('div')
  root.id = 'weg-mobile-controls'
  root.className = 'weg-mobile-controls'
  root.hidden = true
  root.setAttribute('aria-label', '移动端虚拟操控')
  root.innerHTML = `
    <div class="weg-mobile-hint" data-el="hint" hidden>左手摇杆移动 · 右屏滑动环顾 · 右下跳跃 / 交互</div>
    <div class="weg-joy-zone" data-el="joy-zone" aria-label="移动摇杆">
      <div class="weg-joy-ring" data-el="joy-ring">
        <div class="weg-joy-sprint-tag" aria-hidden="true">冲刺</div>
        <div class="weg-joy-knob" data-el="joy-knob"></div>
      </div>
    </div>
    <div class="weg-mobile-actions" data-el="actions">
      <button type="button" class="weg-touch-btn weg-touch-btn-sub" data-el="btn-descend" data-touch-action="descend" hidden aria-label="下降">
        <span class="weg-touch-icon"></span>
        <span class="weg-touch-label" data-el="descend-label">下降</span>
      </button>
      <button type="button" class="weg-touch-btn weg-touch-btn-veh" data-el="btn-vehicle" data-touch-action="vehicle" aria-label="载具或坐下 F">
        <span class="weg-touch-key">F</span>
        <span class="weg-touch-icon"></span>
        <span class="weg-touch-label" data-el="vehicle-label">载具</span>
      </button>
      <button type="button" class="weg-touch-btn weg-touch-btn-int" data-el="btn-interact" data-touch-action="interact" aria-label="情景交互 E">
        <span class="weg-touch-key">E</span>
        <span class="weg-touch-icon"></span>
        <span class="weg-touch-label" data-el="interact-label">交互</span>
      </button>
      <button type="button" class="weg-touch-btn weg-touch-btn-jump" data-el="btn-jump" data-touch-action="jump" aria-label="跳跃">
        <span class="weg-touch-icon"></span>
        <span class="weg-touch-label" data-el="jump-label">跳跃</span>
      </button>
    </div>
  `
  document.body.append(root)

  const q = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!
  const hintEl = q('[data-el="hint"]')
  const joyZone = q('[data-el="joy-zone"]')
  const joyRing = q('[data-el="joy-ring"]')
  const joyKnob = q('[data-el="joy-knob"]')
  const descendBtn = q<HTMLButtonElement>('[data-el="btn-descend"]')
  const descendLabel = q('[data-el="descend-label"]')
  const vehicleBtn = q<HTMLButtonElement>('[data-el="btn-vehicle"]')
  const vehicleLabel = q('[data-el="vehicle-label"]')
  const interactBtn = q<HTMLButtonElement>('[data-el="btn-interact"]')
  const interactLabel = q('[data-el="interact-label"]')
  const jumpBtn = q<HTMLButtonElement>('[data-el="btn-jump"]')
  const jumpLabel = q('[data-el="jump-label"]')

  renderIcon(descendBtn.querySelector('.weg-touch-icon')!, ArrowDown, 19, 2.2)
  renderIcon(vehicleBtn.querySelector('.weg-touch-icon')!, Bike, 19, 2.0)
  renderIcon(interactBtn.querySelector('.weg-touch-icon')!, Hand, 20, 2.0)
  renderIcon(jumpBtn.querySelector('.weg-touch-icon')!, ArrowUp, 24, 2.3)

  const heldKeys = new Set<string>()
  const releaseTimers = new Set<number>()
  let joyPointerId: number | null = null
  let joySprint = false
  let jumpHeld = false
  let descendHeld = false
  let hintTimer = 0

  function keyNameForCode(code: string): string {
    if (code === 'Space') return ' '
    if (code === 'ShiftLeft') return 'Shift'
    if (code.startsWith('Key')) return code.slice(3).toLowerCase()
    return code
  }

  function dispatchKey(type: 'keydown' | 'keyup', code: string) {
    const win = opts.getIframeWindow()
    if (!win) return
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
    if (down) {
      if (heldKeys.has(code)) return
      heldKeys.add(code)
      dispatchKey('keydown', code)
    } else {
      if (!heldKeys.has(code)) return
      heldKeys.delete(code)
      dispatchKey('keyup', code)
    }
  }

  function releaseAllVirtualKeys() {
    for (const timer of releaseTimers) {
      clearTimeout(timer)
    }
    releaseTimers.clear()
    for (const code of [...heldKeys]) {
      heldKeys.delete(code)
      dispatchKey('keyup', code)
    }
    jumpHeld = false
    descendHeld = false
    joySprint = false
    joyRing.classList.remove('is-sprinting', 'is-active')
    joyKnob.style.transform = 'translate3d(0px, 0px, 0)'
    joyPointerId = null
  }

  function emitTouchAction(action: string, phase: 'start' | 'end' | 'tap' = 'tap', targetLabel?: string) {
    const detail = { action, phase, targetLabel }
    try {
      window.dispatchEvent(new CustomEvent('weg:touch-action', { detail }))
    } catch {
      /* ignore */
    }
    const win = opts.getIframeWindow()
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
    hintEl.hidden = true
    try {
      localStorage.setItem(HINT_STORAGE_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  function syncIframeTouchFlag() {
    const win = opts.getIframeWindow()
    if (!win?.document?.body) return
    win.document.body.dataset.wegMobileHost = touchActive ? '1' : '0'
  }

  let lastVisible: boolean | null = null
  function refreshVisibility() {
    document.body.classList.toggle('weg-touch-active', touchActive)
    syncIframeTouchFlag()
    const visible = touchActive && sceneReady && !opts.isBlocked()
    if (lastVisible === visible) return
    lastVisible = visible
    root.hidden = !visible
    if (!visible) {
      releaseAllVirtualKeys()
      return
    }
    if (!hintDismissed) {
      hintEl.hidden = false
      if (!hintTimer) {
        hintTimer = window.setTimeout(dismissHint, 9000)
      }
    } else {
      hintEl.hidden = true
    }
  }

  function syncShiftKey() {
    if (descendHeld) {
      setVirtualKey('ShiftLeft', true)
      return
    }
    if (jumpHeld && (modes.fly || isSwimmingActive(modes, opts.getIframeWindow()))) {
      setVirtualKey('ShiftLeft', false)
      return
    }
    setVirtualKey('ShiftLeft', joySprint)
  }

  function refreshButtons() {
    const swimming = isSwimmingActive(modes, opts.getIframeWindow())
    const flying = Boolean(modes.fly)
    const driving = Boolean(modes.driving)

    if (flying) {
      jumpBtn.dataset.mode = 'fly'
      jumpLabel.textContent = '上升'
      jumpBtn.setAttribute('aria-label', '上升')
      descendBtn.hidden = false
      descendLabel.textContent = '下降'
      descendBtn.setAttribute('aria-label', '下降')
    } else if (swimming) {
      jumpBtn.dataset.mode = 'swim'
      jumpLabel.textContent = '上浮'
      jumpBtn.setAttribute('aria-label', '上浮')
      descendBtn.hidden = false
      descendLabel.textContent = '下潜'
      descendBtn.setAttribute('aria-label', '下潜')
    } else if (driving) {
      jumpBtn.dataset.mode = 'drive'
      jumpLabel.textContent = '刹车'
      jumpBtn.setAttribute('aria-label', '刹车')
      descendBtn.hidden = true
    } else {
      jumpBtn.dataset.mode = 'jump'
      jumpLabel.textContent = '跳跃'
      jumpBtn.setAttribute('aria-label', '跳跃')
      descendBtn.hidden = true
    }

    const eActive = Boolean(targetState.hasTarget && targetState.key === 'E' && targetState.label)
    interactBtn.classList.toggle('is-highlighted', eActive)
    interactLabel.textContent = eActive ? targetState.label.slice(0, 6) : '交互'

    const fActive = Boolean((targetState.hasTarget && targetState.key === 'F') || driving)
    vehicleBtn.classList.toggle('is-highlighted', fActive)
    if (driving) {
      vehicleLabel.textContent = '下车'
    } else if (targetState.hasTarget && targetState.key === 'F' && targetState.label) {
      vehicleLabel.textContent = targetState.label.slice(0, 6)
    } else if (modes.seated) {
      vehicleLabel.textContent = '起身'
    } else {
      vehicleLabel.textContent = '载具'
    }
  }

  function updateJoystick(clientX: number, clientY: number) {
    const rect = joyRing.getBoundingClientRect()
    const cx = rect.left + rect.width * 0.5
    const cy = rect.top + rect.height * 0.5
    const maxR = Math.max(24, rect.width * 0.39)
    let dx = clientX - cx
    let dy = clientY - cy
    const dist = Math.hypot(dx, dy)
    if (dist > maxR) {
      dx = (dx / dist) * maxR
      dy = (dy / dist) * maxR
    }
    const norm = Math.min(1, dist / maxR)
    const nx = dx / maxR
    const ny = dy / maxR

    joyKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`

    if (norm < JOY_DEADZONE) {
      setVirtualKey('KeyW', false)
      setVirtualKey('KeyS', false)
      setVirtualKey('KeyA', false)
      setVirtualKey('KeyD', false)
      joySprint = false
    } else {
      setVirtualKey('KeyW', ny < -0.24)
      setVirtualKey('KeyS', ny > 0.24)
      setVirtualKey('KeyA', nx < -0.24)
      setVirtualKey('KeyD', nx > 0.24)
      joySprint = joySprint ? norm >= JOY_SPRINT_OFF : norm >= JOY_SPRINT_ON
    }
    joyRing.classList.toggle('is-sprinting', joySprint)
    syncShiftKey()
  }

  function resetJoystick() {
    joyPointerId = null
    joySprint = false
    joyRing.classList.remove('is-active', 'is-sprinting')
    joyKnob.style.transform = 'translate3d(0px, 0px, 0)'
    setVirtualKey('KeyW', false)
    setVirtualKey('KeyS', false)
    setVirtualKey('KeyA', false)
    setVirtualKey('KeyD', false)
    syncShiftKey()
  }

  // Prevent browser scroll/zoom/callout on touch controls
  root.addEventListener(
    'touchstart',
    e => {
      e.preventDefault()
      e.stopPropagation()
      dismissHint()
    },
    { passive: false, signal },
  )

  joyZone.addEventListener(
    'pointerdown',
    e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      if (joyPointerId !== null) return
      e.preventDefault()
      e.stopPropagation()
      dismissHint()
      joyPointerId = e.pointerId
      joyRing.classList.add('is-active')
      try {
        joyZone.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      updateJoystick(e.clientX, e.clientY)
    },
    { signal },
  )

  joyZone.addEventListener(
    'pointermove',
    e => {
      if (e.pointerId !== joyPointerId) return
      e.preventDefault()
      e.stopPropagation()
      updateJoystick(e.clientX, e.clientY)
    },
    { signal },
  )

  const handleJoyEnd = (e: PointerEvent) => {
    if (e.pointerId !== joyPointerId) return
    e.preventDefault()
    e.stopPropagation()
    try {
      joyZone.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    resetJoystick()
  }
  joyZone.addEventListener('pointerup', handleJoyEnd, { signal })
  joyZone.addEventListener('pointercancel', handleJoyEnd, { signal })

  // Jump / Fly-up / Swim-up / Brake button
  let jumpPointerId: number | null = null
  const currentJumpAction = () => {
    if (modes.fly) return 'fly-up'
    if (isSwimmingActive(modes, opts.getIframeWindow())) return 'swim-up'
    if (modes.driving) return 'brake'
    return 'jump'
  }

  jumpBtn.addEventListener(
    'pointerdown',
    e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      e.preventDefault()
      e.stopPropagation()
      dismissHint()
      jumpPointerId = e.pointerId
      jumpHeld = true
      jumpBtn.classList.add('is-pressed')
      try {
        jumpBtn.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      syncShiftKey()
      setVirtualKey('Space', true)
      emitTouchAction(currentJumpAction(), 'start')
    },
    { signal },
  )

  const handleJumpEnd = (e: PointerEvent) => {
    if (e.pointerId !== jumpPointerId) return
    e.preventDefault()
    e.stopPropagation()
    jumpPointerId = null
    jumpHeld = false
    jumpBtn.classList.remove('is-pressed')
    try {
      jumpBtn.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    setVirtualKey('Space', false)
    syncShiftKey()
    emitTouchAction(currentJumpAction(), 'end')
  }
  jumpBtn.addEventListener('pointerup', handleJumpEnd, { signal })
  jumpBtn.addEventListener('pointercancel', handleJumpEnd, { signal })

  // Descend / Dive button (Fly or Swim)
  let descendPointerId: number | null = null
  const currentDescendAction = () => (isSwimmingActive(modes, opts.getIframeWindow()) ? 'swim-down' : 'fly-down')

  descendBtn.addEventListener(
    'pointerdown',
    e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      e.preventDefault()
      e.stopPropagation()
      dismissHint()
      descendPointerId = e.pointerId
      descendHeld = true
      descendBtn.classList.add('is-pressed')
      try {
        descendBtn.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      setVirtualKey('ShiftLeft', true)
      setVirtualKey('Space', true)
      emitTouchAction(currentDescendAction(), 'start')
    },
    { signal },
  )

  const handleDescendEnd = (e: PointerEvent) => {
    if (e.pointerId !== descendPointerId) return
    e.preventDefault()
    e.stopPropagation()
    descendPointerId = null
    descendHeld = false
    descendBtn.classList.remove('is-pressed')
    try {
      descendBtn.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    setVirtualKey('Space', false)
    syncShiftKey()
    emitTouchAction(currentDescendAction(), 'end')
  }
  descendBtn.addEventListener('pointerup', handleDescendEnd, { signal })
  descendBtn.addEventListener('pointercancel', handleDescendEnd, { signal })

  function triggerTapKey(code: 'KeyE' | 'KeyF', btn: HTMLButtonElement, action: string) {
    dismissHint()
    btn.classList.add('is-pressed')
    dispatchKey('keydown', code)
    emitTouchAction(action, 'tap', targetState.hasTarget ? targetState.label : undefined)
    const t = window.setTimeout(() => {
      releaseTimers.delete(t)
      btn.classList.remove('is-pressed')
      dispatchKey('keyup', code)
    }, 80)
    releaseTimers.add(t)
  }

  interactBtn.addEventListener(
    'pointerdown',
    e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      e.preventDefault()
      e.stopPropagation()
      triggerTapKey('KeyE', interactBtn, 'interact')
    },
    { signal },
  )

  vehicleBtn.addEventListener(
    'pointerdown',
    e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      e.preventDefault()
      e.stopPropagation()
      triggerTapKey('KeyF', vehicleBtn, 'vehicle')
    },
    { signal },
  )

  function activateFromTouch() {
    if (forceOff || touchActive) return
    touchActive = true
    refreshVisibility()
    refreshButtons()
  }

  window.addEventListener('touchstart', activateFromTouch, { passive: true, capture: true, signal })
  window.addEventListener('resize', () => {
    if (!forceOff && !touchActive && detectTouchCapable()) {
      touchActive = true
    }
    refreshVisibility()
    refreshButtons()
  }, { signal })
  window.addEventListener('blur', releaseAllVirtualKeys, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAllVirtualKeys()
  }, { signal })

  // Listen for iframe target updates (from runtime.ts)
  window.addEventListener(
    'weg:interaction-target',
    e => {
      const detail = (e as CustomEvent<MobileInteractionTarget | null>).detail
      targetState = detail ?? { hasTarget: false, key: null, label: '' }
      refreshButtons()
    },
    { signal },
  )

  refreshButtons()
  refreshVisibility()

  return {
    syncModes(next) {
      modes = next
      refreshButtons()
      refreshVisibility()
    },
    setInteractionTarget(target) {
      targetState = target ?? { hasTarget: false, key: null, label: '' }
      refreshButtons()
    },
    setSceneReady(ready) {
      sceneReady = ready
      refreshVisibility()
      refreshButtons()
    },
    bindSceneWindow(target, sceneSignal) {
      const bindSignal = sceneSignal ? combineSignals(signal, sceneSignal) : signal
      target.addEventListener('touchstart', activateFromTouch, { passive: true, capture: true, signal: bindSignal })
      syncIframeTouchFlag()
    },
    isTouchActive: () => touchActive,
    destroy() {
      clearTimeout(hintTimer)
      releaseAllVirtualKeys()
      ac.abort()
      root.remove()
      document.body.classList.remove('weg-touch-active')
    },
  }
}
