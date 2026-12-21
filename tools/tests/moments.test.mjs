import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMomentCatalog } from '../../src/platform/moments/catalog.ts'
import { createMomentStorage } from '../../src/platform/moments/storage.ts'
import { worlds } from '../../src/worlds/index.ts'
import { getMomentNarrative, schoolMoments } from '../../src/worlds/school/moments/index.ts'

const key = 'weg.moments.1'
const present = 'weg.school.present.v1'
const heart = 'weg.heart.evening-wake'
const school = { ...worlds.find(w => w.id === 'school'), ...schoolMoments }
const draft = { world: 'school', title: '回到教室', creator: '同学', entry: 'desk', behavior: 'wake' }

function fixture(data = {}) {
  const values = new Map(Object.entries(data))
  const store = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
  const load = () => createMomentCatalog([school], createMomentStorage(() => store))
  return { values, store, load }
}

test('school originals retain their initial order, deep links, bounds, dates and narrative cues', () => {
  const { load } = fixture()
  const catalog = load()
  const originals = catalog.inWorld('school')
  assert.equal(catalog.first, originals[0])
  assert.deepEqual(originals.map(item => [item.id, item.date, item.weather]), [
    ['evening-wake', '2022.06.04', 'partly-cloudy'],
    ['noon-field', '2022.06.05', 'sunny'],
    ['lights-out', '2022.05.28', 'storm'],
    ['national-day', '2021.10.01', 'partly-cloudy'],
    ['gaokao-eve', '2022.06.06', 'sunny'],
  ])
  for (const item of originals) {
    assert.equal(catalog.find(item.id), item)
    assert.equal(catalog.isLocal(item), false)
    assert.equal(getMomentNarrative(item.id).bgmCue, item.id)
    assert.equal(item.timeWindowMinutes, 45)
    assert.ok(item.spaceBounds.min.every((value, axis) => value < item.spaceBounds.max[axis]))
  }
  assert.equal(getMomentNarrative('constructor'), null)
})

test('legacy creations and likes survive reloads without changing present-world saves', () => {
  const save = JSON.stringify({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0, seated: false, doors: [] })
  const legacy = { ...draft, id: 'legacy', entry: 'field' }
  const { load, values } = fixture({ [present]: save, [heart]: '1', [key]: JSON.stringify([legacy]) })
  const catalog = load()
  const item = catalog.find('legacy')
  assert.ok(catalog.isLocal(item))
  assert.equal(item.spawnLandmarkId, 'athletics-field')
  assert.equal(item.timeWindowMinutes, 45)
  assert.deepEqual(item.spaceBounds, catalog.find('noon-field').spaceBounds)
  assert.ok(catalog.liked(catalog.first))
  catalog.toggle(catalog.first)
  assert.equal(values.has(heart), false)
  const saved = catalog.publish({ ...draft, date: '2022.06.01' })
  catalog.toggle(saved)
  const next = load()
  assert.deepEqual(next.find(saved.id), saved)
  assert.ok(next.liked(next.find(saved.id)))
  assert.equal(next.liked(next.first), false)
  assert.equal(values.get(present), save)
})

test('invalid local rows cannot replace originals or supply scripts, asset URLs or inherited methods', () => {
  const bad = [
    { script: 'run()' }, { assetUrl: 'https://example.invalid/a' },
    { spawnLandmarkId: 'https://example.invalid/b' }, { entry: 'constructor' },
    { behavior: 'toString' }, { world: 'unknown' }, { title: ' ' }, { creator: 'x'.repeat(19) },
  ]
  const rows = bad.map((change, i) => ({ ...draft, id: 'bad-' + i, ...change }))
  rows.push({ ...draft, id: 'evening-wake' }, { ...draft, id: 'safe' }, { ...draft, id: 'safe' })
  const { load, values } = fixture({ [key]: JSON.stringify(rows) })
  const catalog = load()
  assert.equal(catalog.inWorld('school').length, 6)
  assert.equal(catalog.find('evening-wake'), catalog.first)
  assert.equal(catalog.find('safe').title, draft.title)
  for (const change of bad) assert.throws(() => catalog.publish({ ...draft, ...change }))
  assert.equal(values.get(key), JSON.stringify(rows))
})

test('malformed storage stays recoverable and cannot be erased by a new publication', () => {
  for (const raw of ['{', 'null', '{}']) {
    const { load, values } = fixture({ [key]: raw })
    const catalog = load()
    assert.equal(catalog.inWorld('school').length, 5)
    assert.throws(() => catalog.publish(draft))
    assert.equal(values.get(key), raw)
  }
})

test('storage denial keeps built-ins available and quota failure leaves no phantom entries', () => {
  const denied = createMomentStorage(() => { throw new DOMException('Blocked', 'SecurityError') })
  const unavailable = createMomentCatalog([school], denied)
  assert.equal(unavailable.inWorld('school').length, 5)
  assert.equal(unavailable.liked(unavailable.first), false)
  assert.throws(() => unavailable.publish(draft), { name: 'SecurityError' })
  assert.throws(() => unavailable.toggle(unavailable.first), { name: 'SecurityError' })
  const { load, store, values } = fixture({ [key]: '[]' })
  store.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
  const full = load()
  assert.throws(() => full.publish(draft), { name: 'QuotaExceededError' })
  assert.throws(() => full.toggle(full.first), { name: 'QuotaExceededError' })
  assert.equal(full.inWorld('school').length, 5)
  assert.equal(values.get(key), '[]')
  assert.equal(full.liked(full.first), false)
})
