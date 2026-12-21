// External stores expose stable functions; only the session owns writes.
export interface Snapshot<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

export function createChannel<T>(initial: T) {
  const listeners = new Set<() => void>()
  let value = initial
  const read: Snapshot<T> = {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
  function publish(next: T) {
    if (Object.is(value, next)) return false
    value = next
    for (const listener of listeners) listener()
    return true
  }
  return { read, publish, reset: () => publish(initial) }
}

// Channel records are deliberately flat: all fields are display primitives.
export function sameFields<T extends object>(before: T | undefined, after: T) {
  if (!before) return false
  for (const key in after) if (!Object.is(before[key], after[key])) return false
  for (const key in before) if (!(key in after)) return false
  return true
}

export function select<T, U>(source: Snapshot<T>, selector: (value: T) => U): Snapshot<U> {
  const getSnapshot = () => selector(source.getSnapshot())
  return {
    getSnapshot,
    subscribe(listener) {
      let previous = getSnapshot()
      return source.subscribe(() => {
        const current = getSnapshot()
        if (Object.is(previous, current)) return
        previous = current
        listener()
      })
    },
  }
}
