import type { Stage } from '../world.ts'
export type { WorldControls } from '../world.ts'

export type Availability = 'unsupported' | 'pending' | 'ready'

export function getCapabilities(stage: Stage | undefined, ready: boolean, hasMap: boolean) {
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
