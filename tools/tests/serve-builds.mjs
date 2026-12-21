import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { preview } from 'vite'

const root = resolve(import.meta.dirname, '../..')

// Exercise exactly the audited builds. Each server gets its own empty loopback port.
export default async function setup() {
  const servers = []
  // Keep directly launched Firefox away from the user's protected macOS profile.
  const firefoxData = process.platform === 'darwin' && !process.env.MOZ_APP_DATA
    ? mkdtempSync(resolve(tmpdir(), 'weg-firefox-')) : undefined
  if (firefoxData) process.env.MOZ_APP_DATA = firefoxData
  const close = async () => {
    try {
      await Promise.all(servers.map(server => server.close()))
    } finally {
      if (firefoxData) {
        delete process.env.MOZ_APP_DATA
        rmSync(firefoxData, { recursive: true, force: true })
      }
    }
  }
  async function serve(dir) {
    const outDir = resolve(root, dir)
    if (!existsSync(resolve(outDir, 'index.html'))) throw Error('Build ' + dir + ' before running the browser tests')
    const server = await preview({
      root, configFile: false, envDir: false, publicDir: false, appType: 'mpa',
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true },
    })
    servers.push(server)
    return 'http://127.0.0.1:' + server.httpServer.address().port
  }
  try {
    process.env.WEG_TEST_SITE = await serve(process.env.WEG_TEST_DEMO === '1' ? 'dist-demo' : 'dist-platform')
    process.env.WEG_TEST_READING = await serve('dist/notes')
    return close
  } catch (error) {
    await close()
    throw error
  }
}
