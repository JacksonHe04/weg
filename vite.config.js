import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { ASSET_BY_KEY } from './tools/assets/manifest.mjs'
import { resolve, relative, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { readFile, realpath } from 'node:fs/promises'
import { defineConfig } from 'vite'
import { bundleReport } from './tools/check-bundle.mjs'
import react from '@vitejs/plugin-react'
import { blocked, distributable, pages } from './tools/privacy.mjs'
import { textures, characters, vehicles, daylight, dusk, shared } from './src/worlds/school/keys.ts'
import { endpoint } from './src/platform/storage.ts'

const root = import.meta.dirname
const path = file => resolve(root, file)
const source = file => resolve(root, 'src', file)
// Vite's client imports this one module outside the src root.
const viteDir = dirname(createRequire(import.meta.url).resolve('vite/package.json'))
const viteEnv = '/@fs' + resolve(viteDir, 'dist/client/env.mjs').replaceAll('\\', '/')
const pageUrls = new Set(pages.flatMap(page => ['/' + page, '/' + page.slice(0, -'index.html'.length)]))
const localFiles = new Map([
  ...textures.map(name => [shared(name), name]),
  ...characters.map(name => [shared(name), name]),
  ...vehicles.map(name => [shared(name), name]),
  [daylight, 'daylight-probes.bin'],
  [dusk, 'dusk-probes.bin'],
])

export default defineConfig(({ command, mode, isPreview }) => {
  const local = command === 'serve' && !isPreview && mode === 'local-assets'
  const demo = command === 'build' && mode === 'demo'
  const cdn = demo ? (process.env.VITE_ASSET_BASE_URL ?? 'https://weg-cdn.inon.space/api/weg-assets').trim().replace(/\/+$/, '') : ''
  const provider = demo ? 'demo' : local ? 'local' : process.env.WEG_ASSETS === 'supabase' ? 'supabase' : 'off'
  return {
    root: source('.'),
    resolve: { alias: { '@': source('.') } },
    envDir: root,
    publicDir: false,
    appType: 'mpa',
    cacheDir: 'node_modules/.vite-platform',
    define: {
      __WEG_ASSETS__: JSON.stringify(provider),
      __WEG_CDN__: JSON.stringify(cdn),
      __WEG_VERSION__: JSON.stringify(JSON.parse(readFileSync(path('package.json'), 'utf8')).version),
      __WEG_REVISIONS__: JSON.stringify(demo
        ? Object.fromEntries([...ASSET_BY_KEY].map(([key, asset]) => [key, asset.sha256]))
        : {}),
    },
    server: {
      hmr: local ? false : undefined,
      watch: { ignored: ['**/.agents/**', '**/_satellites/**', '**/dist-platform/**', '**/dist-demo/**'] },
      host: '127.0.0.1',
      cors: false,
      fs: { strict: true, deny: ['.env*', '**/.git/**', '**/.agents/**', '**/public/**'] },
    },
    preview: { host: '127.0.0.1', cors: false },
    build: {
      outDir: path(demo ? 'dist-demo' : 'dist-platform'),
      emptyOutDir: true,
      copyPublicDir: false,
      assetsInlineLimit: 0,
      rolldownOptions: {
        input: pages.map(source),
        output: {
          codeSplitting: {
            groups: [
              { name: 'three-addons', test: /three[\\/]examples[\\/]/, priority: 30 },
              { name: 'three-core', test: /three[\\/]build[\\/]/, priority: 20 },
              { name: 'ui-icons', test: /lucide[\\/]/, priority: 15 },
            ],
          },
        },
      },
    },
    plugins: [bundleReport(), react(), {
      name: 'weg-boundary',
      enforce: 'pre',
      transformIndexHtml(_, context) {
        if (!cdn || context.path !== '/index.html') return
        return [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(cdn).origin, crossorigin: 'anonymous' }, injectTo: 'head-prepend' }]
      },
      async buildStart() {
        if (!demo) return
        for (const [key, file] of localFiles) {
          const source = path('public/classroom/' + file)
          if (await realpath(source) !== source) this.error('Unexpected media symlink')
          const bytes = await readFile(source)
          if (ASSET_BY_KEY.get(key)?.sha256 !== createHash('sha256').update(bytes).digest('hex')) {
            this.error('Unreviewed school asset ' + key)
          }
          this.emitFile({ type: 'asset', fileName: endpoint.slice(1) + key, source: bytes })
        }
      },
      resolveId(id, importer) {
        // Give the standalone entry the same fallback providers without editing its renderer.
        if (importer === path('src/classroom/main.ts') && ['../worlds/school/environment/radiance', '../worlds/school/environment/textures', '../worlds/school/characters/characterRoster'].includes(id)) {
          return path('src/worlds/school/assets.ts')
        }
      },
      load(id) {
        if (id.startsWith(root + '/') && blocked(relative(root, id))) this.error('Private asset import blocked')
      },
      generateBundle(_, bundle) {
        const base = endpoint.slice(1)
        for (const file of Object.keys(bundle)) {
          if (demo && file.startsWith(base) && localFiles.has(file.slice(base.length))) continue
          if (!distributable(file)) this.error('Unexpected output ' + file)
        }
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const deny = () => { res.statusCode = 404; res.end() }
          const url = req.url.split('?')[0]
          if (local && url.startsWith(endpoint)) {
            const file = localFiles.get(url.slice(endpoint.length))
            if (!file || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return deny()
            try {
              const source = path('public/classroom/' + file)
              if (await realpath(source) !== source) return deny()
              res.setHeader(
                'Content-Type',
                file.endsWith('.bin') ? 'application/octet-stream'
                  : file.endsWith('.glb') ? 'model/gltf-binary' : 'image/webp',
              )
              res.setHeader('Cache-Control', 'private, no-store')
              res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
              res.end(await readFile(source))
            } catch { deny() }
            return
          }
          if (blocked(url) || url.includes('..') || /[%\\]/.test(url)) return deny()
          if (url === viteEnv || url === '/@react-refresh' || pageUrls.has(url)) return next()
          if (/^\/(?:@vite\/(?:client|env)|node_modules\/\.vite-platform\/deps\/[\w.-]+\.js)$/.test(url)) return next()
          if (/\.(?:test|spec)\./.test(url)) return deny()
          if (/^\/(?:about\/(?:main|guide|styles)|(?:app|features|shared|engine|classroom|platform|worlds|moments)\/[\w/-]+)\.(?:tsx?|(?:module\.)?css)$/.test(url)) return next()
          deny()
        })
      },
    }],
  }
})
