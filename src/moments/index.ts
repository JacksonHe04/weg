import { createMomentCatalog } from '../platform/moments/catalog.ts'
import { worlds } from '../worlds/index.ts'
import { schoolMoments } from '../worlds/school/moments/index.ts'

export { getMomentNarrative, MOMENT_NARRATIVES, type MomentNarrative } from '../worlds/school/moments/index.ts'

// Existing callers share one catalog. Only this composition point knows the active worlds.
export const { find, first, inWorld, isLocal, liked, publish, toggle } = createMomentCatalog(
  worlds.map(world => world.id === 'school' ? { ...world, ...schoolMoments } : world),
)
