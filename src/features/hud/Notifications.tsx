import { useSyncExternalStore } from 'react'
import type { Snapshot } from '../../platform/session/snapshot'
import type { Arrival, Message } from '../../platform/session/feedback'

export interface NotificationProps {
  toast: Snapshot<Message<string> | undefined>
  arrival: Snapshot<Message<Arrival> | undefined>
}

export function Notifications({ toast, arrival }: NotificationProps) {
  const hint = useSyncExternalStore(toast.subscribe, toast.getSnapshot)
  const landmark = useSyncExternalStore(arrival.subscribe, arrival.getSnapshot)
  return (
    <>
      <div
        id="landmark-arrival"
        className={landmark?.visible ? 'landmark-arrival visible' : 'landmark-arrival'}
        aria-live="polite"
        hidden={!landmark}
      >
        <span className="landmark-arrival-eyebrow">{landmark?.value.subtitle}</span>
        <strong className="landmark-arrival-title">{landmark?.value.name}</strong>
      </div>
      <output aria-live="polite" className={hint?.visible ? 'hud-toast visible' : 'hud-toast'}>
        {hint?.value}
      </output>
    </>
  )
}
