import type { MobileInput, TouchPad } from '../../platform/mobileControls'

// Keep drag updates out of React. Each pad and each pointer can own only one contact.
export function bindPointers(root: HTMLElement, input: MobileInput) {
  const ac = new AbortController()
  const { signal } = ac
  const ring = root.querySelector<HTMLElement>('.weg-joy-ring')!
  const knob = root.querySelector<HTMLElement>('.weg-joy-knob')!
  const contacts = new Map<number, { pad: TouchPad; node: HTMLElement }>()

  function move(e: PointerEvent) {
    if (contacts.get(e.pointerId)?.pad !== 'joystick') return
    e.preventDefault()
    const rect = ring.getBoundingClientRect()
    const x = e.clientX - rect.left - rect.width / 2
    const y = e.clientY - rect.top - rect.height / 2
    const radius = Math.max(24, rect.width * 0.39)
    const scale = Math.max(radius, Math.hypot(x, y))
    const sprint = input.joystick(x / scale, y / scale)
    knob.style.transform = `translate3d(${x / scale * radius}px, ${y / scale * radius}px, 0)`
    ring.classList.toggle('is-sprinting', sprint)
  }

  function release(id: number) {
    const contact = contacts.get(id)
    if (!contact) return
    contacts.delete(id)
    const { pad, node } = contact
    node.classList.remove('is-pressed')
    if (pad === 'joystick') {
      ring.classList.remove('is-active', 'is-sprinting')
      knob.style.transform = 'translate3d(0px, 0px, 0)'
    }
    try {
      if (node.hasPointerCapture?.(id)) node.releasePointerCapture(id)
    } catch { /* Capture may have ended during a focus change. */ }
    input.release(pad)
  }

  function cancel(verticalOnly = false) {
    for (const [id, { pad }] of contacts) {
      if (!verticalOnly || pad === 'jump' || pad === 'descend') release(id)
    }
  }

  root.addEventListener('touchstart', e => {
    e.preventDefault()
    e.stopPropagation()
  }, { passive: false, signal })
  root.addEventListener('click', e => {
    // Assistive activation and keyboard clicks have no preceding pointer event.
    if (e.detail !== 0 || !input.canPress()) return
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-touch-action]')
    if (!button || button.hidden) return
    const pad = button.dataset.touchAction as TouchPad
    for (const held of contacts.values()) if (held.pad === pad) return
    input.press(pad)
    input.release(pad)
  }, { signal })
  root.addEventListener('pointerdown', e => {
    if (!input.canPress() || e.button !== 0) return
    const node = (e.target as Element).closest<HTMLElement>('[data-touch-action], [data-el="joy-zone"]')
    if (!node || node.hidden) return
    e.preventDefault()
    e.stopPropagation()
    const pad = (node.dataset.touchAction ?? 'joystick') as TouchPad
    if (contacts.has(e.pointerId)) return
    for (const held of contacts.values()) if (held.pad === pad) return
    contacts.set(e.pointerId, { pad, node })
    try { node.setPointerCapture(e.pointerId) } catch { /* Window listeners handle release. */ }
    if (pad === 'joystick') ring.classList.add('is-active')
    else node.classList.add('is-pressed')
    input.press(pad)
    move(e)
  }, { signal })
  const end = (e: PointerEvent) => release(e.pointerId)
  root.addEventListener('pointermove', move, { signal })
  root.addEventListener('lostpointercapture', end, { signal })
  root.addEventListener('pointerout', e => {
    const node = contacts.get(e.pointerId)?.node
    if (node && !node.hasPointerCapture?.(e.pointerId) &&
        !(e.relatedTarget instanceof Node && node.contains(e.relatedTarget))) end(e)
  }, { signal })
  window.addEventListener('pointercancel', end, { capture: true, signal })
  window.addEventListener('pointerup', end, { capture: true, signal })
  const disconnect = input.connect(cancel)
  return () => {
    ac.abort()
    disconnect()
  }
}
