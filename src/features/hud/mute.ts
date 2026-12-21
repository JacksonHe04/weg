import type { Snapshot } from '../../platform/session/snapshot'
import type { Availability } from '../../platform/world/capabilities'

export interface MuteControl {
  muted: Snapshot<boolean>
  availability: Snapshot<Availability>
  isTouch: () => boolean
  toggle: () => void
}

export function muteLabels(muted: boolean, touch: boolean) {
  return {
    title: (muted ? '取消静音' : '静音') + (touch ? '' : '（M）'),
    label: '静音',
  }
}
