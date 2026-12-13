import type { World } from '../platform/world'

export const worlds: World[] = [
  {
    id: 'school', name: '青阳中学',
    entries: { rear: '教室后排', desk: '窗边座位', door: '后门旁' },
    behaviors: { breeze: '午后起风', wake: '伏桌醒来', outage: '熄灯与手电' },
    load: () => import('./school'),
  },
  {
    id: 'wudaokou', name: '五道口', prototype: true,
    entries: { office: '工位旁', window: '落地窗前' },
    behaviors: { evening: '暮色', night: '深夜' },
    load: () => import('./neighborhood'),
  },
  {
    id: 'nordic', name: '北欧小镇', prototype: true,
    entries: { lane: '街口', pier: '码头前' },
    behaviors: { snow: '飘雪', clear: '雪后初晴' },
    load: () => import('./neighborhood'),
  },
]
