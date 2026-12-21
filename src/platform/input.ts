export type Move = (axis: 'world' | 'moment', step: number) => void

export function navigation(move: Move, pad: HTMLElement, paused: () => boolean, loading: () => boolean, canMute: () => boolean, toggleMute: () => void) {
  const step = (x: number, y: number) => {
    if (Math.abs(x) > Math.abs(y)) move('moment', Math.sign(x))
    else move('world', Math.sign(y))
  }
  let x = 0, y = 0, last = -Infinity, selected = -Infinity, changed = false
  let start: PointerEvent | undefined
  let suppressClick = false
  pad.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    start = e
    suppressClick = false
    ;(e.target as Element).setPointerCapture(e.pointerId)
  })
  pad.addEventListener('pointercancel', () => { start = undefined })
  pad.addEventListener('pointerup', e => {
    if (start?.pointerId !== e.pointerId) return
    const dx = start.clientX - e.clientX, dy = start.clientY - e.clientY
    start = undefined
    suppressClick = Math.hypot(dx, dy) > 10
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 32) step(dx, dy)
  })
  pad.addEventListener('click', e => {
    if (suppressClick && e.detail) e.stopPropagation()
    suppressClick = false
  }, true)

  return (target: Window, signal?: AbortSignal) => {
    const blockedInput = (event: Event) => {
      const element = event.target as HTMLElement | null
      return paused() || !!element?.isContentEditable ||
        !!element?.closest?.('input, textarea, select, [role="textbox"], dialog, #settings-panel')
    }
    const blockedWheel = (event: Event) => {
      return blockedInput(event) || !!target.document.pointerLockElement
    }
    target.addEventListener('keydown', e => {
      if (blockedInput(e) || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      // The school opening handles M itself until the player has control.
      if (e.code === 'KeyM' && !loading() && canMute()) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) toggleMute()
        return
      }
      if (!/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation() // The school controller also binds the arrows.
      if (e.repeat) return
      const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight'
      move(horizontal ? 'moment' : 'world', /Up|Left/.test(e.key) ? -1 : 1)
    }, { capture: true, signal })
    target.addEventListener('wheel', e => {
      if (blockedWheel(e) || e.ctrlKey || e.metaKey || e.buttons) return
      e.preventDefault()
      // Event creation time survives render stalls and crossing an iframe boundary.
      const now = target.performance.timeOrigin + e.timeStamp
      if (now - last > 320 && now - selected > 680) {
        x = y = 0
        changed = false
      }
      last = now
      if (loading()) changed = true
      if (changed) return
      const scale = e.deltaMode === 0 ? 1 : e.deltaMode === 1 ? 18 : target.innerHeight
      x += (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * scale
      y += (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * scale
      if (Math.max(Math.abs(x), Math.abs(y)) < 36) return
      changed = true
      selected = now
      step(x, y)
    }, { capture: true, passive: false, signal })
  }
}
