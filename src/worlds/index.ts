import type { World } from '../platform/world'

export const worlds: World[] = [
  {
    id: 'school', name: '青阳中学',
    entries: { desk: '窗边座位', rear: '教室后排', field: '田径场' },
    behaviors: { wake: '傍晚醒来', breeze: '午后起风', outage: '熄灯与手电' },
    load: () => import('./school'),
  },
]

// Keep the WebGL wardrobe and its assets out of the platform's initial chunk.
export const loadSchoolEntry = () => import('./school/entry')
