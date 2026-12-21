import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorldSession } from '../../src/platform/session/worldSession.ts'
import { getCapabilities } from '../../src/platform/world/capabilities.ts'
import { mockWorld } from './mockWorld.mjs'

const moment = { id: 'one', world: 'mock', title: '', creator: '', entry: '', behavior: '' }
function setup(t, timeout) {
  const session = createWorldSession(timeout)
  t.after(session.leave)
  const events = []
  const log = name => () => events.push(name)
  const start = (mock, ready = log('ready')) => session.start(mock.world, moment, 'moment', {
    root: {}, opening: false,
    hud: {
      mountMap() { throw new Error('This mock world has no map') },
      setClock: log('clock'), clearClock: log('clear'),
      setHasMinimap: log('map'), setMapModalOpen: log('modal'),
      setMovementModes: log('movement'), setTimeline: log('timeline'),
      setControlsReady: log('controls'), showLandmarkArrival: log('arrival'),
    },
    takeOpeningAudio: log('audio'), notice: log('notice'), bindInput: log('input'),
    progress: log('progress'), ready, fail: log('fail'),
  })
  return { session, events, start }
}

test('commands act once and unrelated movement cannot invalidate mute', async t => {
  const { session, start, events } = setup(t)
  const mock = mockWorld()
  await start(mock)
  assert.equal(session.capabilities.getSnapshot().mute, 'pending')
  assert.equal(session.mute.toggle(), undefined)
  mock.ready()
  assert.equal(session.capabilities.getSnapshot().mute, 'ready')
  const muted = []
  const { subscribe, getSnapshot } = session.mute
  const stop = subscribe(() => muted.push(getSnapshot()))
  const before = session.movement.getSnapshot()
  mock.move({ fly: false })
  assert.equal(session.movement.getSnapshot(), before)
  const mutable = mock.move({ fly: true })
  mutable.fly = false
  assert.equal(session.movement.getSnapshot().fly, true)
  assert.ok(Object.isFrozen(session.movement.getSnapshot()))
  assert.equal(session.mute.toggle(), true)
  assert.equal(mock.toggles, 1)
  assert.deepEqual(events, ['controls', 'ready', 'movement', 'movement'])
  stop()
  mock.move({ muted: false })
  assert.deepEqual(muted, [true])
  session.stage.toggleMute = () => { throw Error('audio failed') }
  assert.equal(session.mute.toggle(), undefined)
  assert.equal(getSnapshot(), false)
  assert.equal(events.at(-1), 'notice')
})

test('movement reporting and individual toolbar commands are independent', async () => {
  const stage = (await mockWorld().world.load()).mount({})
  const reported = getCapabilities(stage, true, false)
  assert.equal(reported.movement, 'ready')
  const commands = {
    overview: 'enterOverview', land: 'landToGround', fly: 'setFlyMode', boost: 'setBoostMode', camera: 'toggleCameraMode',
  }
  for (const [action, method] of Object.entries(commands)) {
    assert.equal(reported[action], 'unsupported')
    const partial = { ...stage, [method]() {} }
    assert.equal(getCapabilities(partial, false, false)[action], 'pending')
    assert.deepEqual(getCapabilities(partial, true, false), { ...reported, [action]: 'ready' })
  }
})

test('deduplicates display updates and does not reallocate a snapshot per frame', async t => {
  const { session, start, events } = setup(t)
  const mock = mockWorld({ mute: false })
  await start(mock)
  const host = mock.host
  for (let i = 0; i < 2; i++) host.progress({ scene: 0.1, picture: 'drawing' })
  mock.ready()
  for (let i = 0; i < 2; i++) {
    host.hud.setClock('09:00', 'day', undefined, { date: '2026.12.22' })
    host.hud.setHasMinimap(true)
    host.hud.setControlsReady(true)
    mock.changeTimeline('returning')
  }
  const clock = session.clock.getSnapshot()
  host.hud.setClock('09:00', 'day', undefined, { date: '2026.12.22' })
  assert.equal(session.clock.getSnapshot(), clock)
  assert.ok(Object.isFrozen(clock))
  assert.equal(session.capabilities.getSnapshot().mute, 'unsupported')
  assert.equal(session.mute.toggle(), undefined)
  assert.deepEqual(events, ['progress', 'controls', 'ready', 'clock', 'map', 'timeline'])
})

test('selects Stage subscriptions when available and accepts HUD-only worlds', async t => {
  const { session, start, events } = setup(t)
  const current = mockWorld()
  await start(current)
  current.host.hud.setMovementModes({ muted: true })
  current.host.hud.setTimeline('present')
  assert.deepEqual(events, [])
  const legacy = mockWorld({ legacy: true })
  await start(legacy)
  legacy.move({ muted: true })
  legacy.changeTimeline('present')
  assert.equal(session.mute.getSnapshot(), true)
  assert.deepEqual(events, ['movement', 'timeline'])
})

test('A → B → A cancels pending imports and ignores callbacks after teardown', async t => {
  const { session, start, events } = setup(t)
  const a = mockWorld()
  const delayed = Promise.withResolvers()
  const b = mockWorld({ id: 'B', pending: delayed.promise })
  await start(a)
  const queuedMove = a.queuedMove
  const waitB = start(b)
  const next = mockWorld()
  await start(next)
  delayed.resolve()
  await waitB
  assert.equal(b.host, undefined)
  assert.ok(a.host.signal.aborted)
  queuedMove({ muted: true })
  a.host.hud.setClock('01:02', 'night')
  a.host.hud.setMapModalOpen(true)
  a.host.hud.showLandmarkArrival('Old stage')
  a.host.fail('late error')
  a.host.ready()
  a.host.notice('old')
  a.host.bindInput({})
  a.host.takeOpeningAudio()
  assert.deepEqual(events, [])
  assert.equal(session.mute.getSnapshot(), false)
  session.leave()
  session.leave()
  assert.equal(a.disposed, 1)
  assert.equal(next.disposed, 1)
  assert.equal(a.listeners + next.listeners, 0)
})

test('pending navigation and back/forward reuse the stage with the latest target', async t => {
  const { session, start } = setup(t)
  const delayed = Promise.withResolvers()
  const mock = mockWorld({ pending: delayed.promise })
  const opening = start(mock)
  const other = { ...moment, id: 'two' }
  session.enter(other, 'present')
  delayed.resolve()
  await opening
  session.enter(moment, 'moment')
  session.enter(other, 'present')
  assert.deepEqual(mock.entries, [['two', 'present'], ['one', 'moment'], ['two', 'present']])
  assert.equal(mock.disposed, 0)
})

test('failed import, failed mount and timed-out scene permit a clean retry', async t => {
  const { session, start, events } = setup(t, 5)
  await start(mockWorld({ pending: Promise.reject(Error('offline')) }))
  const broken = mockWorld({ failInMount: true })
  await start(broken)
  assert.equal(broken.disposed, 1)
  assert.deepEqual(broken.entries, [])
  const stalled = mockWorld()
  await start(stalled)
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(stalled.disposed, 1)
  assert.equal(session.active, false)
  const retry = mockWorld()
  await start(retry)
  retry.ready()
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(session.active, true)
  assert.deepEqual(events, ['fail', 'fail', 'fail', 'controls', 'ready'])
})

test('a hidden minimap cannot hide active controls, and ready respects explicit pending controls', async t => {
  const { session, start, events } = setup(t)
  const mock = mockWorld()
  await start(mock)
  const { hud } = mock.host
  hud.setControlsReady(false)
  mock.host.ready()
  assert.equal(session.capabilities.getSnapshot().mute, 'pending')
  hud.setControlsReady(true)
  hud.setHasMinimap(true)
  hud.setHasMinimap(false)
  assert.equal(session.capabilities.getSnapshot().mute, 'ready')
  assert.equal(session.minimap.getSnapshot(), false)
  assert.equal(session.controlsReady.getSnapshot(), true)
  assert.deepEqual(events, ['ready', 'controls', 'map', 'map'])
  const legacy = mockWorld({ legacy: true })
  await start(legacy)
  legacy.host.ready()
  assert.equal(session.capabilities.getSnapshot().mute, 'ready')
})

test('a failed handoff restores retry without tearing down a newer scene', async t => {
  const { start, session, events } = setup(t)
  const failed = mockWorld()
  await start(failed, async () => { throw Error('handoff') })
  failed.ready()
  await Promise.resolve()
  assert.equal(failed.disposed, 1)
  assert.equal(session.active, false)
  const late = mockWorld()
  const deferred = Promise.withResolvers()
  await start(late, () => deferred.promise)
  late.ready()
  const replacement = mockWorld()
  await start(replacement)
  replacement.ready()
  deferred.reject(Error('stale handoff'))
  await Promise.resolve()
  assert.equal(events.filter(e => e === 'fail').length, 1)
  assert.equal(session.active, true)
  assert.equal(replacement.disposed, 0)
})
