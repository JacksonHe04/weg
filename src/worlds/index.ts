import { schoolDefinition, PRESENT_STORAGE_KEY } from './school/definition.ts'
import type { Moment, World } from '../platform/world'
import type { MomentWorld } from '../platform/moments/declaration'
import type { EntryProfile } from '../platform/entry/profile'

export type EntryLoader = () => Promise<{
  mountEntry(container: HTMLElement, submit: (profile: EntryProfile) => void): { setReady(): void; destroy(): void }
}>

export interface RegisteredWorld extends World, MomentWorld {
  /** Adapter seed for the present, even in a world without published moments. */
  present: Moment
  presentStorageKey?: string
  loadEntry?: EntryLoader
}

export const worlds: RegisteredWorld[] = [
  {
    ...schoolDefinition,
    present: schoolDefinition.originals[0],
    presentStorageKey: PRESENT_STORAGE_KEY,
    load: () => import('./school'),
    loadEntry: () => import('./school/entry'),
  },
]
