// Only the optional module download is timed. Once the form is mounted the
// visitor can spend as long as they need without consuming scene time.
export async function loadEntry<T>(load: () => Promise<T>, timeoutMs = 30_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Entry module timed out')), timeoutMs)
    })
    return await Promise.race([load(), timeout])
  } finally {
    clearTimeout(timer)
  }
}

// An import failure can remain cached in this document's module map. Only
// reload before input, and at most once, even if the new document also fails.
export function refreshFailedModule(error: unknown) {
  if (!(error instanceof Error) || !/dynamically imported module|module script|importing a module/i.test(error.message)) return false
  try {
    if (!navigator.onLine || sessionStorage.getItem('weg.entry.retry')) return false
    sessionStorage.setItem('weg.entry.retry', '1')
    location.reload()
    return true
  } catch {
    return false
  }
}
