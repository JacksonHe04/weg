import { isAbsolute, relative, resolve } from 'node:path'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

const root = import.meta.dirname
const repo = resolve(root, '../..')
const allowed = new Set([
  'tools/preview/index.html', 'tools/preview/frame.html',
  'tools/preview/shell.ts', 'tools/preview/frame.tsx',
  'tools/preview/shell.css', 'tools/preview/frame.css',
  'tools/tests/mockWorld.mjs',
  'src/features/hud/index.ts', 'src/features/hud/Toolbar.tsx',
  'src/features/hud/MuteButton.tsx', 'src/features/hud/mute.ts',
  'src/features/hud/WorldClock.tsx', 'src/features/hud/Notifications.tsx',
  'src/shared/ui/IconButton.tsx', 'src/shared/ui/worldClock.css',
  'src/app/styles/index.css', 'src/platform/input.ts',
  'src/platform/session/snapshot.ts', 'src/platform/session/worldSession.ts',
  'src/platform/world/capabilities.ts',
])

// Bundle a closed set of modules. Never run the application's Vite plugins or
// expose its source tree through a development server.
export async function bundlePreview() {
  const result = await build({
    root,
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [
      react(),
      {
        name: 'preview-inputs',
        enforce: 'pre',
        load(id) {
          if (!isAbsolute(id)) return
          const file = relative(repo, id.split('?')[0]).replaceAll('\\', '/')
          if (allowed.has(file)) return
          const dependency = file.slice(file.lastIndexOf('node_modules/') + 'node_modules/'.length)
          if (file.startsWith('node_modules/') && /^(react|react-dom|scheduler|lucide-react)\//.test(dependency)) return
          this.error('Unexpected preview import: ' + file)
        },
      },
    ],
    build: {
      write: false,
      assetsInlineLimit: 0,
      modulePreload: false,
      rolldownOptions: { input: ['index.html', 'frame.html'].map(file => resolve(root, file)) },
    },
  })

  const files = new Map()
  for (const { output } of [result].flat()) {
    for (const file of output) {
      if (!/^(?:index\.html|frame\.html|assets\/[\w.-]+\.(?:js|css))$/.test(file.fileName)) {
        throw Error('Unexpected preview output: ' + file.fileName)
      }
      if (file.type === 'chunk' && file.dynamicImports.length) throw Error('Preview must be self-contained')
      files.set('/' + file.fileName, file.type === 'chunk' ? file.code : file.source)
    }
  }
  return files
}
