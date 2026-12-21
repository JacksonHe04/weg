import { StrictMode, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowUp, Bike, Hand } from 'lucide-react'
import type { MobileInput } from '../../platform/mobileControls'
import sceneCss from './scene.css?inline'
import { bindPointers } from './pointers'

function MobileControls({ input }: { input: MobileInput }) {
  const root = useRef<HTMLDivElement>(null)
  const ui = useSyncExternalStore(input.state.subscribe, input.state.getSnapshot)
  useLayoutEffect(() => bindPointers(root.current!, input), [input])
  const jump = { fly: '上升', swim: '上浮', drive: '刹车', jump: '跳跃' }[ui.mode]
  const descend = ui.mode === 'swim' ? '下潜' : '下降'
  const driving = ui.mode === 'drive'
  const interact = ui.hasTarget && ui.key === 'E' && ui.label
  const vehicle = ui.hasTarget && ui.key === 'F'
  const vehicleLabel = driving ? '下车' : vehicle && ui.label ? ui.label : ui.seated ? '起身' : '载具'
  const actionLabel = interact || '交互'
  return (
    <div ref={root} id="weg-mobile-controls" className="weg-mobile-controls" hidden={!ui.visible} role="group" aria-label="移动端虚拟操控">
      <div className="weg-mobile-hint" data-el="hint" hidden={!ui.hint}>左手摇杆移动 · 右屏滑动环顾 · 右下跳跃 / 交互</div>
      <div className="weg-joy-zone" data-el="joy-zone" role="group" aria-label="移动摇杆">
        <div className="weg-joy-ring" data-el="joy-ring">
          <div className="weg-joy-sprint-tag" aria-hidden="true">冲刺</div>
          <div className="weg-joy-knob" data-el="joy-knob" />
        </div>
      </div>
      <div className="weg-mobile-actions" data-el="actions">
        <button type="button" className="weg-touch-btn weg-touch-btn-sub" data-el="btn-descend"
          data-touch-action="descend" hidden={ui.mode !== 'fly' && ui.mode !== 'swim'} aria-label={descend}>
          <span className="weg-touch-icon"><ArrowDown size={19} strokeWidth={2.2} /></span>
          <span className="weg-touch-label" data-el="descend-label">{descend}</span>
        </button>
        <button type="button" className={'weg-touch-btn weg-touch-btn-veh' + (vehicle || driving ? ' is-highlighted' : '')}
          data-el="btn-vehicle" data-touch-action="vehicle" aria-label={vehicleLabel} aria-keyshortcuts="F">
          <span className="weg-touch-icon"><Bike size={19} /></span>
          <span className="weg-touch-label" data-el="vehicle-label">{vehicleLabel.slice(0, 6)}</span>
        </button>
        <button type="button" className={'weg-touch-btn weg-touch-btn-int' + (interact ? ' is-highlighted' : '')}
          data-el="btn-interact" data-touch-action="interact" aria-label={actionLabel} aria-keyshortcuts="E">
          <span className="weg-touch-icon"><Hand size={20} /></span>
          <span className="weg-touch-label" data-el="interact-label">{actionLabel.slice(0, 6)}</span>
        </button>
        <button type="button" className="weg-touch-btn weg-touch-btn-jump" data-el="btn-jump"
          data-touch-action="jump" data-mode={ui.mode} aria-label={jump}>
          <span className="weg-touch-icon"><ArrowUp size={24} strokeWidth={2.3} /></span>
          <span className="weg-touch-label" data-el="jump-label">{jump}</span>
        </button>
      </div>
    </div>
  )
}

export function mount(input: MobileInput, scene: Document) {
  // The iframe may report zero safe-area insets even on a notched phone.
  const container = scene.createElement('div')
  const styles = scene.createElement('style')
  styles.textContent = sceneCss
  function applyInsets() {
    const host = getComputedStyle(document.documentElement)
    for (const name of ['--weg-safe-left', '--weg-safe-right', '--weg-safe-bottom', '--weg-surface-text']) {
      container.style.setProperty(name, host.getPropertyValue(name))
    }
    container.style.setProperty('--weg-controls-top', host.getPropertyValue('--top'))
  }
  applyInsets()
  window.addEventListener('resize', applyInsets)
  scene.head.append(styles)
  scene.body.append(container)
  const root = createRoot(container)
  root.render(<StrictMode><MobileControls input={input} /></StrictMode>)
  return () => {
    window.removeEventListener('resize', applyInsets)
    root.unmount()
    styles.remove()
    container.remove()
  }
}
