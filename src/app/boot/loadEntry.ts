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
