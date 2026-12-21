import { renderIcon, Volume2, VolumeX } from '../../platform/icons'
import { muteLabels, type MuteControl } from './mute'

// Temporary fallback for the HUD migration. Only one renderer owns this slot.
export function mountLegacyMute(container: HTMLElement, control: MuteControl) {
  const button = document.createElement('button')
  button.id = 'btn-mute'
  button.type = 'button'
  button.className = 'hud-icon-btn'
  button.onclick = control.toggle
  function refresh() {
    const availability = control.availability.getSnapshot()
    const muted = control.muted.getSnapshot()
    const { title, label } = muteLabels(muted, control.isTouch())
    button.hidden = availability === 'unsupported'
    button.disabled = availability !== 'ready'
    button.title = title
    button.setAttribute('aria-pressed', String(muted))
    button.setAttribute('aria-label', label)
    renderIcon(button, muted ? VolumeX : Volume2, 18, 1.85)
  }
  refresh()
  control.muted.subscribe(refresh)
  control.availability.subscribe(refresh)
  container.replaceChildren(button)
}
