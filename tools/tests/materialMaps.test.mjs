import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cloudNoiseData } from '../../src/engine/atmosphere/cloudNoise.ts'
import { encodeRoughness, encodeTiledNormals } from '../../src/engine/rendering/materialMaps.ts'

test('the normal field samples across both seams and leaves height data untouched', () => {
  const heights = Float32Array.of(0, 0, 1, 0, 0, 0, 1, 0, 0)
  const original = heights.slice()
  const data = encodeTiledNormals(heights, 3, 1)
  assert.deepEqual([...data.slice(0, 4)], [201, 201, 201, 255])
  assert.deepEqual([...data.slice(16, 20)], [128, 128, 255, 255])
  assert.deepEqual(heights, original)
})

test('roughness replicates clamped values into RGB without changing opacity', () => {
  const data = encodeRoughness(Float32Array.of(-1, 0.5, 1, 2), 2)
  assert.deepEqual([...data], [0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255, 255, 255, 255, 255])
})

test('cloud texture channels are deterministic for a supplied random stream', () => {
  const noise = () => cloudNoiseData(8, () => 0.5)
  const result = noise()
  assert.equal(result.length, 8 * 8 * 4)
  assert.deepEqual(result, noise())
  assert.deepEqual([...result.slice(0, 4)], [128, 65, 128, 128])
})
