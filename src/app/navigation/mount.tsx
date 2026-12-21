import { StrictMode } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { MomentCaption, MomentNavigation, type MomentView } from '../../features/moments/MomentNavigation'
import type { Move } from '../../platform/input'

// Both host nodes survive scene switches. Pointer capture and caption animations
// belong to their hosts, while React owns only their children.
export function mountNavigation(pad: HTMLElement, caption: HTMLElement, move: Move, toggleLike: () => void) {
  const root = createRoot(pad)
  if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
  return (view: MomentView) => {
    root.render(
      <StrictMode>
        {createPortal(<MomentCaption {...view} />, caption)}
        <MomentNavigation view={view} move={move} toggleLike={toggleLike} />
      </StrictMode>,
    )
  }
}
