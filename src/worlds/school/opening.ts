import { MathUtils, type PerspectiveCamera } from 'three'
import { PLAYER_SEAT as seat } from '../../classroom/constants'

export const openingSeatPitch = .055
export function windowOpening(seconds: number) {
  return MathUtils.smoothstep(seconds, 5.7, 7.1) * (1 - MathUtils.smoothstep(seconds, 8.2, 9.6))
}

// Seconds, XYZ, yaw, pitch and vertical FOV. Slip through the lower sash of the
// corridor window, above the heads, then turn toward the board as the eye settles.
const shots = [
  [0,    47, 31, 45,     0.57, -.31, 57],
  [2.4, 34, 20, 22,      0.68, -.28, 57],
  [4.2, 18,  7,  6,      1.19, -.24, 62],
  [5.7,  9,  2.03, 1.5,  1.43, -.065, 66],
  [6.7, 5.7, 1.93, .79,  1.58, -.04, 69],
  [7.6, 3.7, 1.93, seat.seatEyeZ, 1.56, -.04, 70],
  [8.5, 1.7, 1.92, seat.seatEyeZ, 1.24, -.08, 71],
  [9.3, -.45, 1.91, seat.seatEyeZ, .75, -.11, 70],
  [10.1, -1.71, 1.85, seat.seatEyeZ, .12, -.065, 67],
  [11, seat.seatEyeX, seat.seatEyeY, seat.seatEyeZ, seat.initialYaw, openingSeatPitch, seat.fov],
] as const

export const openingDuration = shots[shots.length - 1][0]

// Monotone cubic interpolation eases at each reversal and keeps every
// coordinate inside its authored bounds at the railing, jamb and desks.
function tangent(before: number, after: number) {
  return before * after > 0 ? 2 * before * after / (before + after) : 0
}

export function frameOpening(camera: PerspectiveCamera, seconds: number) {
  const index = shots.findIndex(pose => pose[0] > seconds)
  const next = index < 0 ? shots.length - 1 : index
  const a = shots[next - 1], b = shots[next]
  const before = shots[next - 2], after = shots[next + 1]
  const step = b[0] - a[0]
  const t = Math.min(1, (seconds - a[0]) / step)
  const smooth = t * t * (3 - 2 * t)
  function sample(axis: 1 | 2 | 3 | 4 | 5 | 6) {
    const start = a[axis], end = b[axis]
    const rate = (end - start) / step
    const enter = before ? tangent((start - before[axis]) / (a[0] - before[0]), rate) : 0
    const leave = after ? tangent(rate, (after[axis] - end) / (after[0] - b[0])) : 0
    return MathUtils.lerp(start, end, smooth) + step * t * (1 - t) * (enter * (1 - t) - leave * t)
  }
  camera.position.set(sample(1), sample(2), sample(3))
  camera.rotation.set(sample(5), sample(4), 0, 'YXZ')
  const portrait = 1 - MathUtils.smoothstep(camera.aspect, .45, 1.15)
  camera.fov = sample(6) + portrait * 29 * (1 - MathUtils.smoothstep(seconds, 4.5, 9))
  camera.updateProjectionMatrix()
}
