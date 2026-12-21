import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadEntry } from '../../src/app/boot/loadEntry.ts'

test('a stalled entry module cannot mount a late form over the live campus', async () => {
  const download = Promise.withResolvers()
  let mounts = 0
  const result = loadEntry(() => download.promise, 5).then(module => module.mount())
  await assert.rejects(result, /timed out/)
  download.resolve({ mount: () => mounts++ })
  await Promise.resolve()
  assert.equal(mounts, 0)
})

test('form submission remains independent of the download deadline', async () => {
  const form = Promise.withResolvers()
  const module = await loadEntry(async () => ({ submit: () => form.promise }), 5)
  const submission = module.submit()
  setTimeout(() => form.resolve('ok'), 15)
  assert.equal(await submission, 'ok')
})
