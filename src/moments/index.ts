import { worlds } from '../worlds'
import type { Moment, MomentSpaceBounds, RarePhenomenonId, WeatherId } from '../platform/world'

const VALID_WEATHERS = new Set<WeatherId>(['sunny', 'partly-cloudy', 'overcast', 'rain', 'storm', 'snow'])
const VALID_RARE = new Set<RarePhenomenonId>(['none', 'dramatic-sunset', 'clear-milkyway'])

const ROOM_602_BOUNDS: MomentSpaceBounds = {
  min: [-3.95, -0.35, -4.95],
  max: [3.95, 3.65, 4.95],
  label: '602 教室',
}

const ATHLETICS_FIELD_BOUNDS: MomentSpaceBounds = {
  min: [-355, -2, -44],
  max: [-156, 22, 95],
  label: '田径场',
}

const NATIONAL_DAY_BOUNDS: MomentSpaceBounds = {
  min: [-372, -2, -135],
  max: [-150, 28, 30],
  label: '北门 · 操场东',
}

const GAOKAO_EVE_BOUNDS: MomentSpaceBounds = {
  min: [-20, -2, -110],
  max: [95, 26, 75],
  label: '艺术楼东广场',
}

const originals: Moment[] = [
  {
    id: 'evening-wake',
    world: 'school',
    title: '傍晚醒来 · 602 教室',
    creator: 'WEG',
    entry: 'desk',
    behavior: 'wake',
    date: '2022.06.04',
    weather: 'partly-cloudy',
    spaceBounds: ROOM_602_BOUNDS,
    timeWindowMinutes: 45,
  },
  {
    id: 'noon-field',
    world: 'school',
    title: '午后操场',
    creator: 'WEG',
    entry: 'field',
    behavior: 'breeze',
    date: '2022.06.05',
    weather: 'sunny',
    spawnLandmarkId: 'athletics-field',
    spaceBounds: ATHLETICS_FIELD_BOUNDS,
    timeWindowMinutes: 45,
  },
  {
    id: 'lights-out',
    world: 'school',
    title: '晚自习停电',
    creator: 'WEG',
    entry: 'desk',
    behavior: 'outage',
    date: '2022.05.28',
    weather: 'storm',
    spaceBounds: ROOM_602_BOUNDS,
    timeWindowMinutes: 45,
  },
  {
    id: 'national-day',
    world: 'school',
    title: '国庆黄昏 · 满校红旗',
    creator: 'WEG',
    entry: 'field',
    behavior: 'breeze',
    date: '2022.10.01',
    weather: 'partly-cloudy',
    rarePhenomenon: 'dramatic-sunset',
    spawnLandmarkId: 'north-gate',
    spaceBounds: NATIONAL_DAY_BOUNDS,
    timeWindowMinutes: 45,
  },
  {
    id: 'gaokao-eve',
    world: 'school',
    title: '六月六日 · 高考前夜',
    creator: 'WEG',
    entry: 'rear',
    behavior: 'breeze',
    date: '2022.06.06',
    weather: 'sunny',
    spawnLandmarkId: 'art-building',
    spaceBounds: GAOKAO_EVE_BOUNDS,
    timeWindowMinutes: 45,
  },
]

const localKey = 'weg.moments.1'
const catalog = new Map<string, Moment>()
const local: Moment[] = []

function parseBounds(value: unknown): MomentSpaceBounds | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as MomentSpaceBounds
  if (!Array.isArray(raw.min) || raw.min.length !== 3 || !raw.min.every(Number.isFinite)) return undefined
  if (!Array.isArray(raw.max) || raw.max.length !== 3 || !raw.max.every(Number.isFinite)) return undefined
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : undefined
  return {
    min: [raw.min[0], raw.min[1], raw.min[2]],
    max: [raw.max[0], raw.max[1], raw.max[2]],
    ...(label ? { label } : {}),
  }
}

function parse(value: unknown): Moment | undefined {
  if (!value || typeof value !== 'object') return
  const {
    id,
    world,
    title,
    creator,
    entry,
    behavior,
    date,
    weather,
    rarePhenomenon,
    spaceBounds,
    timeWindowMinutes,
    spawnLandmarkId,
  } = value as Moment
  const spec = worlds.find(w => w.id === world)
  if (!spec || typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id) || catalog.has(id)) return
  if (typeof title !== 'string' || !title.trim() || title.length > 36 ||
      typeof creator !== 'string' || !creator.trim() || creator.length > 18 ||
      typeof entry !== 'string' || !Object.hasOwn(spec.entries, entry) ||
      typeof behavior !== 'string' || !Object.hasOwn(spec.behaviors, behavior)) return
  const validDate = typeof date === 'string' && /^\d{4}\.\d{2}\.\d{2}$/.test(date) ? date : undefined
  const validWeather = typeof weather === 'string' && VALID_WEATHERS.has(weather as WeatherId) ? (weather as WeatherId) : undefined
  const validRare =
    typeof rarePhenomenon === 'string' && VALID_RARE.has(rarePhenomenon as RarePhenomenonId)
      ? (rarePhenomenon as RarePhenomenonId)
      : undefined
  const validBounds = parseBounds(spaceBounds) ?? (entry === 'field' ? ATHLETICS_FIELD_BOUNDS : ROOM_602_BOUNDS)
  const validWindow = typeof timeWindowMinutes === 'number' && Number.isFinite(timeWindowMinutes) && timeWindowMinutes > 0
    ? timeWindowMinutes
    : 45
  const validLandmark = typeof spawnLandmarkId === 'string' && spawnLandmarkId.trim()
    ? spawnLandmarkId.trim()
    : entry === 'field' ? 'athletics-field' : undefined
  return {
    id,
    world,
    title: title.trim(),
    creator: creator.trim(),
    entry,
    behavior,
    ...(validDate ? { date: validDate } : {}),
    ...(validWeather ? { weather: validWeather } : {}),
    ...(validRare ? { rarePhenomenon: validRare } : {}),
    spaceBounds: validBounds,
    timeWindowMinutes: validWindow,
    ...(validLandmark ? { spawnLandmarkId: validLandmark } : {}),
  }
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
