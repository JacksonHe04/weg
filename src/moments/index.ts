import { worlds } from '../worlds'
import type { Moment } from '../platform/world'

const originals: Moment[] = [
  { id: 'after-pe', world: 'school', title: '体育课结束', creator: 'WEG', entry: 'rear', behavior: 'breeze', date: '2022.06.05' },
  { id: 'next-question', world: 'school', title: '趴桌醒来，老师已讲下一题', creator: 'WEG', entry: 'desk', behavior: 'wake', date: '2022.06.04' },
  { id: 'lights-out', world: 'school', title: '晚自习停电', creator: 'WEG', entry: 'desk', behavior: 'outage', date: '2022.05.28' },
]

const localKey = 'weg.moments.1'
const catalog = new Map<string, Moment>()
const local: Moment[] = []

function parse(value: unknown): Moment | undefined {
  if (!value || typeof value !== 'object') return
  const { id, world, title, creator, entry, behavior, date } = value as Moment
  const spec = worlds.find(w => w.id === world)
  if (!spec || typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id) || catalog.has(id)) return
  if (typeof title !== 'string' || !title.trim() || title.length > 36 ||
      typeof creator !== 'string' || !creator.trim() || creator.length > 18 ||
      typeof entry !== 'string' || !Object.hasOwn(spec.entries, entry) ||
      typeof behavior !== 'string' || !Object.hasOwn(spec.behaviors, behavior)) return
  const validDate = typeof date === 'string' && /^\d{4}\.\d{2}\.\d{2}$/.test(date) ? date : undefined
  return { id, world, title: title.trim(), creator: creator.trim(), entry, behavior, ...(validDate ? { date: validDate } : {}) }
}

for (const item of originals) {
  if (!parse(item)) throw Error('Invalid moment ' + item.id)
  catalog.set(item.id, item)
}
try {
  const saved: unknown = JSON.parse(localStorage.getItem(localKey) ?? '[]')
  if (Array.isArray(saved)) for (const raw of saved) {
    const item = parse(raw)
    if (item) {
      local.push(item)
      catalog.set(item.id, item)
    }
  }
} catch { /* Storage may be disabled. Built-ins remain playable. */ }

export function publish(input: Omit<Moment, 'id'>) {
  const now = new Date()
  const today = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`
  const item = parse({ ...input, date: input.date ?? today, id: crypto.randomUUID() })
  if (!item) throw Error('请检查标题、署名和世界设置')
  localStorage.setItem(localKey, JSON.stringify([...local, item]))
  local.push(item)
  catalog.set(item.id, item)
  return item
}

export const inWorld = (world: string) => [...catalog.values()].filter(m => m.world === world)
export const isLocal = (item: Moment) => local.includes(item)
export const find = (id: string) => catalog.get(id)
export const first = originals[0]
export function liked(item: Moment) {
  try { return localStorage.getItem('weg.heart.' + item.id) === '1' } catch { return false }
}
export function toggle(item: Moment) {
  const key = 'weg.heart.' + item.id
  if (liked(item)) localStorage.removeItem(key)
  else localStorage.setItem(key, '1')
}
