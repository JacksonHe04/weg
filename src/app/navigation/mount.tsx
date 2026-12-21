import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { MomentCaption, MomentNavigation, type MomentView } from '../../features/moments'
import type { Move } from '../../platform/input'
import type { Snapshot } from '../../platform/session/snapshot'

export interface NavigationProps {
  pad: HTMLElement
  caption: HTMLElement
  selection: Snapshot<MomentView | undefined>
  move: Move
  toggleLike(): void
}

// Keep pointer capture on the stable nav element and animate the caption host.
export function NavigationPortals({ pad, caption, selection, move, toggleLike }: NavigationProps) {
  const view = useSyncExternalStore(selection.subscribe, selection.getSnapshot)
  if (!view) return null
  return (
    <>
      {createPortal(<MomentCaption {...view} />, caption)}
      {createPortal(<MomentNavigation view={view} move={move} toggleLike={toggleLike} />, pad)}
    </>
  )
}
