import type { RarePhenomenonId, Stage, WeatherId } from '../world.ts'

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
    openMap(): void
    closeMap(): void
    isMapOpen(): boolean
    teleportTo(landmarkId: string): boolean
  }
  releasePointerLock?(): void
}

export type Availability = 'unsupported' | 'pending' | 'ready'

export function getCapabilities(stage: (Stage & WorldControls) | undefined, ready: boolean, hasMap: boolean) {
  const status = (feature: unknown, enabled = ready): Availability =>
    !feature ? 'unsupported' : enabled ? 'ready' : 'pending'
  return {
    time: status(stage?.time),
    weather: status(stage?.weather),
    map: status(stage?.map, ready && hasMap),
    movement: status(stage?.getMovementModes || stage?.onMovementModeChange),
    mute: status(stage?.toggleMute),
    screenshot: status(stage?.captureScreenshot),
  }
}
