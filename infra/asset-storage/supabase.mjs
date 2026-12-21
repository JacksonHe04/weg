// For a trusted server only. Supply a reviewed Map<resource key, object path>,
// an authorization check and a short-lived RLS-scoped JWT provider.
export function supabaseStorage({ origin, bucket, manifest, authorize, credentials }) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(origin) || !/^[a-z0-9-]+$/.test(bucket)) {
    throw Error('Invalid storage configuration')
  }
  return async request => {
    const miss = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    const { pathname } = new URL(request.url)
    const prefix = '/api/weg-assets/'
    if (request.method !== 'GET' || !pathname.startsWith(prefix)) return miss()
    const key = pathname.slice(prefix.length)
    const file = manifest.get(key)
    if (!file || !/^(worlds|moments)\/[a-z0-9-]+\/[a-z0-9_/-]+\.(bin|webp)$/.test(key) ||
        !/^[a-zA-Z0-9_/-]+\.(bin|webp)$/.test(file)) return miss()
    try {
      if (!await authorize(request, key)) return miss()
      const { jwt, apiKey } = await credentials(request)
      const result = await fetch(origin + '/storage/v1/object/authenticated/' + bucket + '/' + file, {
        headers: { Authorization: 'Bearer ' + jwt, apikey: apiKey },
        redirect: 'error', cache: 'no-store', signal: request.signal,
      })
      const type = key.endsWith('.bin') ? 'application/octet-stream' : 'image/webp'
      if (!result.ok || result.headers.get('content-type')?.split(';')[0] !== type) return miss()
      return new Response(result.body, { headers: {
        'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      } })
    } catch { return miss() }
  }
}
