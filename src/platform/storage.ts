import { combineSignals, timeoutSignal } from './signals.ts'

export const endpoint = '/api/weg-assets/'
export type ResourceKey = `worlds/${string}/${string}` | `moments/${string}/${string}`
export const worldKey = (id: string, file: string): ResourceKey => `worlds/${id}/${file}`
export const momentKey = (id: string, file: string): ResourceKey => `moments/${id}/${file}`

declare const __WEG_REVISIONS__: Record<string, string>
declare const __WEG_ASSETS__: 'local' | 'demo' | 'supabase' | 'off'

const MAX_BYTES = 8 * 1024 * 1024
const MAX_CONCURRENT = 6
const MAX_ATTEMPTS = 3

interface QueueItem {
  priority: number
  signal?: AbortSignal
  run: () => Promise<void>
}

const pendingQueue: QueueItem[] = []
let activeCount = 0
const inflightRequests = new Map<ResourceKey, Promise<Blob | undefined>>()

function assetPriority(key: ResourceKey): number {
  // Secure a usable avatar, classroom and sky before optional variants on slow links.
  if (key.endsWith('-probes.bin') || key.endsWith('/fatguga.glb')) return 0
  if (/\/(teacher_male_senior|student_girl_ponytail_uniform|walk_student_boy_crew_tee)\.glb$/.test(key)) return 1
  if (key.includes('/textures/')) return 2
  if (key.includes('/vehicles/')) return 3
  if (key.includes('/characters/accessories/')) return 4
  return 5
}

function pumpQueue() {
  while (activeCount < MAX_CONCURRENT && pendingQueue.length > 0) {
    const next = pendingQueue.shift()!
    if (next.signal?.aborted) {
      void next.run()
      continue
    }
    activeCount++
    void next.run().finally(() => {
      activeCount--
      pumpQueue()
    })
  }
}

function enqueue<T>(priority: number, signal: AbortSignal | undefined, fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const item: QueueItem = {
      priority,
      signal,
      run: async () => {
        if (signal?.aborted) {
          reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
          return
        }
        try {
          resolve(await fn())
        } catch (err) {
          reject(err)
        }
      },
    }
    let idx = pendingQueue.length
    for (let i = 0; i < pendingQueue.length; i++) {
      if (priority < pendingQueue[i].priority) {
        idx = i
        break
      }
    }
    pendingQueue.splice(idx, 0, item)
    pumpQueue()
  })
}

function getAssetBaseUrl(): string {
  try {
    const raw = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ASSET_BASE_URL
    return raw ? raw.trim().replace(/\/+$/, '') : ''
  } catch {
    return ''
  }
}

function candidateUrls(key: ResourceKey): string[] {
  const localUrl = endpoint + key
  if (__WEG_ASSETS__ !== 'demo' && __WEG_ASSETS__ !== 'supabase') {
    return [localUrl]
  }
  const cdnBase = getAssetBaseUrl()
  if (!cdnBase) return [localUrl]
  const primaryUrl = `${cdnBase}/${key}`
  return primaryUrl === localUrl ? [localUrl] : [primaryUrl, localUrl]
}

function isSameOriginUrl(url: string): boolean {
  if (url.startsWith('/')) return true
  if (typeof location === 'undefined') return false
  try {
    return new URL(url, location.href).origin === location.origin
  } catch {
    return false
  }
}

function isValidMime(key: ResourceKey, mime: string | undefined): boolean {
  if (!mime) return false
  if (key.endsWith('.bin')) return mime === 'application/octet-stream'
  if (key.endsWith('.glb')) {
    return mime === 'model/gltf-binary' || mime === 'application/octet-stream' || mime === 'binary/octet-stream'
  }
  return mime === 'image/webp'
}

function waitBackoff(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function fetchOnce(key: ResourceKey, url: string, timeoutMs: number, signal?: AbortSignal): Promise<{ blob?: Blob; permanent?: boolean }> {
  const timeout = timeoutSignal(timeoutMs)
  const combined = signal ? combineSignals(signal, timeout) : timeout
  const sameOrigin = isSameOriginUrl(url)
  // Only reviewed, versioned demo assets can bypass revalidation on repeat visits.
  const revision = __WEG_ASSETS__ === 'demo' && __WEG_REVISIONS__[key]
  const response = await fetch(revision ? url + '?v=' + revision : url, {
    signal: combined,
    mode: sameOrigin ? 'same-origin' : 'cors',
    credentials: sameOrigin ? 'same-origin' : 'omit',
    cache: revision ? 'force-cache' : 'no-store',
    redirect: sameOrigin ? 'error' : 'follow',
  })
  if (!response.ok) {
    return { permanent: response.status === 404 || response.status === 403 || response.status === 410 }
  }
  const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  if (!isValidMime(key, mime)) {
    return { permanent: true }
  }
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) {
    return { permanent: true }
  }
  const data = await response.blob()
  if (data.size > 0 && data.size <= MAX_BYTES) {
    return { blob: data }
  }
  return {}
}

async function fetchWithRetry(key: ResourceKey, signal?: AbortSignal): Promise<Blob | undefined> {
  const urls = candidateUrls(key)
  const baseTimeoutMs = key.endsWith('/fatguga.glb') ? 12_000 : 8_000

  for (const url of urls) {
    const attempts = url === urls[0] && urls.length > 1 ? 1 : MAX_ATTEMPTS
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (signal?.aborted) return undefined
      try {
        const res = await fetchOnce(key, url, attempts === 1 ? 4_000 : baseTimeoutMs + attempt * 2_000, signal)
        if (res.blob) return res.blob
        if (res.permanent) break
      } catch (err) {
        if (signal?.aborted) return undefined
        void err
      }
      if (attempt < attempts - 1) {
        const delayMs = 220 * Math.pow(2, attempt) + Math.floor(Math.random() * 120)
        try {
          await waitBackoff(delayMs, signal)
        } catch {
          return undefined
        }
      }
    }
  }
  return undefined
}

// Same-origin or configured asset CDN bytes only. No provider credentials or signed links in the page.
export const remoteEnabled = () => __WEG_ASSETS__ === 'supabase'

export async function resource(key: ResourceKey, signal?: AbortSignal): Promise<Blob | undefined> {
  if (__WEG_ASSETS__ === 'off' || !/^(worlds|moments)\/[a-z0-9-]+\/[a-z0-9_/-]+\.(webp|bin|glb)$/.test(key)) return
  if (signal?.aborted) return

  const existing = inflightRequests.get(key)
  if (existing && !signal) return existing

  const task = enqueue(assetPriority(key), signal, () => fetchWithRetry(key, signal))
  if (!signal) {
    inflightRequests.set(key, task)
    void task.finally(() => {
      if (inflightRequests.get(key) === task) inflightRequests.delete(key)
    })
  }
  try {
    return await task
  } catch {
    return undefined
  }
}
