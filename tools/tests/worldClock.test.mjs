import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  evaluateFastForwardClock, formatWorldTime, getRealLocalEpochMs,
  makeCalendarEpochMs, todayEpochMs, WorldClock,
} from '../../src/engine/simulation/worldClock.ts'

test('calendar epochs encode local fields even when the local date differs from UTC', () => {
  const now = new Date(2024, 1, 29, 0, 3, 4, 512)
  assert.equal(getRealLocalEpochMs(now), Date.UTC(2024, 1, 29, 0, 3, 4, 512))
  assert.equal(todayEpochMs(13 * 60, now), Date.UTC(2024, 1, 29, 13))
  assert.equal(formatWorldTime(-0.5), '23:59:30')
  assert.equal(formatWorldTime(1440), '00:00:00')
})

test('the accelerated clock crosses midnight, clamps a suspended frame and respects pause', () => {
  const clock = new WorldClock(0, makeCalendarEpochMs(2024, 2, 29, 1439.5))
  for (let i = 0; i < 4; i++) clock.advance(0.25)
  assert.equal(clock.snapshot().dateTime, '2024.03.01 00:00:30')
  clock.advance(12)
  assert.equal(clock.snapshot().formatted, '00:00:45')
  clock.setPaused(true)
  clock.advance(0.25)
  assert.equal(clock.epochMs, Date.UTC(2024, 2, 1, 0, 0, 45))
  clock.setPaused(false)
  clock.advance(NaN)
  clock.advance(-1)
  assert.equal(clock.snapshot().formatted, '00:00:45')
  clock.setEpochMs(-1000)
  assert.equal(clock.snapshot().dateTime, '1969.12.31 23:59:59')
})

test('fast-forward sweeps five whole solar days and lands on the precise live instant', () => {
  const from = makeCalendarEpochMs(2021, 10, 1, 120)
  const end = makeCalendarEpochMs(2026, 12, 22, 540.5)
  const sample = t => evaluateFastForwardClock(from, end, 120, 540.5, t)
  assert.equal(sample(-1).displayEpochMs, from)
  assert.equal(sample(0.5).visualMinutes, 1050.25)
  let wraps = 0
  let last = sample(0)
  for (let i = 1; i <= 192; i++) {
    const now = sample(i / 192)
    if (now.visualMinutes < last.visualMinutes) wraps++
    last = now
  }
  assert.equal(wraps, 5)
  assert.equal(sample(0.999).displayEpochMs, end)
  assert.equal(sample(1.2).snapshot.dateTime, '2026.12.22 09:00:30')
})
