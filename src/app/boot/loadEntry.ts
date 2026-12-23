// Only the optional module download is timed. Once the form is mounted the
// visitor can spend as long as they need without consuming scene time.
const TRANSIENT_IMPORT_RE = /dynamically imported module|module script|importing a module|failed to fetch|load failed|networkerror/i

export async function loadEntry<T>(load: () => Promise<T>, timeoutMs = 30_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let expired = false
  const deadline = performance.now() + timeoutMs
  try {
    const attempt = async (): Promise<T> => {
      let lastError: unknown
      for (let i = 0; i < 3; i++) {
        if (expired) throw lastError ?? new Error('Entry module timed out')
        try {
          return await load()
        } catch (error) {
          lastError = error
          const retryable = error instanceof Error && TRANSIENT_IMPORT_RE.test(error.message)
          const waitMs = 450 * (i + 1)
          if (!retryable || i === 2 || performance.now() + waitMs >= deadline) throw error
          await new Promise(resolve => setTimeout(resolve, waitMs))
        }
      }
      throw lastError
    }
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        expired = true
        reject(new Error('Entry module timed out'))
      }, timeoutMs)
    })
    return await Promise.race([attempt(), timeout])
  } finally {
    clearTimeout(timer)
  }
}

// An import failure can remain cached in this document's module map. Only
// reload before input, and at most once, even if the new document also fails.
export function refreshFailedModule(error: unknown) {
  if (!(error instanceof Error) || !TRANSIENT_IMPORT_RE.test(error.message)) return false
  try {
    if (document.documentElement.dataset.jsCdn === '1') sessionStorage.setItem('weg.js.origin', '1')
    if (!navigator.onLine || sessionStorage.getItem('weg.entry.retry')) return false
    sessionStorage.setItem('weg.entry.retry', '1')
    location.reload()
    return true
  } catch {
    return false
  }
}
