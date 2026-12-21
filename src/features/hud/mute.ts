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
    label: muted ? '已静音，点击开启声音' : '声音已开启，点击静音',
  }
}
