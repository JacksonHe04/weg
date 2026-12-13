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

export interface OpeningTrajectory {
  readonly target: OpeningTarget
  readonly duration: number
  readonly startPosition: T.Vector3
  readonly campusCenter: T.Vector3
  readonly control1: T.Vector3
  readonly control2: T.Vector3
  readonly endPosition: T.Vector3
}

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

export interface OverviewPose {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  fov: number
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
    fov: 58,
  }
}

/**
 * Builds a universal high-altitude sweeping arc opening trajectory for ANY target pose on campus:
 * - Computes vector from campus geometric center to target position
 * - Places start camera along that direction, elevated well above the tallest buildings (~43m+)
 * - Starts looking directly at the campus center to showcase the broadest campus vista
 * - Sweeps along a smooth C-infinity cubic Bezier lateral arc (never a straight stab or stiff polyline)
 *   straight through walls if indoors, landing seamlessly on the user's exact pose and orientation.
 */
export function createOpeningTrajectory(target: OpeningTarget = defaultOpeningTarget()): OpeningTrajectory {
  const campusCenter = new T.Vector3(CAMPUS_CENTER_WORLD[0], grade + 4.5, CAMPUS_CENTER_WORLD[1])
  const endPosition = new T.Vector3(target.x, target.y, target.z)

  let vx = target.x - campusCenter.x
  let vz = target.z - campusCenter.z
  let distToCenter = Math.hypot(vx, vz)

  if (distToCenter < 12) {
    vx = defaultRefWorld[0] - campusCenter.x
    vz = defaultRefWorld[1] - campusCenter.z
    distToCenter = Math.hypot(vx, vz) || 1
  }
  const dirX = vx / distToCenter
  const dirZ = vz / distToCenter

  // Start high above all 5-6 floor buildings (~21m roof) and far enough to frame the full campus
  const extraBeyondTarget = T.MathUtils.clamp(56 - distToCenter * 0.1, 30, 56)
  const startRadius = Math.max(138, distToCenter + extraBeyondTarget)
  const startY = Math.max(43, target.y + 24)
  const startPosition = new T.Vector3(
    campusCenter.x + dirX * startRadius,
    startY,
    campusCenter.z + dirZ * startRadius,
  )

  const travelXZ = Math.hypot(endPosition.x - startPosition.x, endPosition.z - startPosition.z)
  const fwdX = -Math.sin(target.yaw)
  const fwdZ = -Math.cos(target.yaw)

  // Choose lateral orbit side so the sweep flows smoothly into the user's final look direction
  const cross = dirX * fwdZ - dirZ * fwdX
  const sideSign = cross >= 0 ? 1 : -1
  const sideX = -dirZ * sideSign
  const sideZ = dirX * sideSign

  const arcOffset = T.MathUtils.clamp(travelXZ * 0.48, 22, 54)
  const approachBack = T.MathUtils.clamp(travelXZ * 0.16, 3.8, 10.5)

  // Control 1: high sweeping aerial orbit arm
  const control1 = new T.Vector3(
    T.MathUtils.lerp(startPosition.x, endPosition.x, 0.34) + sideX * arcOffset + dirX * (arcOffset * 0.12),
    T.MathUtils.lerp(startPosition.y, endPosition.y, 0.24),
    T.MathUtils.lerp(startPosition.z, endPosition.z, 0.34) + sideZ * arcOffset + dirZ * (arcOffset * 0.12),
  )

  // Control 2: graceful curved descent approaching from behind/beside the user's final view
  const control2 = new T.Vector3(
    endPosition.x - fwdX * approachBack + sideX * (arcOffset * 0.26),
    endPosition.y + T.MathUtils.clamp((startPosition.y - endPosition.y) * 0.15, 1.4, 6.0),
    endPosition.z - fwdZ * approachBack + sideZ * (arcOffset * 0.26),
  )

  const duration = T.MathUtils.clamp(5.2 + travelXZ * 0.012, 5.4, 6.8)

  return {
    target,
    duration,
    startPosition,
    campusCenter,
    control1,
    control2,
    endPosition,
  }
}

export const openingDuration = createOpeningTrajectory().duration

const tmpPos = new T.Vector3()
const tmpFinalLook = new T.Vector3()
const tmpLook = new T.Vector3()

export function frameOpening(
  camera: T.PerspectiveCamera,
  seconds: number,
  trajectory: OpeningTrajectory = createOpeningTrajectory(),
): void {
  const { target, duration, startPosition, campusCenter, control1, control2, endPosition } = trajectory
  const u = T.MathUtils.clamp(seconds / Math.max(0.001, duration), 0, 1)
  const s = cinemaEase(u)

  cubicBezierPoint(startPosition, control1, control2, endPosition, s, tmpPos)
  camera.position.copy(tmpPos)

  // Target gaze anchor 24m ahead of final pose along final (yaw, pitch)
  const cosP = Math.cos(target.pitch)
  tmpFinalLook.set(
    endPosition.x - Math.sin(target.yaw) * cosP * 24,
    endPosition.y + Math.sin(target.pitch) * 24,
    endPosition.z - Math.cos(target.yaw) * cosP * 24,
  )

  // Smoothly pan gaze from campus geometric center toward the user's final forward view
  const lookShift = T.MathUtils.smootherstep(u, 0.18, 0.86)
  tmpLook.copy(campusCenter).lerp(tmpFinalLook, lookShift)

  const dx = tmpLook.x - tmpPos.x
  const dy = tmpLook.y - tmpPos.y
  const dz = tmpLook.z - tmpPos.z
  const horiz = Math.max(0.001, Math.hypot(dx, dz))
  const orbYaw = Math.atan2(-dx, -dz)
  const orbPitch = T.MathUtils.clamp(Math.atan2(dy, horiz), -1.45, 1.45)

  // Final angular lock guarantees zero snap when handing control over at u = 1
  const lockBlend = T.MathUtils.smootherstep(u, 0.58, 1.0)
  const yaw = orbYaw + wrapAngleDelta(target.yaw - orbYaw) * lockBlend
  const pitch = T.MathUtils.lerp(orbPitch, target.pitch, lockBlend)

  camera.rotation.set(pitch, yaw, 0, 'YXZ')

  const portrait = 1 - T.MathUtils.smoothstep(camera.aspect, 0.45, 1.15)
  const baseFov = T.MathUtils.lerp(54, target.fov, T.MathUtils.smootherstep(u, 0.2, 0.95))
  camera.fov = baseFov + portrait * 24 * (1 - T.MathUtils.smoothstep(u, 0.45, 0.9))
  camera.updateProjectionMatrix()
}
