// Each load owns its budget and waiters. A failed parse still releases its slot.
export function createParseQueue(concurrency: number, budgetMs: number, yieldFrame: () => Promise<void>) {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new RangeError('Invalid parse concurrency')
  let activeParses = 0
  const parseWaiters: Array<() => void> = []
  let lastYieldAt = performance.now()

  return async <R>(fn: () => Promise<R>): Promise<R> => {
    while (activeParses >= concurrency) {
      await new Promise<void>(resolve => parseWaiters.push(resolve))
    }
    activeParses++
    try {
      const res = await fn()
      if (performance.now() - lastYieldAt > budgetMs) {
        lastYieldAt = performance.now()
        await yieldFrame()
      }
      return res
    } finally {
      activeParses--
      const next = parseWaiters.shift()
      if (next) next()
    }
  }
}
