import type { Moment } from '../world.ts'
import { parseMoment, type MomentWorld } from './declaration.ts'
import { createMomentStorage } from './storage.ts'

function localDate(now: Date) {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return [now.getFullYear(), month, day].join('.')
}

export function createMomentCatalog(worlds: readonly MomentWorld[], storage = createMomentStorage()) {
  const catalog = new Map<string, Moment>()
  const local = new Set<Moment>()
  const originals = worlds.flatMap(world => world.originals ?? [])
  if (!originals.length) throw Error('Missing initial moment')
  for (const item of originals) {
    if (!parseMoment(item, worlds) || catalog.has(item.id)) throw Error('Invalid moment ' + item.id)
    catalog.set(item.id, item)
  }

  function addLocal(item: Moment) {
    catalog.set(item.id, item)
    local.add(item)
  }

  for (const raw of storage.load()) {
    const item = parseMoment(raw, worlds)
    if (item && !catalog.has(item.id)) addLocal(item)
  }

  function publish(input: Omit<Moment, 'id'>) {
    const date = input.date ?? localDate(new Date())
    const item = parseMoment({ ...input, date, id: crypto.randomUUID() }, worlds)
    if (!item || catalog.has(item.id)) throw Error('请检查标题、署名和世界设置')
    storage.append(item)
    addLocal(item)
    return item
  }

  return {
    first: originals[0],
    find: (id: string) => catalog.get(id),
    inWorld: (world: string) => [...catalog.values()].filter(item => item.world === world),
    isLocal: (item: Moment) => local.has(item),
    liked: storage.liked,
    toggle: storage.toggle,
    publish,
  }
}
