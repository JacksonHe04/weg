import * as T from 'three'
import { PLAYER_SEAT as seat } from '../../classroom/constants'
import { CAMPUS_CENTER_WORLD, clampToOuterRoadBoundary, grade, locate } from '../../classroom/site'

export const openingSeatPitch = 0.055

export interface OpeningTarget {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  fov: number
  seated?: boolean
  fly?: boolean
}

export type CameraArcPose = OpeningTarget

export interface OverviewPose {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  fov: number
}

export interface CameraArcTrajectory {
  readonly mode: 'descent' | 'ascent'
  readonly startPose: CameraArcPose
  readonly endPose: CameraArcPose
  readonly target: OpeningTarget
  readonly duration: number
  readonly startPosition: T.Vector3
  readonly campusCenter: T.Vector3
  readonly focusPoint: T.Vector3
  readonly control1: T.Vector3
  readonly control2: T.Vector3
  readonly endPosition: T.Vector3
}

/** Backward-compatible alias used by runtime.ts */
export type OpeningTrajectory = CameraArcTrajectory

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

function wrapAngleDelta(delta: number): number {
  let d = (delta + Math.PI) % (Math.PI * 2)
  if (d < 0) d += Math.PI * 2
  return d - Math.PI
}

function cinemaEase(u: number): number {
  const t = T.MathUtils.clamp(u, 0, 1)
  const s3 = t * t * (3 - 2 * t)
  const s5 = t * t * t * (t * (t * 6 - 15) + 10)
  return T.MathUtils.lerp(s3, s5, 0.65)
}

function cubicBezierPoint(
  p0: T.Vector3,
  p1: T.Vector3,
  p2: T.Vector3,
  p3: T.Vector3,
  t: number,
  out: T.Vector3,
): T.Vector3 {
  const it = 1 - t
  const b0 = it * it * it
  const b1 = 3 * it * it * t
  const b2 = 3 * it * t * t
  const b3 = t * t * t
  return out.set(
    b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
    b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z,
  )
}

// Fallback outward vector (center -> south-southeast) when user stands right on campus center.
const defaultRefWorld = locate([258, 435])

function getCampusCenterVec(): T.Vector3 {
  return new T.Vector3(CAMPUS_CENTER_WORLD[0], grade + 4.5, CAMPUS_CENTER_WORLD[1])
}

/**
 * Computes the automatic high-altitude campus overview camera pose from any player position:
 * extends along (fromPos - campusCenter), elevates well above the tallest buildings (~44m),
 * stays inside the outer-road air wall, and aims directly at the geometric campus center.
 */
export function computeOverviewPose(fromPos: { x: number; y: number; z: number }): OverviewPose {
  const campusCenterX = CAMPUS_CENTER_WORLD[0]
  const campusCenterY = grade + 4.5
  const campusCenterZ = CAMPUS_CENTER_WORLD[1]

  let vx = fromPos.x - campusCenterX
  let vz = fromPos.z - campusCenterZ
  let distToCenter = Math.hypot(vx, vz)

  if (distToCenter < 12) {
    vx = defaultRefWorld[0] - campusCenterX
    vz = defaultRefWorld[1] - campusCenterZ
    distToCenter = Math.hypot(vx, vz) || 1
  }
  const dirX = vx / distToCenter
  const dirZ = vz / distToCenter

  const extraBeyond = T.MathUtils.clamp(56 - distToCenter * 0.1, 30, 56)
  const startRadius = Math.max(138, distToCenter + extraBeyond)
  const pos2d = {
    x: campusCenterX + dirX * startRadius,
    y: campusCenterZ + dirZ * startRadius,
  }
  clampToOuterRoadBoundary(pos2d, 0.5)

  const y = Math.max(44, fromPos.y + 24)
  const dx = campusCenterX - pos2d.x
  const dy = campusCenterY - y
  const dz = campusCenterZ - pos2d.y
  const horiz = Math.max(0.001, Math.hypot(dx, dz))
  const yaw = Math.atan2(-dx, -dz)
  const pitch = T.MathUtils.clamp(Math.atan2(dy, horiz), -1.45, 1.45)

  return {
    x: pos2d.x,
    y,
    z: pos2d.y,
    yaw,
    pitch,
    fov: 56,
  }
}

/**
 * Shared cubic-Bezier sweeping arc builder used by:
 * 1. Initial page-load opening descent (overview -> target)
 * 2. Overview ascent button (ground/room -> overview)
 * 3. Land-to-ground button (aerial -> saved return pose or ground below)
 */
export function createSweepingArcTrajectory(
  startPose: CameraArcPose,
  endPose: CameraArcPose,
  options?: {
    mode?: 'descent' | 'ascent'
    duration?: number
    focusPoint?: T.Vector3
  },
): CameraArcTrajectory {
  const campusCenter = getCampusCenterVec()
  const mode = options?.mode ?? (endPose.y >= startPose.y ? 'ascent' : 'descent')
  const startPosition = new T.Vector3(startPose.x, startPose.y, startPose.z)
  const endPosition = new T.Vector3(endPose.x, endPose.y, endPose.z)

  // Always compute the graceful lateral orbit frame from the low/ground endpoint & high endpoint
  // so ascent and descent along the same pair follow a unified mirror-symmetric cinema crane path.
  const highPos = mode === 'descent' ? startPosition : endPosition
  const lowPos = mode === 'descent' ? endPosition : startPosition
  const lowPose = mode === 'descent' ? endPose : startPose

  let vx = lowPos.x - campusCenter.x
  let vz = lowPos.z - campusCenter.z
  let distToCenter = Math.hypot(vx, vz)
  if (distToCenter < 12) {
    vx = defaultRefWorld[0] - campusCenter.x
    vz = defaultRefWorld[1] - campusCenter.z
    distToCenter = Math.hypot(vx, vz) || 1
  }
  const dirX = vx / distToCenter
  const dirZ = vz / distToCenter

  const travelXZ = Math.hypot(highPos.x - lowPos.x, highPos.z - lowPos.z)
  const dropY = Math.abs(highPos.y - lowPos.y)
  const fwdX = -Math.sin(lowPose.yaw)
  const fwdZ = -Math.cos(lowPose.yaw)

  // Choose lateral orbit side so the sweep flows smoothly with the ground pose's gaze direction
  const cross = dirX * fwdZ - dirZ * fwdX
  const sideSign = cross >= 0 ? 1 : -1
  const sideX = -dirZ * sideSign
  const sideZ = dirX * sideSign

  // Scale lateral arc gracefully for both wide campus sweeps and near-vertical local landings
  const arcOffset =
    travelXZ >= 12
      ? T.MathUtils.clamp(travelXZ * 0.48, 22, 54)
      : T.MathUtils.clamp(dropY * 0.48, 3.2, 22)
  const approachBack =
    travelXZ >= 12
      ? T.MathUtils.clamp(travelXZ * 0.16, 3.8, 10.5)
      : T.MathUtils.clamp(dropY * 0.22, 2.2, 8.5)

  // High sweeping orbit arm
  const highArm = new T.Vector3(
    T.MathUtils.lerp(highPos.x, lowPos.x, 0.34) + sideX * arcOffset + dirX * (arcOffset * 0.12),
    T.MathUtils.lerp(highPos.y, lowPos.y, 0.24),
    T.MathUtils.lerp(highPos.z, lowPos.z, 0.34) + sideZ * arcOffset + dirZ * (arcOffset * 0.12),
  )

  // Low curved approach arm gently entering from behind/beside the ground view
  const lowArm = new T.Vector3(
    lowPos.x - fwdX * approachBack + sideX * (arcOffset * 0.26),
    lowPos.y + T.MathUtils.clamp((highPos.y - lowPos.y) * 0.16, 1.2, 6.0),
    lowPos.z - fwdZ * approachBack + sideZ * (arcOffset * 0.26),
  )

  const control1 = mode === 'descent' ? highArm : lowArm
  const control2 = mode === 'descent' ? lowArm : highArm

  const totalDist = Math.hypot(travelXZ, dropY)
  const defaultDuration =
    mode === 'ascent'
      ? T.MathUtils.clamp(2.0 + totalDist * 0.008, 2.2, 2.9)
      : T.MathUtils.clamp(1.6 + totalDist * 0.014, 1.8, 3.2)

  const focusPoint = options?.focusPoint ? options.focusPoint.clone() : campusCenter.clone()

  return {
    mode,
    startPose,
    endPose,
    target: endPose,
    duration: options?.duration ?? defaultDuration,
    startPosition,
    campusCenter,
    focusPoint,
    control1,
    control2,
    endPosition,
  }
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

const tmpPos = new T.Vector3()
const tmpStartLook = new T.Vector3()
const tmpEndLook = new T.Vector3()
const tmpLook = new T.Vector3()

export interface ArcSampleResult {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  fov: number
  u: number
}

/**
 * Evaluates a unified sweeping camera arc at `seconds` (0..trajectory.duration) with zero snap
 * at both start (u=0) and end (u=1). Used identically by opening, overview ascent, and landing.
 */
export function sampleCameraArc(
  seconds: number,
  trajectory: CameraArcTrajectory,
  aspect = 16 / 9,
  portraitBoost = false,
): ArcSampleResult {
  const { mode, startPose, endPose, duration, startPosition, focusPoint, control1, control2, endPosition } =
    trajectory
  const u = T.MathUtils.clamp(seconds / Math.max(0.001, duration), 0, 1)
  const s = cinemaEase(u)

  cubicBezierPoint(startPosition, control1, control2, endPosition, s, tmpPos)

  const cosStartP = Math.cos(startPose.pitch)
  tmpStartLook.set(
    startPosition.x - Math.sin(startPose.yaw) * cosStartP * 24,
    startPosition.y + Math.sin(startPose.pitch) * 24,
    startPosition.z - Math.cos(startPose.yaw) * cosStartP * 24,
  )

  const cosEndP = Math.cos(endPose.pitch)
  tmpEndLook.set(
    endPosition.x - Math.sin(endPose.yaw) * cosEndP * 24,
    endPosition.y + Math.sin(endPose.pitch) * 24,
    endPosition.z - Math.cos(endPose.yaw) * cosEndP * 24,
  )

  if (mode === 'descent') {
    const lookShift = T.MathUtils.smootherstep(u, 0.18, 0.86)
    tmpLook.copy(focusPoint).lerp(tmpEndLook, lookShift)
  } else {
    const lookShift = T.MathUtils.smootherstep(u, 0.14, 0.84)
    tmpLook.copy(tmpStartLook).lerp(focusPoint, lookShift)
  }

  const dx = tmpLook.x - tmpPos.x
  const dy = tmpLook.y - tmpPos.y
  const dz = tmpLook.z - tmpPos.z
  const horiz = Math.max(0.001, Math.hypot(dx, dz))
  const orbYaw = Math.atan2(-dx, -dz)
  const orbPitch = T.MathUtils.clamp(Math.atan2(dy, horiz), -1.45, 1.45)

  // Guarantee zero jump at u=0 (matches exact startPose) and exact lock at u=1 (matches exact endPose)
  const startBlend = T.MathUtils.smootherstep(u, 0.0, 0.24)
  const midYaw = startPose.yaw + wrapAngleDelta(orbYaw - startPose.yaw) * startBlend
  const midPitch = T.MathUtils.lerp(startPose.pitch, orbPitch, startBlend)

  const lockBlend = T.MathUtils.smootherstep(u, 0.58, 1.0)
  const yaw = midYaw + wrapAngleDelta(endPose.yaw - midYaw) * lockBlend
  const pitch = T.MathUtils.lerp(midPitch, endPose.pitch, lockBlend)

  const baseFov = T.MathUtils.lerp(startPose.fov, endPose.fov, T.MathUtils.smootherstep(u, 0.18, 0.94))
  const portrait = portraitBoost ? 1 - T.MathUtils.smoothstep(aspect, 0.45, 1.15) : 0
  const fov = baseFov + portrait * 24 * (1 - T.MathUtils.smoothstep(u, 0.45, 0.9))

  return {
    x: tmpPos.x,
    y: tmpPos.y,
    z: tmpPos.z,
    yaw,
    pitch,
    fov,
    u,
  }
}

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
