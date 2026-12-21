import type { CameraMode, Moment, TimelineMode } from '../../platform/world'
import type { WorldControls } from '../../platform/world/capabilities'

interface DebugWorld {
  getCameraState(): {
    worldPos: { x: number; y: number; z: number }
    planPos: { e: number; v: number }
    yaw: number
    pitch: number
    fov: number
    cameraMode?: CameraMode
  } | undefined
  getDebugStats(): {
    fps: number
    drawCalls: number
    triangles: number
    personaMode: string
    timeScale: number | null
    noclip: boolean
    speedMultiplier: number
    zoneName: string
    vehicle: { mounted: boolean; label?: string }
  } | undefined
  getWeather: NonNullable<WorldControls['weather']>['getWeather']
  getWorldTime: NonNullable<WorldControls['time']>['getWorldTime']
  teleportTo: NonNullable<WorldControls['map']>['teleportTo']
  landmarks: readonly { id: string; shortName: string }[]
  getFlyMode(): boolean
  setFlyMode(enabled: boolean): void
  isAllowNoclip(): boolean
  setAllowNoclip(enabled: boolean): void
  setFovOverride(value: number | null): void
  setPose(x: number, z: number, yaw: number, pitch: number, seated: boolean, y: number, fly: boolean, fov: number | null): void
  setSpeedMultiplier(value: number): void
  setTimeScale(value: number | null): void
  setWorldEpochMs(epochMs: number): void
  setPersonaMode(mode: 'moment' | 'present'): void
}

export interface LocalDebugSectionOptions {
  container: HTMLElement
  panel: HTMLElement
  getSchool: () => DebugWorld | undefined
  getTimeline: () => TimelineMode
  getActiveMoment: () => Moment
  getMoments: () => readonly Moment[]
  showPresent: () => void
  showMoment: (moment: Moment) => void
  captureScreenshot: (opts?: { pure?: boolean }) => void
  notice: (message: string) => void
  onRefresh: () => void
  isPanelOpen: () => boolean
}

export interface LocalDebugSectionHandle {
  refresh(forceInputs?: boolean): void
  isInputFocused(): boolean
  destroy(): void
}
