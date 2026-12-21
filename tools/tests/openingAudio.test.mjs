import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bindOpeningAudio } from '../../src/app/boot/openingAudio.ts'

test('the loading gesture unlocks one context and transfers ownership only once', t => {
  const instances = []
  class AudioStub {
    constructor() { instances.push(this) }
    resumed = 0
    closed = 0
    async resume() { this.resumed++ }
    async close() { this.closed++ }
  }
  globalThis.window = { AudioContext: AudioStub }
  globalThis.AudioContext = AudioStub
  t.after(() => { delete globalThis.window; delete globalThis.AudioContext })
  const button = { setAttribute(key, value) { this[key] = value } }
  const audio = bindOpeningAudio(button)
  audio.prepare(false)
  assert(button.hidden)
  audio.prepare(true)
  assert(!button.hidden)
  assert.equal(instances.length, 0)
  button.onclick()
  assert.equal(instances[0].resumed, 1)
  assert.equal(button['aria-pressed'], 'true')
  button.onclick()
  assert.equal(instances[0].closed, 1)
  assert.equal(button['aria-pressed'], 'false')
  button.onclick()
  audio.release()
  audio.release()
  assert.equal(instances[1].closed, 1)
  assert.equal(audio.take(), undefined)
  audio.prepare(true)
  button.onclick()
  assert.equal(audio.take(), instances[2])
  assert.equal(audio.take(), undefined)
  audio.release()
  assert.equal(instances[2].closed, 0)
})
