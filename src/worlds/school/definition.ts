import type { MomentWorld } from '../../platform/moments/declaration.ts'
import { schoolMoments } from './moments/index.ts'

export const PRESENT_STORAGE_KEY = 'weg.school.present.v1'

// Safe to import before loading the renderer or the avatar preview.
export const schoolDefinition = {
  id: 'school', name: '青阳中学',
  entries: { desk: '窗边座位', rear: '教室后排', field: '田径场' },
  behaviors: { wake: '傍晚醒来', breeze: '午后起风', outage: '熄灯与手电' },
  ...schoolMoments,
} satisfies MomentWorld & { name: string }
