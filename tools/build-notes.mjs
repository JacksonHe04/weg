import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { bundleReport } from './check-bundle.mjs'
import { distributable } from './privacy.mjs'

// Use the published guide as the single source for the chapters and experiments.
const repo = resolve(import.meta.dirname, '..')
const guide = readFileSync(resolve(repo, 'src/about/index.html'), 'utf8')
const chapters = guide.match(/<!-- guide:start -->([\s\S]*?)<!-- guide:end -->/)?.[1]
if (!chapters) throw Error('Missing guide chapter markers')

function insertGuide(template) {
  const html = template
    .replace('<!-- guide -->', () => chapters)
    .replace('本页采用 WEG 的宽收口径', '这些笔记采用较宽的定义')
  const ids = new Set()
  for (const [, id] of html.matchAll(/\sid="([^"]+)"/g)) {
    if (ids.has(id)) throw Error('Duplicate ID: ' + id)
    ids.add(id)
  }
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
    if (!ids.has(id)) throw Error('Unresolved chapter: ' + id)
  }
  return html
}

const result = await build({
  root: resolve(repo, 'src/about/standalone'),
  configFile: false,
  publicDir: false,
  envDir: false,
  plugins: [bundleReport(), {
    name: 'notes-entry',
    transformIndexHtml: { order: 'pre', handler: insertGuide },
  }],
  build: { outDir: resolve(repo, 'dist/notes'), emptyOutDir: true, write: true },
})
for (const { output } of [result].flat()) {
  for (const file of output) {
    const content = file.type === 'chunk' ? file.code : String(file.source)
    if (!distributable(file.fileName) || /\/Users\/|_satellites|\.agents\/|\/api\/weg-|WEG_TELEMETRY/.test(content)) {
      throw Error('Unexpected notes output: ' + file.fileName)
    }
  }
}
