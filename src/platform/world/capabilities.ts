import type { Stage } from '../world.ts'
export type { WorldControls } from '../world.ts'

export type Availability = 'unsupported' | 'pending' | 'ready'
export type WorldCapabilities = Readonly<ReturnType<typeof getCapabilities>>

export function getCapabilities(stage: Stage | undefined, ready: boolean, hasMap: boolean) {
  const status = (feature: unknown, enabled = ready): Availability =>
    !feature ? 'unsupported' : enabled ? 'ready' : 'pending'
  return {
    time: status(stage?.time),
    weather: status(stage?.weather),
    map: status(stage?.map, ready && hasMap),
    movement: status(stage?.getMovementModes || stage?.onMovementModeChange),
    // A world can report a pose without supporting any of the toolbar commands.
    overview: status(stage?.enterOverview),
    land: status(stage?.landToGround),
    fly: status(stage?.setFlyMode),
    boost: status(stage?.setBoostMode),
    camera: status(stage?.toggleCameraMode),
    mute: status(stage?.toggleMute),
    screenshot: status(stage?.captureScreenshot),
  }
}
