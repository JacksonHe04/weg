import type { Moment } from '../world.ts'

type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const publicationsKey = 'weg.moments.1'
const heartKey = (item: Moment) => 'weg.heart.' + item.id

// Opening localStorage itself may throw in private browsing.
export function createMomentStorage(open: () => StoragePort = () => localStorage) {
  function read(store: StoragePort): unknown[] {
    const saved: unknown = JSON.parse(store.getItem(publicationsKey) ?? '[]')
    if (!Array.isArray(saved)) throw Error('无法读取本机此刻')
    return saved
  }

  function load() {
    try { return read(open()) } catch { return [] }
  }

  function append(item: Moment) {
    // Re-read before writing so another tab's additions and unreadable saves are not overwritten.
    const store = open()
    store.setItem(publicationsKey, JSON.stringify([...read(store), item]))
  }

  function liked(item: Moment) {
    try { return open().getItem(heartKey(item)) === '1' } catch { return false }
  }

  function toggle(item: Moment) {
    const store = open()
    const key = heartKey(item)
    if (store.getItem(key) === '1') store.removeItem(key)
    else store.setItem(key, '1')
  }

  return { load, append, liked, toggle }
}
