import type { Moment, MomentSpaceBounds } from '../../../platform/world.ts'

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
  return Object.hasOwn(MOMENT_NARRATIVES, id) ? MOMENT_NARRATIVES[id] : null;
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

export const schoolMoments = {
  originals,
  defaults(entry: string) {
    return entry === 'field'
      ? { spaceBounds: ATHLETICS_FIELD_BOUNDS, spawnLandmarkId: 'athletics-field' }
      : { spaceBounds: ROOM_602_BOUNDS }
  },
}
