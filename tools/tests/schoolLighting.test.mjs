import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { collectRoomLights, createLightingPass, createStreetLights } from '../../src/worlds/school/runtime/lighting.ts'

test('street lights share four nearest positions with weather and clear stale shader slots', () => {
  const rig = createStreetLights(-0.45)
  const lighting = { uLampPos: { value: Array.from({ length: 4 }, () => new T.Vector3()) }, uLampStrength: { value: 0 } }
  const poles = [[5, 0], [1, 0], [3, 0], [6, 0], [2, 0]]
  rig.updateStreetLights(poles, lighting, new T.Vector3(), 1)
  assert.deepEqual(rig.nearestLampPositions.map(v => v.x), [1, 2, 3, 5])
  assert.deepEqual(rig.streetLights.map(l => l.intensity), [26, 26, 18, 18].map(v => v * 0.08))
  assert.deepEqual(lighting.uLampPos.value, rig.nearestLampPositions)
  rig.updateStreetLights([[9, 2]], lighting, new T.Vector3(12, 0, 2), 0.5)
  assert.equal(lighting.uLampStrength.value, 0.5)
  assert.deepEqual(rig.streetLights.map(l => l.intensity), [13, 0, 0, 0])
  assert.deepEqual(rig.nearestLampPositions.slice(1).map(v => v.y), [-100, -100, -100])
  rig.updateStreetLights(poles, lighting, new T.Vector3(), 0.02)
  assert(rig.streetLights.every(l => l.intensity === 0))
  assert(lighting.uLampPos.value.every(v => v.y === -100))
})

test('room lighting excludes exterior fixtures and keeps displays and emergency lights separate', () => {
  const scene = new T.Scene()
  const broadcast = new T.Texture()
  const lit = () => new T.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 0.7 })
  const night = { windows: lit(), lamps: lit() }
  const display = lit(), emergency = lit(), ceiling = lit()
  display.map = broadcast
  emergency.userData.finish = 'emergency'
  scene.add(new T.Mesh(new T.BufferGeometry(), [night.windows, night.lamps, display, emergency, ceiling]))
  const lights = collectRoomLights(scene, night, broadcast)
  assert.deepEqual(lights.displays, [display])
  assert.deepEqual(lights.emergencyLights, [emergency])
  assert.deepEqual([...lights.indoorEmissive], [[display, 0.7], [ceiling, 0.7]])
})

test('host and standalone keep their own light distances, with an explicit outage override', () => {
  for (const [indoorDistance, outdoorDistance] of [[29, 92], [28, 88]]) {
    const sun = new T.DirectionalLight(), fill = new T.HemisphereLight(), fog = new T.FogExp2()
    const lightState = {
      fogColor: new T.Color(), sunColor: new T.Color(), fillColor: new T.Color(), fillGround: new T.Color(),
      sunDir: new T.Vector3(1, 0, 0), sunIntensity: 1, fillIntensity: 0.5, exposure: 1.4, shaftStrength: 0.3, duskWeight: 0,
    }
    let exposure
    const pass = createLightingPass({
      lightState, sun, fill, fog, indoorDistance, outdoorDistance,
      skySystem: { uniforms: { uLightning: { value: 0 } } },
      optics: { light(value) { exposure = value } },
    })
    const frame = { nightWeight: 0, overcastWeight: 0, stormWeight: 0, snowWeight: 0, fogDensity: 0.002, insideRoom: true }
    pass.tint(frame, 1)
    pass.expose(frame, 1)
    assert.equal(sun.position.x, indoorDistance)
    assert.equal(exposure.exposure, lightState.exposure)
    assert.equal(exposure.shaftStrength, 0.3)
    const night = { ...frame, stormWeight: 1, nightWeight: 0.96, insideRoom: false }
    pass.tint(night, 0.08, true)
    pass.expose(night, 0.08, true)
    assert.equal(sun.position.x, outdoorDistance)
    assert.equal(fill.intensity, 0.14)
    assert.equal(exposure.exposure, 1.1)
    assert.equal(exposure.shaftStrength, 0)
  }
})
