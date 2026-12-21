import { useSyncExternalStore } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { IconButton } from '../../shared/ui/IconButton'
import { muteLabels, type MuteControl } from './mute'

export function MuteButton({ control }: { control: MuteControl }) {
  const muted = useSyncExternalStore(control.muted.subscribe, control.muted.getSnapshot)
  const availability = useSyncExternalStore(control.availability.subscribe, control.availability.getSnapshot)
  if (availability === 'unsupported') return null

  return (
    <IconButton
      id="btn-mute"
      className="hud-icon-btn"
      icon={muted ? VolumeX : Volume2}
      aria-pressed={muted}
      aria-keyshortcuts="M"
      disabled={availability !== 'ready'}
      onClick={control.toggle}
      {...muteLabels(muted, control.isTouch())}
    />
  )
}
