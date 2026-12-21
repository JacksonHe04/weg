import { createServer } from 'node:http'
import { extname } from 'node:path'
import { bundlePreview } from './bundle.mjs'

const files = await bundlePreview()
const contentType = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const host = '127.0.0.1'
const server = createServer((request, response) => {
  // No request path becomes a filesystem path, including encoded or /@fs/ URLs.
  const pathname = request.url.split('?')[0]
  const file = pathname === '/' ? '/index.html' : pathname
  if (request.headers.host !== host + ':' + server.address().port ||
      request.method !== 'GET' || !files.has(file)) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, {
    'Content-Type': contentType[extname(file)] + '; charset=utf-8',
    'Content-Security-Policy': policy,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  })
  response.end(files.get(file))
})
server.listen(0, host, () => console.log('WEG HUD http://' + host + ':' + server.address().port + '/'))
