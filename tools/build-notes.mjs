import { readFileSync } from 'node:fs'
import { build } from 'vite'
import { distributable } from './privacy.mjs'

// Use the published guide as the single source for the chapters and experiments.
const read = file => readFileSync(file, 'utf8')
const guide = read('about/index.html')
const chapters = guide.match(/<section class="section" id="definition"[\s\S]*?(?=<\/main>)/)?.[0]
if (!chapters || !chapters.includes('id="references"')) throw Error('Missing guide chapters')
const html = read('notes/index.html')
  .replace('<!-- guide -->', () => chapters)
  .replace('本页采用 WEG 的宽收口径', '这些笔记采用较宽的定义')
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]))
for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
  if (!ids.has(id)) throw Error('Unresolved chapter: ' + id)
}
const result = await build({
  configFile: false,
  publicDir: false,
  envDir: false,
  plugins: [{
    name: 'notes-entry',
    transformIndexHtml: { order: 'pre', handler: () => html },
  }],
  build: { outDir: 'dist/notes', emptyOutDir: true, write: true },
})
for (const { output } of [result].flat()) {
  for (const file of output) {
    const content = file.type === 'chunk' ? file.code : String(file.source)
    if (!distributable(file.fileName) || /\/Users\/|_satellites|\.agents\/|\/api\/weg-|WEG_TELEMETRY/.test(content)) {
      throw Error('Unexpected notes output: ' + file.fileName)
    }
  }
}
