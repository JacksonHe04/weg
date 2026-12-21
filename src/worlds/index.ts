import { schoolDefinition } from './school/definition.ts'
import type { World } from '../platform/world'

export const worlds = [
  {
    ...schoolDefinition,
    load: () => import('./school'),
  },
] satisfies World[]

// Keep the WebGL wardrobe and its assets out of the platform's initial chunk.
export const loadSchoolEntry = () => import('./school/entry')
