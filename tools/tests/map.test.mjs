import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { createWorldSession } from '../../src/platform/session/worldSession.ts'
import { navigation } from '../../src/platform/input.ts'
import { createMapHost } from '../../src/features/minimap/host.ts'
import { mockWorld } from './mockWorld.mjs'

// Resolve only the legacy school's extensionless TS imports during this test's imports.
const resolver = registerHooks({
  resolve(name, context, next) {
    return next(/^(?:\.\.?\/)+[\w/-]+$/.test(name) ? name + '.ts' : name, context)
  },
})
const school = await import('../../src/worlds/school/index.ts')
const { schoolMap } = await import('../../src/worlds/school/campus/map.ts')
const { CAMPUS_MAP } = await import('../../src/worlds/school/campus/campusPlan.ts')
const {
  CAMPUS_LANDMARKS, LANDMARK_BY_ID, resolveLandmarkSpawn, planToWorld, worldToPlan, worldYawToPlanHeading,
} = await import('../../src/worlds/school/campus/landmarks.ts')
resolver.deregister()

test('all campus pins and spawn coordinates project in metres with north-up headings', () => {
  assert.equal(CAMPUS_LANDMARKS.length, 19)
  assert.equal(LANDMARK_BY_ID.size, CAMPUS_LANDMARKS.length)
  assert.equal(schoolMap.width, CAMPUS_MAP.width)
  assert.equal(schoolMap.height, CAMPUS_MAP.height)
  assert.equal(schoolMap.span, 138)
  for (const point of schoolMap.landmarks) {
    const lm = LANDMARK_BY_ID.get(point.id)
    assert.deepEqual(point.mapPos, lm.mapPos)
    assert.equal(point.shortName, lm.shortName)
    const [mx, my] = point.mapPos
    assert(mx >= 0 && mx <= schoolMap.width && my >= 0 && my <= schoolMap.height, lm.id)
    const [px, py] = worldToPlan(...planToWorld(mx, my))
    assert(Math.hypot(px - mx, py - my) < 1e-8, lm.id)
    const { x, z, yaw } = resolveLandmarkSpawn(lm)
    const [e, v] = worldToPlan(x, z)
    assert.equal(schoolMap.nearestLabel(e, v), lm.shortName)
    if (lm.spawn.kind === 'plan') {
      assert(Math.hypot(e - lm.spawn.pos[0], v - lm.spawn.pos[1]) < 1e-8, lm.id)
      const [east, south] = lm.spawn.lookAt
      const expected = Math.atan2(east - e, v - south)
      assert(Math.abs(Math.cos(worldYawToPlanHeading(yaw) - expected) - 1) < 1e-8, lm.id)
    } else {
      assert.deepEqual([x, z, yaw], [lm.spawn.x, lm.spawn.z, lm.spawn.yaw])
    }
  }
})

// Only the DOM operations used by the native SVG renderer. No WebGL or browser needed.
class NodeStub extends EventTarget {
  children = []
  dataset = {}
  style = {}
  attributes = new Map()
  classList = { toggle() {} }
  setAttribute(key, value) { this.attributes.set(key, value) }
  removeAttribute(key) { this.attributes.delete(key) }
  get lastElementChild() { return this.children.at(-1) }
  append(...children) {
    for (const node of children) { node.remove(); this.children.push(node); node.parent = this }
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this)
    this.parent = null
  }
  replaceChildren(...children) {
    for (const old of this.children) old.remove()
    this.append(...children)
  }
  all(name) {
    const self = (this.className || this.attributes.get('class')) === name ? [this] : []
    return self.concat(this.children.flatMap(c => c.all(name)))
  }
  focus() { globalThis.document.activeElement = this }
  click() { this.dispatchEvent(new Event('click')) }
}

function key(target, name, shiftKey = false) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key: name, shiftKey })
  target.dispatchEvent(event)
  return event
}

test('map slots survive ref replay; teleport, pause, focus and disposal belong to the active session', async t => {
  const frames = new Set()
  const node = () => new NodeStub()
  const page = node()
  const frame = node()
  const view = frame.contentWindow = node()
  const root = node()
  root.querySelector = () => frame
  view.document = { body: node() }
  view.location = { pathname: '/school/' }
  const globals = {
    document: { documentElement: node(), getElementById: () => null, createElement: node, createElementNS: node },
    window: page, location: { search: '?opening=0' },
    requestAnimationFrame(callback) { frames.add(callback); return callback },
    cancelAnimationFrame(callback) { frames.delete(callback) },
  }
  Object.assign(globalThis, globals)
  t.after(() => { session.leave(); for (const name of Object.keys(globals)) delete globalThis[name] })
  function tick() {
    assert.equal(frames.size, 1)
    const [callback] = frames
    frames.clear()
    callback()
  }
  const noop = () => {}
  const jumps = []
  let pose = { e: 145, v: 400, heading: Math.PI / 2, ready: true }
  let paused = false, modal = false, moves = 0
  view.school = {
    enter(_item, options) { options.painted() }, releaseFrame: noop, dispose: noop,
    onMovementModeChange: () => noop, onTimelineChange: () => noop, onLandmarkArrival: () => noop,
    getMovementModes: () => ({ fly: false, seated: true, muted: false, airborne: false, boost: false }),
    getWorldTime: () => ({ formatted: '17:45:00', phase: '黄昏' }),
    getPlayerMapPose: () => pose,
    teleportTo(id) {
      const landmark = LANDMARK_BY_ID.get(id)
      if (!landmark) return false
      const spawn = resolveLandmarkSpawn(landmark)
      const [e, v] = worldToPlan(spawn.x, spawn.z)
      pose = { e, v, heading: worldYawToPlanHeading(spawn.yaw), ready: true }
      jumps.push(id)
      return true
    },
    setPaused(value) { paused = value },
  }
  const session = createWorldSession()
  const host = createMapHost()
  const mini = node(), panel = node()
  const presentation = {
    root, opening: false, ready: reveal => reveal(), bindInput: noop, progress: noop, notice: noop,
    fail: assert.fail, takeOpeningAudio: noop,
    hud: {
      mountMap: host.mountMap, setClock: noop, clearClock: noop, setHasMinimap: noop,
      setMapModalOpen(value) { modal = value },
    },
  }
  navigation(() => moves++, node(), () => modal, () => false, () => false, noop)(page)
  const moment = { id: 'intro' }
  await session.start({ load: async () => school }, moment, 'moment', presentation)
  const map = session.stage.map
  assert.equal(map.model, schoolMap)
  assert.equal(session.capabilities.getSnapshot().map, 'pending')
  map.openMap()
  assert.equal(map.isMapOpen(), false)
  host.miniRef(mini)()
  host.modalRef(panel)()
  const releaseMini = host.miniRef(mini), releasePanel = host.modalRef(panel)
  tick()
  assert.equal(session.capabilities.getSnapshot().map, 'ready')
  assert.equal(mini.all('weg-minimap').length, 1)
  const [button] = mini.all('weg-minimap')
  const [radar] = mini.all('weg-minimap-svg')
  assert.equal(radar.attributes.get('viewBox'), '76.0 331.0 138 138')
  assert.equal(mini.all('campus-player-marker')[0].attributes.get('transform'), 'translate(145.0,400.0) rotate(90.0)')
  assert.equal(panel.all('weg-fullmap-svg')[0].attributes.get('viewBox'), '0 0 435 550')
  const pins = panel.all('weg-map-pin')
  const items = panel.all('weg-map-item')
  assert.equal(pins.length, CAMPUS_LANDMARKS.length)
  assert.equal(items.length, CAMPUS_LANDMARKS.length)
  for (const [i, lm] of CAMPUS_LANDMARKS.entries()) {
    assert.equal(pins[i].attributes.get('data-landmark'), lm.id)
    assert.equal(items[i].dataset.landmark, lm.id)
    assert.equal(pins[i].attributes.get('transform'), 'translate(' + lm.mapPos.map(n => n.toFixed(1)).join(',') + ')')
    for (const target of [pins[i], items[i]]) {
      button.click()
      assert(modal && paused)
      const count = jumps.length
      target.click()
      assert.equal(jumps.length, count + 1)
      assert.equal(jumps.at(-1), lm.id)
      assert.equal(mini.all('weg-minimap-loc')[0].textContent, lm.shortName)
      assert(!modal && !paused)
      assert.equal(globalThis.document.activeElement, view)
    }
  }
  map.openMap()
  key(pins[0], 'Enter')
  assert.equal(jumps.at(-1), 'room-602')
  assert(!map.isMapOpen())
  assert.equal(map.teleportTo('not-a-landmark'), false)
  map.openMap()
  const close = panel.all('weg-map-close')[0]
  assert.equal(globalThis.document.activeElement, close)
  key(page, 'Tab', true)
  assert.equal(globalThis.document.activeElement, items.at(-1))
  key(page, 'Tab')
  assert.equal(globalThis.document.activeElement, close)
  key(page, 'ArrowLeft')
  assert.equal(moves, 0)
  assert(key(page, 'Escape').defaultPrevented)
  assert.equal(globalThis.document.activeElement, view)
  key(page, 'ArrowLeft')
  assert.equal(moves, 1)
  map.openMap()
  session.enter({ id: 'next' }, 'moment')
  assert(!modal && !paused)
  map.openMap()
  session.leave()
  assert.equal(frames.size, 0)
  assert.equal(mini.all('weg-minimap').length, 0)
  assert.equal(panel.all('weg-map-modal').length, 0)
  assert(!paused && !modal)
  assert.equal(map.teleportTo('room-602'), false)
  const count = jumps.length
  button.click()
  map.openMap()
  pins[0].click()
  assert.equal(map.isMapOpen(), false)
  assert.equal(jumps.length, count)
  assert(!key(page, 'Escape').defaultPrevented)
  await session.start(mockWorld().world, moment, 'present', presentation)
  assert.equal(session.capabilities.getSnapshot().map, 'unsupported')
  assert.equal(session.minimap.getSnapshot(), false)
  session.leave()
  releaseMini()
  releasePanel()
  assert.equal(mini.children.length + panel.children.length, 0)
})
