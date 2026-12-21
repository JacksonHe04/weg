import type { Moment, MomentSpaceBounds, RarePhenomenonId, WeatherId, World } from '../world.ts'

export interface MomentWorld extends Pick<World, 'id' | 'entries' | 'behaviors'> {
  originals?: readonly Moment[]
  defaults?(entry: string): Pick<Moment, 'spaceBounds' | 'spawnLandmarkId'>
}

// Only declarative fields are accepted. Entry and behavior refer to world-owned capabilities.
const fields = new Set<string>([
  'id', 'world', 'title', 'creator', 'entry', 'behavior', 'date', 'weather',
  'rarePhenomenon', 'spaceBounds', 'timeWindowMinutes', 'spawnLandmarkId',
] satisfies (keyof Moment)[])
const VALID_WEATHERS = new Set<WeatherId>(['sunny', 'partly-cloudy', 'overcast', 'rain', 'storm', 'snow'])
const VALID_RARE = new Set<RarePhenomenonId>(['none', 'dramatic-sunset', 'clear-milkyway'])

function parseBounds(value: unknown): MomentSpaceBounds | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as MomentSpaceBounds
  if (Object.keys(raw).some(key => key !== 'min' && key !== 'max' && key !== 'label')) return undefined
  if (!Array.isArray(raw.min) || raw.min.length !== 3 || !raw.min.every(Number.isFinite)) return undefined
  if (!Array.isArray(raw.max) || raw.max.length !== 3 || !raw.max.every(Number.isFinite)) return undefined
  if (raw.min.some((coordinate, axis) => coordinate > raw.max[axis])) return undefined
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : undefined
  return {
    min: [raw.min[0], raw.min[1], raw.min[2]],
    max: [raw.max[0], raw.max[1], raw.max[2]],
    ...(label ? { label } : {}),
  }
}

export function parseMoment(value: unknown, worlds: readonly MomentWorld[]): Moment | undefined {
  if (!value || typeof value !== 'object' || Object.keys(value).some(key => !fields.has(key))) return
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
  if (!spec || typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id)) return
  if (typeof title !== 'string' || !title.trim() || title.length > 36 ||
      typeof creator !== 'string' || !creator.trim() || creator.length > 18 ||
      typeof entry !== 'string' || !Object.hasOwn(spec.entries, entry) ||
      typeof behavior !== 'string' || !Object.hasOwn(spec.behaviors, behavior)) return
  const validDate = typeof date === 'string' && /^\d{4}\.\d{2}\.\d{2}$/.test(date) ? date : undefined
  const validWeather = weather && VALID_WEATHERS.has(weather) ? weather : undefined
  const validRare = rarePhenomenon && VALID_RARE.has(rarePhenomenon) ? rarePhenomenon : undefined
  const fallback = spec.defaults?.(entry)
  const validBounds = parseBounds(spaceBounds) ?? parseBounds(fallback?.spaceBounds)
  const validWindow = typeof timeWindowMinutes === 'number' && Number.isFinite(timeWindowMinutes) && timeWindowMinutes > 0
    ? timeWindowMinutes
    : 45
  const validLandmark = typeof spawnLandmarkId === 'string' && spawnLandmarkId.trim()
    ? spawnLandmarkId.trim()
    : fallback?.spawnLandmarkId
  if (validLandmark && !/^[a-z0-9-]{1,64}$/.test(validLandmark)) return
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
    ...(validBounds ? { spaceBounds: validBounds } : {}),
    timeWindowMinutes: validWindow,
    ...(validLandmark ? { spawnLandmarkId: validLandmark } : {}),
  }
}
