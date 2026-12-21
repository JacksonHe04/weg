import { expect, test, vi } from 'vitest'
import { createChannel, sameFields, select } from '@/platform/session/snapshot'

test('a selector detaches cleanly across remounts and ignores unrelated frame updates', () => {
  const initial = { muted: false, heading: 0 }
  const channel = createChannel(initial)
  const mute = select(channel.read, state => state.muted)
  const listener = vi.fn(() => mute.getSnapshot())
  const release = mute.subscribe(listener)

  expect(channel.publish(initial)).toBe(false)
  for (let heading = 1; heading < 180; heading++) channel.publish({ muted: false, heading })
  expect(listener).not.toHaveBeenCalled()

  channel.publish({ muted: true, heading: 180 })
  release()
  channel.reset()
  const releaseAgain = mute.subscribe(listener)
  expect(mute.getSnapshot()).toBe(false)
  channel.publish({ muted: true, heading: 90 })
  channel.reset()
  releaseAgain()
  expect(listener.mock.results.map(call => call.value)).toEqual([true, true, false])
})

test('flat display snapshots compare values, including removed fields and explicit zero', () => {
  const previous: { time: string; progress?: number } = { time: '12:00', progress: 0 }
  expect(sameFields(undefined, previous)).toBe(false)
  expect(sameFields(previous, { ...previous })).toBe(true)
  expect(sameFields(previous, { time: '12:00' })).toBe(false)
  expect(sameFields(previous, { ...previous, progress: 1 })).toBe(false)
})
