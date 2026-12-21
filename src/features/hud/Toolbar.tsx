import { useSyncExternalStore, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownToLine, Bird, Camera, CornerUpRight, Eye, ScanEye, Video, Zap } from 'lucide-react'
import { IconButton } from '../../shared/ui/IconButton'
import type { Snapshot } from '../../platform/session/snapshot'
import type { TimelineMode } from '../../platform/world'
import type { Availability, WorldCapabilities } from '../../platform/world/capabilities'
import { MuteButton } from './MuteButton'
import type { MuteControl } from './mute'

export interface ToolbarProps {
  timeline: Snapshot<TimelineMode>
  capabilities: Snapshot<WorldCapabilities>
  airborne: Snapshot<boolean>
  flying: Snapshot<boolean>
  boost: Snapshot<boolean>
  thirdPerson: Snapshot<boolean>
  screenshot: Snapshot<Availability>
  shutter: Snapshot<number>
  effects: HTMLElement
  mute: MuteControl
  isTouch(): boolean
  reducedMotion(): boolean
  returnToPresent(): void
  toggleElevation(): void
  toggleFly(): void
  toggleBoost(): void
  toggleCameraMode(): void
  triggerScreenshot(): void
}

function useValue<T>(source: Snapshot<T>) {
  return useSyncExternalStore(source.subscribe, source.getSnapshot)
}

function ReturnButton({ timeline, returnToPresent }: ToolbarProps) {
  const current = useValue(timeline)
  return (
    <button
      id="btn-return-present"
      className="hud-pill hud-return-btn"
      type="button"
      hidden={current !== 'moment'}
      title="回到最新的现实世界"
      aria-label="回到现在"
      onClick={returnToPresent}
    >
      <span className="hud-btn-icon" aria-hidden>
        <CornerUpRight size={14} />
      </span>
      <span>回到现在</span>
    </button>
  )
}

function MovementButton({
  availability,
  ...props
}: ComponentProps<typeof IconButton> & { availability: Availability }) {
  if (availability === 'unsupported') return null
  return <IconButton {...props} className="hud-icon-btn" disabled={availability !== 'ready'} />
}

function MovementButtons(props: ToolbarProps) {
  const capabilities = useValue(props.capabilities)
  const airborne = useValue(props.airborne)
  const flying = useValue(props.flying)
  const boost = useValue(props.boost)
  const third = useValue(props.thirdPerson)
  const touch = props.isTouch()
  return (
    <>
      <MovementButton
        availability={airborne ? capabilities.land : capabilities.overview}
        id="btn-elevation"
        icon={airborne ? ArrowDownToLine : ScanEye}
        data-mode={airborne ? 'land' : 'overview'}
        onClick={props.toggleElevation}
        label={airborne ? '回到地面' : '俯瞰视角'}
        title={airborne ? '回到地面（下落至脚下地面/楼层）' : '俯瞰校园视角（最高点朝向校园中心）'}
      />
      <MovementButton
        availability={capabilities.fly}
        id="btn-fly"
        icon={Bird}
        aria-pressed={flying}
        onClick={props.toggleFly}
        label="飞行模式"
        aria-keyshortcuts="V"
        title={
          flying
            ? touch
              ? '关闭飞行模式'
              : '关闭飞行模式（V）'
            : touch
              ? '飞行模式（右下角上升 / 下降）'
              : '飞行模式（V 切换 · Space 上升 · Shift+Space 下降）'
        }
      />
      <MovementButton
        availability={capabilities.boost}
        id="btn-boost"
        icon={Zap}
        aria-pressed={boost}
        onClick={props.toggleBoost}
        title={boost ? '关闭加速模式' : '加速模式（高速移动）'}
        label="加速模式"
      />
      <MovementButton
        availability={capabilities.camera}
        id="btn-camera-mode"
        icon={third ? Video : Eye}
        aria-pressed={third}
        onClick={props.toggleCameraMode}
        label="第三视角"
        aria-keyshortcuts="P"
        title={
          third
            ? touch
              ? '第三视角跟随中'
              : '第三视角跟随中（P 切回第一视角）'
            : touch
              ? '第一视角，点击切换至第三视角'
              : '第一视角（P 切换）'
        }
      />
    </>
  )
}

function Screenshot({ screenshot, shutter, effects, reducedMotion, triggerScreenshot }: ToolbarProps) {
  const availability = useValue(screenshot)
  const shot = useValue(shutter)
  if (availability === 'unsupported') return null
  return (
    <>
      <IconButton
        key={shot}
        id="btn-screenshot"
        className={shot ? 'hud-icon-btn flash' : 'hud-icon-btn'}
        icon={Camera}
        title="截取当前画面"
        label="截图"
        disabled={availability !== 'ready'}
        onClick={triggerScreenshot}
      />
      {createPortal(
        <div
          key={shot}
          id="shutter-flash"
          className={shot && !reducedMotion() ? 'shutter-flash active' : 'shutter-flash'}
          aria-hidden
        />,
        effects,
      )}
    </>
  )
}

export function Toolbar(props: ToolbarProps) {
  return (
    <>
      <ReturnButton {...props} />
      <MovementButtons {...props} />
      <Screenshot {...props} />
      <span id="hud-mute">
        <MuteButton control={props.mute} />
      </span>
    </>
  )
}
