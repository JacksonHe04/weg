import type { World } from '../platform/world'

export const worlds: World[] = [
  {
    id: 'school', name: '青阳中学',
    entries: { rear: '教室后排', desk: '窗边座位' },
    behaviors: { breeze: '午后起风', wake: '伏桌醒来', outage: '熄灯与手电' },
    load: () => import('./school'),
  },
]
