import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createParseQueue } from '../../src/engine/assets/parseQueue.ts'
import { decodeTexture } from '../../src/engine/assets/textureDecode.ts'
import { buildRoomImpulse, crossfadeGains, duckGain, midiToHz } from '../../src/engine/sound/mix.ts'

test('a failed decode frees the slot and queued work respects the concurrency limit', async () => {
  const run = createParseQueue(2, Infinity, async () => {})
  const first = Promise.withResolvers()
  const second = Promise.withResolvers()
  const started = []
  const jobs = [first.promise, second.promise, 3].map((value, index) => run(async () => {
    started.push(index)
    return value
  }))
  assert.deepEqual(started, [0, 1])
  first.reject(Error('bad asset'))
  await assert.rejects(jobs[0], /bad asset/)
  assert.equal(await jobs[2], 3)
  second.resolve(2)
  assert.equal(await jobs[1], 2)
  assert.deepEqual(started, [0, 1, 2])
})

test('the texture decoder flips bitmap pixels once and closes the superseded bitmap', async t => {
  const saved = globalThis.createImageBitmap
  t.after(() => {
    if (saved) globalThis.createImageBitmap = saved
    else delete globalThis.createImageBitmap
  })
  let closed = 0
  const source = { width: 2048, height: 512, close() { closed++ } }
  const requests = []
  globalThis.createImageBitmap = async (_, options) => {
    requests.push(options)
    return requests.length === 1 ? source : { width: options.resizeWidth, height: options.resizeHeight }
  }
  const result = await decodeTexture(new Blob(), 512)
  assert.equal(closed, 1)
  assert.equal(result.flipY, false)
  assert.deepEqual(result.image, { width: 512, height: 128 })
  assert.equal(requests[0].imageOrientation, 'flipY')
  result.dispose()
})

test('crossfades resume at the current outgoing gain and ducking returns to unity', () => {
  const events = []
  const param = name => ({
    value: 0.6,
    cancelScheduledValues: time => events.push([name, 'cancel', time]),
    setValueAtTime: (...args) => events.push([name, 'set', ...args]),
    linearRampToValueAtTime: (...args) => events.push([name, 'ramp', ...args]),
    setTargetAtTime: (...args) => events.push([name, 'target', ...args]),
  })
  crossfadeGains(param('a'), param('b'), 2, 3)
  duckGain(param('mix'), 5, 0, 0)
  assert.deepEqual(events, [
    ['a', 'cancel', 2], ['b', 'cancel', 2], ['a', 'set', 0.6, 2], ['a', 'ramp', 0.0001, 5],
    ['b', 'set', 0.0001, 2], ['b', 'ramp', 1, 5], ['mix', 'cancel', 5],
    ['mix', 'target', 0.12, 5, 0.08], ['mix', 'target', 1, 5.4, 0.55],
  ])
})

test('stereo reverb allocates at the playback sample rate without requiring an audio device', () => {
  const context = {
    sampleRate: 8000,
    createBuffer(channels, frames) {
      const data = Array.from({ length: channels }, () => new Float32Array(frames))
      return { getChannelData: i => data[i] }
    },
  }
  const impulse = buildRoomImpulse(context, 0.25, () => 0.75)
  const left = impulse.getChannelData(0)
  assert.equal(left.length, 2000)
  assert.deepEqual(left, impulse.getChannelData(1))
  assert.ok(left.at(-1) < left[0])
  assert.equal(midiToHz(69), 440)
  assert.equal(midiToHz(81), 880)
})
