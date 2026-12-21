import * as T from 'three'
import { PLAYER_SEAT as seat } from '../../classroom/constants'
import { computeOverviewPose, createSweepingArcTrajectory } from '../../classroom/cameraRig'
import { sampleCameraArc, type CameraArcPose } from '../../engine/camera/arc.ts'

export { computeOverviewPose, createSweepingArcTrajectory, sampleCameraArc, type CameraArcPose }
export type { ArcSampleResult, OverviewPose } from '../../engine/camera/arc.ts'
export type OpeningTarget = CameraArcPose
export type CameraArcTrajectory = ReturnType<typeof createSweepingArcTrajectory>
export type OpeningTrajectory = CameraArcTrajectory

export const openingSeatPitch = 0.055

export function defaultOpeningTarget(): OpeningTarget {
  return {
    x: seat.seatEyeX,
    y: seat.seatEyeY,
    z: seat.seatEyeZ,
    yaw: seat.initialYaw,
    pitch: openingSeatPitch,
    fov: seat.fov,
    seated: true,
    fly: false,
  }
}

export function windowOpening(_seconds: number): number {
  return 0
}

/**
 * Builds the universal page-load high-altitude sweeping arc opening trajectory for ANY target pose.
 * Shares the exact overview vantage and cubic-Bezier arc engine with enterOverview & landToGround.
 */
export function createOpeningTrajectory(target: OpeningTarget = defaultOpeningTarget()): OpeningTrajectory {
  const overview = computeOverviewPose(target)
  const startPose: CameraArcPose = {
    x: overview.x,
    y: overview.y,
    z: overview.z,
    yaw: overview.yaw,
    pitch: overview.pitch,
    fov: 54,
    seated: false,
    fly: true,
  }
  const travelXZ = Math.hypot(target.x - startPose.x, target.z - startPose.z)
  const duration = T.MathUtils.clamp(5.2 + travelXZ * 0.012, 5.4, 6.8)
  return createSweepingArcTrajectory(startPose, target, {
    mode: 'descent',
    duration,
  })
}

export const openingDuration = createOpeningTrajectory().duration

export function frameOpening(
  camera: T.PerspectiveCamera,
  seconds: number,
  trajectory: OpeningTrajectory = createOpeningTrajectory(),
): void {
  const sample = sampleCameraArc(seconds, trajectory, camera.aspect, true)
  camera.position.set(sample.x, sample.y, sample.z)
  camera.rotation.set(sample.pitch, sample.yaw, 0, 'YXZ')
  camera.fov = sample.fov
  camera.updateProjectionMatrix()
}
