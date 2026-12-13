import { MathUtils, type PerspectiveCamera } from 'three'
import { DOOR_SPECS, PLAYER_SEAT as seat } from '../../classroom/constants'

const front = DOOR_SPECS[0]
const doorway = (front.z0 + front.z1) / 2
const aisle = seat.standX
export const openingSeatPitch = .055
export const openDoorAt = 6.5
export const enterRoomAt = 9.7

// Seconds, XYZ, yaw, pitch and vertical FOV. Cross the arcade above its railing
// between the columns, then use the front door and the window-side aisle.
const shots = [
  [0,    47, 31, 45,     0.57, -.31, 57],
  [2.8,  34, 20, 22,     0.68, -.28, 57],
  [4.8,  18,  7,  6,     1.19, -.24, 62],
  [6.2,  10,  2, -1.5,   1.38, -.045, 67],
  [7.3, 5.8,  1.65, -2.5, 1.65, -.035, 74],
  [8.5, 4.8,  1.57, doorway, 1.57, -.015, 77],
  [enterRoomAt, 2.8, 1.57, doorway, 1.43, -.045, 77],
  [10.9, .9,  1.67, -3.47, 2.1, -.13, 76],
  [12.0, aisle, 1.67, -3.05, 3.04, -.08, 75],
  [13.8, aisle, 1.65, -.78, 3.50, -.06, 73],
  [15.0, aisle, 1.58, seat.seatEyeZ, 4.72, -.12, 69],
  [16.5, seat.seatEyeX, seat.seatEyeY, seat.seatEyeZ, 2 * Math.PI + seat.initialYaw, openingSeatPitch, seat.fov],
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
  camera.fov = sample(6) + portrait * 29 * (1 - MathUtils.smoothstep(seconds, 5, 12))
  camera.updateProjectionMatrix()
}
