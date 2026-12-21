// In-app browsers can lack AbortSignal.any even when fetch supports cancellation.
export function combineSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  if (a.aborted) return a
  if (b.aborted) return b
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([a, b])
  const controller = new AbortController()
  const abort = () => {
    a.removeEventListener('abort', abort)
    b.removeEventListener('abort', abort)
    controller.abort(a.aborted ? a.reason : b.reason)
  }
  a.addEventListener('abort', abort)
  b.addEventListener('abort', abort)
  return controller.signal
}

export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms)
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}
