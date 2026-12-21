import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createQualitySampler } from '../../src/engine/rendering/adaptiveQuality.ts'

function frames(lowFps = 32) {
  let time = 1
  const sample = createQualitySampler(time, {
    windowMs: 500, warmupMs: 1200, maxGapMs: 450,
    lowFps, criticalFps: 18, highFps: 52,
    slowWindows: 2, fastWindows: 8, recoveryDelayMs: 12_000,
  })
  function window(count, canUpgrade = true) {
    const start = time
    for (let i = 1; i < count; i++) assert.equal(sample(start + i * 500 / count, canUpgrade), 0)
    time += 500
    return sample(time, canUpgrade)
  }
  sample(time, true)
  assert.equal(window(7), 0)
  assert.equal(window(7), 0)
  return { window, hide: () => sample(undefined, true), gap: ms => sample(time += ms, true) }
}

test('warmup rejects slow starts, then critical FPS drops a tier immediately', () => {
  const { window } = frames()
  assert.equal(window(9), 0) // 18 fps is slow, not critical
  assert.equal(window(9), 1)
  assert.equal(window(8), 1)
})

test('the device threshold is strict and neutral windows break slow streaks', () => {
  for (const threshold of [28, 32]) {
    const { window } = frames(threshold)
    assert.equal(window(threshold / 2 - 1), 0)
    assert.equal(window(threshold / 2), 0)
    assert.equal(window(threshold / 2 - 1), 0)
    assert.equal(window(threshold / 2 - 1), 1)
  }
})

test('a hidden frame or long gap discards a partial window, preserving slow history', () => {
  for (const hidden of [true, false]) {
    const { window, gap, hide } = frames()
    assert.equal(window(12), 0)
    if (hidden) hide()
    assert.equal(gap(hidden ? 100 : 451), 0)
    assert.equal(window(11), 1)
  }
})

test('recovery needs twelve seconds, eight fast windows and room to upgrade', () => {
  const { window } = frames()
  assert.equal(window(8), 1)
  for (let i = 0; i < 23 + 7; i++) assert.equal(window(26), 0)
  assert.equal(window(26), -1)
  for (let i = 0; i < 9; i++) assert.equal(window(30, false), 0)
  for (let i = 0; i < 7; i++) assert.equal(window(26), 0)
  assert.equal(window(25), 0)
  assert.equal(window(26), 0)
})
