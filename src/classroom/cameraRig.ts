import { Vector3 } from 'three'
import { overviewPose, sweepingArc, type ArcFrame, type ArcOptions, type CameraArcPose } from '../engine/camera/arc.ts'
import { CAMPUS_CENTER_WORLD, clampToOuterRoadBoundary, grade, locate } from '../worlds/school/campus/site'

const campus: ArcFrame = {
  center: new Vector3(CAMPUS_CENTER_WORLD[0], grade + 4.5, CAMPUS_CENTER_WORLD[1]),
  fallbackXZ: locate([258, 435]),
  overviewRadius: 138,
  overviewHeight: 44,
  overviewFov: 56,
  constrainXZ: point => { clampToOuterRoadBoundary(point, 0.5) },
}

export function computeOverviewPose(from: { x: number; y: number; z: number }) {
  return overviewPose(campus, from)
}

export function createSweepingArcTrajectory(start: CameraArcPose, end: CameraArcPose, options?: ArcOptions) {
  const arc = sweepingArc(campus, start, end, options)
  return { ...arc, campusCenter: campus.center.clone() }
}
