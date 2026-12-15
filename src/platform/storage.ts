export const endpoint = '/api/weg-assets/'
export type ResourceKey = `worlds/${string}/${string}` | `moments/${string}/${string}`
export const worldKey = (id: string, file: string): ResourceKey => `worlds/${id}/${file}`
export const momentKey = (id: string, file: string): ResourceKey => `moments/${id}/${file}`

declare const __WEG_ASSETS__: 'local' | 'demo' | 'supabase' | 'off'

// Same-origin, access-controlled bytes only. No provider credentials or signed links in the page.
export const remoteEnabled = () => __WEG_ASSETS__ === 'supabase'
export async function resource(key: ResourceKey, signal?: AbortSignal) {
  if (__WEG_ASSETS__ === 'off' || !/^(worlds|moments)\/[a-z0-9-]+\/[a-z0-9_/-]+\.(webp|bin|glb)$/.test(key)) return
  const timeout = AbortSignal.timeout(20_000)
  try {
    const response = await fetch(endpoint + key, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      mode: 'same-origin', credentials: 'same-origin',
      cache: __WEG_ASSETS__ === 'demo' ? 'default' : 'no-store', redirect: 'error',
    })
    const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
    const validType = key.endsWith('.bin')
      ? mime === 'application/octet-stream'
      : key.endsWith('.glb')
        ? mime === 'model/gltf-binary' || mime === 'application/octet-stream'
        : mime === 'image/webp'
    if (!response.ok || !validType) return
    const limit = 8 * 1024 * 1024
    if (Number(response.headers.get('content-length')) > limit) return
    const data = await response.blob()
    if (data.size && data.size <= limit) return data
  } catch { /* Missing, denied, cancelled, or offline. The world supplies its own fallback. */ }
}
