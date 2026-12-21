import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MuteButton } from '../features/hud/MuteButton'
import type { MuteControl } from '../features/hud/mute'

export function mountHud(container: HTMLElement, control: MuteControl) {
  const root = createRoot(container)
  root.render(<StrictMode><MuteButton control={control} /></StrictMode>)
  if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
}
