import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { resolveCylinderContacts } from '../../src/engine/simulation/cylinderContacts.ts'
import {
  clearCharacterColliders, getCharacterColliders, registerCharacterCollider,
  removeCharacterCollider, resolveCharacterCollision, setCharacterColliderActive, upsertCharacterCollider,
} from '../../src/worlds/school/characters/characterCollision.ts'

const seat = { kind: 'seated', id: 'a', x: 0, z: 0, radius: 0.245, minY: 0, maxY: 1.5 }
const radius = 0.196
afterEach(() => clearCharacterColliders())

test('the engine resolves coincident cylinders without a school registry or input mutation', () => {
  const shape = Object.freeze({ x: 1, z: 2, minY: 0, maxY: 1, radius: 0.5 })
  const profile = {
    iterations: 3, bodyTopPadding: 0, bodyBottomPadding: 0,
    headTopPadding: 0, headBottomPadding: 0, eyeHalfHeight: 0, maxHeadOffset: 0,
    margin: (_, extra) => extra,
  }
  const solve = x => resolveCylinderContacts([shape], profile, x, 2, 0, 1, 1, 0.25, 0.25)
  assert.deepEqual(solve(1), { x: 2, z: 2, hit: true })
  assert.deepEqual(solve(2), { x: 2, z: 2, hit: false })
  assert.equal(getCharacterColliders().length, 0)
})

test('walking uses the exact seat radius and the leaning head only at eye level', () => {
  registerCharacterCollider({ ...seat, headX: 0, headZ: 0.25, headRadius: 0.24, headMinY: 1, headMaxY: 1.4 })
  assert.equal(resolveCharacterCollision(0.445, 0, 0, 1.54, radius).hit, false)
  assert.equal(resolveCharacterCollision(0, 0.6, 0, 1.54, radius).hit, true)
  assert.equal(resolveCharacterCollision(0, 0.6, 0, 0.5, radius).hit, false)
  assert.equal(resolveCharacterCollision(0, 0, 3.78, 5.32, radius).hit, false)
})

test('flight keeps a margin near heads but clears them at altitude', () => {
  registerCharacterCollider(seat)
  const fly = (height, nearMargin) =>
    resolveCharacterCollision(0.445, 0, 0, height, radius, { flying: true, nearMargin })
  assert.equal(fly(1.54).hit, true)
  assert.equal(fly(1.54, 0).hit, false)
  assert.equal(fly(3).hit, false)
})

test('moving, hiding and removing colliders updates the existing registry in place', () => {
  const walker = { ...seat, id: 'b', kind: 'walker', x: 2 }
  registerCharacterCollider(seat)
  registerCharacterCollider(walker)
  const reference = getCharacterColliders()[1]
  const hit = () => resolveCharacterCollision(1, 0, 0, 1.54, radius).hit
  assert.equal(hit(), false)
  upsertCharacterCollider({ ...walker, x: 1 })
  assert.equal(hit(), true)
  setCharacterColliderActive('b', false)
  assert.equal(hit(), false)
  removeCharacterCollider('a')
  assert.equal(getCharacterColliders()[0], reference)
  setCharacterColliderActive('b', true)
  assert.equal(hit(), true)
  clearCharacterColliders('walker')
  assert.equal(hit(), false)
})
