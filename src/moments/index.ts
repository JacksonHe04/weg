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
  min: [-32, -2, -38],
  max: [24, 26, 28],
  label: '格物楼北红砖广场',
}

export interface MomentNarrative {
  id: string;
  timeLabel: string;
  location: string;
  leadQuote: string;
  monologues: readonly string[];
  bgmCue: 'evening-wake' | 'noon-field' | 'lights-out' | 'national-day' | 'gaokao-eve';
}

export const MOMENT_NARRATIVES: Record<string, MomentNarrative> = {
  'evening-wake': {
    id: 'evening-wake',
    timeLabel: '17:45',
    location: '格物楼 1F · 602 教室',
    leadQuote: '窗外的风把高三六月的傍晚吹进了试卷的页脚。',
    monologues: [
      '趴在臂弯里睡了十五分钟，醒来时夕阳正好斜照在第三排课桌上。',
      '黑板上还留着没擦掉的圆与切线，吊扇一圈一圈把晚风拨得很慢。',
      '那时候以为这一天会很长，长到足够把所有没写完的题慢慢写完。',
    ],
    bgmCue: 'evening-wake',
  },
  'noon-field': {
    id: 'noon-field',
    timeLabel: '13:40',
    location: '400 米田径场 · 西看台前',
    leadQuote: '下午两点前的跑道亮得发白，影子缩在脚底像一颗静止的石子。',
    monologues: [
      '午休刚过，跑道上的塑胶味在晒热的风里微微发烫。',
      '西看台的十跨水泥台阶空着，远处球场偶尔传来一两声拍球回响。',
      '只要往草坪中央走几步，好像就能听见当年体育课解散时的那阵风。',
    ],
    bgmCue: 'noon-field',
  },
  'lights-out': {
    id: 'lights-out',
    timeLabel: '21:15',
    location: '格物楼 1F · 602 教室（暴雨夜）',
    leadQuote: '整栋教学楼啪地暗下去的那一秒，全班先是一愣，随即轻轻哗然。',
    monologues: [
      '晚自习的吊扇突然停下惯性旋转，窗外的暴雨声一下子涌进教室。',
      '走廊尽头的应急灯亮着微弱的绿光，有人掏出备用手电往天花板照。',
      '按 L 打开手电吧——这一刻不用赶着做题，只需听雨把窗户敲亮。',
    ],
    bgmCue: 'lights-out',
  },
  'national-day': {
    id: 'national-day',
    timeLabel: '17:35',
    location: '北门大道 · 操场东侧',
    leadQuote: '一抬头，整条北门大道都被国庆的红旗与晚霞遮成了同一片光。',
    monologues: [
      '秋风把百余面五星红旗吹得整齐又喧哗，树影在柏油路上晃成碎金。',
      '操场东侧的铁网外正值黄昏，远处山脊被晚霞染得柔软。',
      '那一年十月，大家从北门走过的时候，谁也没想到高三会走得那么快。',
    ],
    bgmCue: 'national-day',
  },
  'gaokao-eve': {
    id: 'gaokao-eve',
    timeLabel: '16:40',
    location: '格物楼北红砖广场 · 高考倒计时牌前',
    leadQuote: '白纸手贴上去的「1」字在风里轻颤，红底金字的「战」字静静立在树荫下。',
    monologues: [
      '距离高考只有 1 天，格物楼北侧广场上的倒计时牌已经换上了最后一张白纸。',
      '树荫底下的空气异常安静，大家收拾完书箱，最后看了一眼熟悉的教学楼。',
      '四年所有的早读、晚自习与并肩奔跑，都在这一块红牌前慢慢合上了页。',
    ],
    bgmCue: 'gaokao-eve',
  },
};

export function getMomentNarrative(id: string | null | undefined): MomentNarrative | null {
  if (!id) return null;
  return MOMENT_NARRATIVES[id] ?? null;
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
    title: '国庆的红旗与晚霞',
    creator: 'WEG',
    entry: 'field',
    behavior: 'breeze',
    date: '2021.10.01',
    weather: 'partly-cloudy',
    rarePhenomenon: 'dramatic-sunset',
    spawnLandmarkId: 'north-gate',
    spaceBounds: NATIONAL_DAY_BOUNDS,
    timeWindowMinutes: 45,
  },
  {
    id: 'gaokao-eve',
    world: 'school',
    title: '距离高考只有 1 天',
    creator: 'WEG',
    entry: 'rear',
    behavior: 'breeze',
    date: '2022.06.06',
    weather: 'sunny',
    spawnLandmarkId: 'teaching-blocks',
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
