import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { overviewPose, sampleCameraArc, sweepingArc } from '../../src/engine/camera/arc.ts'

const frame = {
  center: new Vector3(10, 4, -8),
  fallbackXZ: [10, 100],
  overviewRadius: 130,
  overviewHeight: 50,
  overviewFov: 60,
  constrainXZ(point) { point.y = Math.min(105, point.y) },
}
const ground = { x: 10, y: 2, z: -8, yaw: 3.12, pitch: -0.05, fov: 72 }
const high = overviewPose(frame, ground)
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, x + ' differs from ' + y)

test('the overview uses the fallback direction, supplied boundary and altitude', () => {
  assert.deepEqual([high.x, high.y, high.z, high.fov], [10, 50, 105, 60])
  near(high.pitch, Math.atan2(4 - 50, 105 + 8))
  assert.equal(overviewPose(frame, { ...ground, y: 100 }).y, 124)
})

test('ascent and descent mirror each other and retain the endpoints across the yaw seam', () => {
  const up = sweepingArc(frame, ground, high)
  const down = sweepingArc(frame, high, ground)
  for (let i = 0; i <= 32; i++) {
    const forward = sampleCameraArc(up.duration * i / 32, up)
    const reverse = sampleCameraArc(down.duration * (1 - i / 32), down)
    for (const key of ['x', 'y', 'z']) near(forward[key], reverse[key])
  }
  for (const [time, expected] of [[-1, ground], [up.duration + 1, high]]) {
    const pose = sampleCameraArc(time, up)
    for (const key of ['x', 'y', 'z', 'pitch', 'fov']) near(pose[key], expected[key])
    near(Math.cos(pose.yaw - expected.yaw), 1)
  }
})

test('vertical landing respects duration and focus and eases out the portrait boost', () => {
  const focus = new Vector3(5, 0, -8)
  const arc = sweepingArc(frame, { ...ground, y: 80 }, ground, { focusPoint: focus, duration: 3 })
  focus.set(0, 0, 0)
  assert.deepEqual(arc.focusPoint.toArray(), [5, 0, -8])
  assert.equal(arc.duration, 3)
  assert.equal(sampleCameraArc(0, arc, 0.4, true).fov, ground.fov + 24)
  assert.equal(sampleCameraArc(3, arc, 0.4, true).fov, ground.fov)
  assert.equal(sampleCameraArc(1.5, arc).u, 0.5)
})
