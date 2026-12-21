import * as T from 'three'

export interface CameraArcPose {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  fov: number
  seated?: boolean
  fly?: boolean
}

export type OverviewPose = Omit<CameraArcPose, 'seated' | 'fly'>

export interface ArcFrame {
  readonly center: T.Vector3
  readonly fallbackXZ: readonly [number, number]
  readonly overviewRadius: number
  readonly overviewHeight: number
  readonly overviewFov: number
  constrainXZ(point: { x: number; y: number }): void
}

export interface ArcOptions {
  mode?: 'descent' | 'ascent'
  duration?: number
  focusPoint?: T.Vector3
}

export interface CameraArcTrajectory {
  readonly mode: 'descent' | 'ascent'
  readonly startPose: CameraArcPose
  readonly endPose: CameraArcPose
  readonly target: CameraArcPose
  readonly duration: number
  readonly startPosition: T.Vector3
  readonly focusPoint: T.Vector3
  readonly control1: T.Vector3
  readonly control2: T.Vector3
  readonly endPosition: T.Vector3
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

// Pick a stable outward direction when the lower endpoint is near the center.
function orbitDirection(frame: ArcFrame, point: { x: number; z: number }) {
  let vx = point.x - frame.center.x
  let vz = point.z - frame.center.z
  let distToCenter = Math.hypot(vx, vz)
  if (distToCenter < 12) {
    vx = frame.fallbackXZ[0] - frame.center.x
    vz = frame.fallbackXZ[1] - frame.center.z
    distToCenter = Math.hypot(vx, vz) || 1
  }
  return { dirX: vx / distToCenter, dirZ: vz / distToCenter, distToCenter }
}

export function overviewPose(frame: ArcFrame, from: { x: number; y: number; z: number }): OverviewPose {
  const { dirX, dirZ, distToCenter } = orbitDirection(frame, from)
  const extraBeyond = T.MathUtils.clamp(56 - distToCenter * 0.1, 30, 56)
  const startRadius = Math.max(frame.overviewRadius, distToCenter + extraBeyond)
  const pos2d = {
    x: frame.center.x + dirX * startRadius,
    y: frame.center.z + dirZ * startRadius,
  }
  frame.constrainXZ(pos2d)

  const y = Math.max(frame.overviewHeight, from.y + 24)
  const dx = frame.center.x - pos2d.x
  const dy = frame.center.y - y
  const dz = frame.center.z - pos2d.y
  const horiz = Math.max(0.001, Math.hypot(dx, dz))
  const yaw = Math.atan2(-dx, -dz)
  const pitch = T.MathUtils.clamp(Math.atan2(dy, horiz), -1.45, 1.45)

  return {
    x: pos2d.x,
    y,
    z: pos2d.y,
    yaw,
    pitch,
    fov: frame.overviewFov,
  }
}

export function sweepingArc(
  frame: ArcFrame,
  startPose: CameraArcPose,
  endPose: CameraArcPose,
  options?: ArcOptions,
): CameraArcTrajectory {
  const mode = options?.mode ?? (endPose.y >= startPose.y ? 'ascent' : 'descent')
  const startPosition = new T.Vector3(startPose.x, startPose.y, startPose.z)
  const endPosition = new T.Vector3(endPose.x, endPose.y, endPose.z)

  // Always compute the graceful lateral orbit frame from the low/ground endpoint & high endpoint
  // so ascent and descent along the same pair follow a unified mirror-symmetric cinema crane path.
  const highPos = mode === 'descent' ? startPosition : endPosition
  const lowPos = mode === 'descent' ? endPosition : startPosition
  const lowPose = mode === 'descent' ? endPose : startPose

  const { dirX, dirZ } = orbitDirection(frame, lowPos)

  const travelXZ = Math.hypot(highPos.x - lowPos.x, highPos.z - lowPos.z)
  const dropY = Math.abs(highPos.y - lowPos.y)
  const fwdX = -Math.sin(lowPose.yaw)
  const fwdZ = -Math.cos(lowPose.yaw)

  // Choose lateral orbit side so the sweep flows smoothly with the ground pose's gaze direction
  const cross = dirX * fwdZ - dirZ * fwdX
  const sideSign = cross >= 0 ? 1 : -1
  const sideX = -dirZ * sideSign
  const sideZ = dirX * sideSign

  // Scale lateral arc gracefully for both wide sweeps and near-vertical local landings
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

  const focusPoint = (options?.focusPoint ?? frame.center).clone()

  return {
    mode,
    startPose,
    endPose,
    target: endPose,
    duration: options?.duration ?? defaultDuration,
    startPosition,
    focusPoint,
    control1,
    control2,
    endPosition,
  }
}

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
