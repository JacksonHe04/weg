import type { MapModel, MapOptions, MapView } from './world/map.ts'

export type TimelineMode = 'present' | 'moment' | 'returning'
export type TimelineExitReason = 'space' | 'time' | 'manual'
export type WeatherId = 'sunny' | 'partly-cloudy' | 'overcast' | 'rain' | 'storm' | 'snow'
export type RarePhenomenonId = 'none' | 'dramatic-sunset' | 'clear-milkyway'
export type CameraMode = 'first' | 'third'

export interface MomentSpaceBounds {
  min: [number, number, number]
  max: [number, number, number]
  label?: string
}

export interface Moment {
  id: string
  world: string
  title: string
  creator: string
  entry: string
  behavior: string
  date?: string
  weather?: WeatherId
  rarePhenomenon?: RarePhenomenonId
  spaceBounds?: MomentSpaceBounds
  timeWindowMinutes?: number
  spawnLandmarkId?: string
}

export interface MovementModes {
  fly: boolean
  boost: boolean
  seated: boolean
  muted: boolean
  airborne: boolean
  swimming?: boolean
  cameraMode?: CameraMode
  driving?: boolean
  vehicleLabel?: string
}

export interface ClockMeta {
  date?: string
  shortDate?: string
  timeline?: TimelineMode
  fastForwarding?: boolean
}

interface TimeReading {
  minutes: number
  formatted: string
  date: string
  phase: string
}

export interface WorldControls {
  time?: {
    getWorldTime(): TimeReading | undefined
    setWorldTime(minutes: number): void
    getTimeScale(): number | null
    resetWorldTime(): TimeReading | undefined
  }
  weather?: {
    getWeather(): { id: WeatherId; label: string; rare: RarePhenomenonId } | undefined
    setWeather(id: WeatherId, options?: { rare?: RarePhenomenonId; immediate?: boolean }): void
  }
  map?: {
    model: MapModel
    openMap(): void
    closeMap(): void
    isMapOpen(): boolean
    teleportTo(landmarkId: string): boolean
  }
  releasePointerLock?(): void
}

export interface Stage extends WorldControls {
  enter(moment: Moment, options?: { timeline?: TimelineMode }): void
  dispose(): void
  returnToPresent?(): void
  onTimelineChange?(cb: (timeline: TimelineMode, reason?: TimelineExitReason) => void): () => void
  landToGround?(): void
  enterOverview?(): void
  setFlyMode?(on: boolean): void
  getFlyMode?(): boolean
  setBoostMode?(on: boolean): void
  getBoostMode?(): boolean
  getCameraMode?(): CameraMode
  setCameraMode?(mode: CameraMode): void
  toggleCameraMode?(): CameraMode
  captureScreenshot?(): string | null
  getMovementModes?(): MovementModes
  onMovementModeChange?(cb: (state: MovementModes) => void): () => void
  sitDown?(): void
  standUp?(): void
  toggleMute?(): boolean
}

export interface LoadProgress {
  scene: number
  picture: 'waiting' | 'drawing' | 'compiling' | 'painting' | 'done'
}

export interface HostHud {
  mountMap(options: MapOptions): MapView
  setClock(formatted: string, phase: string, onCycle?: () => void, meta?: ClockMeta): void
  clearClock(): void
  setHasMinimap(active: boolean): void
  setMapModalOpen(open: boolean): void
  setControlsReady?(ready: boolean): void
  setMovementModes?(state: MovementModes): void
  setTimeline?(timeline: TimelineMode, onReturnPresent?: () => void): void
  showLandmarkArrival?(name: string, subtitle?: string): void
}

export interface Host {
  root: HTMLElement
  signal: AbortSignal
  opening: boolean
  hud: HostHud
  takeOpeningAudio(): AudioContext | undefined
  progress(progress: LoadProgress): void
  bindInput(target: Window): void
  ready(revealed?: () => void): void
  fail(message: string): void
  notice(message: string): void
}

export interface World {
  id: string
  name: string
  prototype?: boolean
  entries: Record<string, string>
  behaviors: Record<string, string>
  load(): Promise<{ mount(host: Host): Stage }>
}
