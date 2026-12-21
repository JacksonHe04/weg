import { StrictMode, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Notifications, Toolbar, WorldClock, type NotificationProps, type ToolbarProps, type WorldClockProps } from '../features/hud'
import { NavigationPortals, type NavigationProps } from './navigation/mount'
import type { MapHost } from '../features/minimap'
import type { Snapshot } from '../platform/session/snapshot'

function MapPortals({ host: { miniRef, modalRef }, visible }: { host: MapHost; visible: Snapshot<boolean> }) {
  const active = useSyncExternalStore(visible.subscribe, visible.getSnapshot)
  return createPortal(
    <>
      <div id="hud-minimap" hidden={!active} ref={miniRef} />
      <div id="hud-modal" ref={modalRef} />
    </>,
    document.body,
  )
}

interface HudOptions {
  map: Parameters<typeof MapPortals>[0]
  toolbar: ToolbarProps
  clock: WorldClockProps
  clockSlot: HTMLElement
  navigation: NavigationProps
  notifications: NotificationProps
  onError(): void
}

// This root is mounted once. Only leaf components subscribe to live snapshots.
export function mountHud(container: HTMLElement, options: HudOptions) {
  const root = createRoot(container, { onUncaughtError: options.onError })
  root.render(
    <StrictMode>
      <Toolbar {...options.toolbar} />
      {createPortal(<WorldClock {...options.clock} />, options.clockSlot)}
      {createPortal(<Notifications {...options.notifications} />, options.toolbar.effects)}
      <MapPortals {...options.map} />
      <NavigationPortals {...options.navigation} />
    </StrictMode>,
  )
  if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
}
