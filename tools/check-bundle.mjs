import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { pages } from './privacy.mjs'

const repo = resolve(import.meta.dirname, '..')
const cache = resolve(repo, 'node_modules/.cache/weg')
// Initial JavaScript gzip bytes measured on 8232f87 (Node 24, Vite 8.3.8).
const baseline = {
  'dist-platform': { 'index.html': 319597, 'about/index.html': 3822, 'privacy/index.html': 1421, 'school/index.html': 438428, 'classroom/index.html': 439968 },
  'dist-demo': { 'index.html': 319597, 'about/index.html': 3822, 'privacy/index.html': 1421, 'school/index.html': 443547, 'classroom/index.html': 445327 },
  'dist/notes': { 'index.html': 3792 },
}
// 8232f87, desktop evening-wake, opening=0, telemetry=0, cdn=0.
// Resource timing measures external JS. Track inline growth separately so
// moving a script into HTML cannot silently consume the remaining budget.
const revealBaseline = { 'dist-platform': 479220, 'dist-demo': 484339 }
const inlineBaseline = 1115
const growthBudget = 80 * 1024
const targets = Object.keys(baseline)
const report = dir => resolve(cache, dir.replaceAll('/', '-') + '.json')
const hash = data => createHash('sha256').update(data).digest('hex')
const normalize = path => path.replaceAll('\\', '/')

// Keep static and dynamic edges separate, using the final emitted chunks.
// Sidecars stay outside the publish directories. Never store a developer's absolute path.
function moduleName(id) {
  const path = normalize(id.split('?')[0])
  const match = path.match(/^(.*\/node_modules\/)(react|react-dom|three)\//)
  if (match) return match[2] + '@' + hash(match[1]).slice(0, 12)
  if (path.includes('/node_modules/') || path.includes('\0')) return null
  const file = normalize(relative(repo, path))
  return file.startsWith('../') ? null : file
}

export function bundleReport() {
  return {
    name: 'weg-bundle-report',
    apply: 'build',
    writeBundle(options, bundle) {
      const dir = normalize(relative(repo, options.dir))
      if (!targets.includes(dir)) return
      const files = {}
      for (const [name, file] of Object.entries(bundle)) {
        if (!/\.(?:html|css|js)$/.test(name)) continue
        const chunk = file.type === 'chunk'
        files[name] = {
          hash: hash(chunk ? file.code : file.source),
          imports: chunk ? [...file.imports, ...(file.viteMetadata?.importedCss ?? [])] : [],
          lazy: chunk ? file.dynamicImports : [],
          modules: chunk ? [...new Set(file.moduleIds.map(moduleName).filter(Boolean))] : [],
        }
      }
      mkdirSync(cache, { recursive: true })
      writeFileSync(report(dir), JSON.stringify(files))
    },
  }
}

function reachable(files, page, roots, includeLazy, separator = ' -> ') {
  const paths = new Map()
  function walk(name, route) {
    if (paths.has(name)) return
    const path = route + name
    const file = files[name]
    if (!file) throw Error('Missing dependency ' + path)
    paths.set(name, path)
    for (const next of file.imports) walk(next, path + ' -> ')
    if (includeLazy) for (const next of file.lazy) walk(next, path + ' ~> ')
  }
  for (const root of roots) walk(root, page + separator)
  return paths
}

function inlineBytes(html) {
  let bytes = 0
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!body.trim() || /\bsrc\s*=/i.test(attrs)) continue
    bytes += gzipSync(body).length
  }
  return bytes
}

// The host starts the HUD and school adapter before reveal. Follow their
// static imports, but not later requests (e.g. settings) or optional avatars.
function checkReveal(dir, files, entries, sizes, failures) {
  const host = entries.get('index.html')
  const scene = entries.get('school/index.html')
  const startup = new Map([...host.initial, ...scene.initial])
  const branches = []
  for (const [name, path] of host.initial) {
    for (const target of files[name].lazy) branches.push(reachable(files, path, [target], false, ' ~> '))
  }
  for (const id of ['src/app/main.tsx', 'src/worlds/school/index.ts']) {
    // A build may fold a startup module into the host or share its chunk
    // with the other branch. Count each emitted URL exactly once.
    const branch = [host.initial, ...branches].find(paths => [...paths.keys()].some(name => files[name].modules.includes(id)))
    if (!branch) {
      failures.push('Missing startup dependency: index.html -> ' + id)
      continue
    }
    for (const [name, path] of branch) if (!startup.has(name)) startup.set(name, path)
  }
  const scripts = [...startup.keys()].filter(name => name.endsWith('.js'))
  const external = scripts.reduce((sum, name) => sum + sizes.get(name), 0)
  const delta = external - revealBaseline[dir]
  const inline = host.inline + scene.inline
  const remaining = growthBudget - delta - Math.max(0, inline - inlineBaseline)
  console.log('Estimated desktop evening-wake reveal: external JS', external, 'delta', delta, 'inline JS', inline, 'remaining', remaining)
  if (remaining < 0) {
    const details = scripts.map(name => sizes.get(name) + ' B ' + startup.get(name))
    details.push(host.inline + ' B index.html inline', scene.inline + ' B school/index.html inline')
    failures.push('Reveal JS growth over 80 KiB by ' + -remaining + ' B:\n' + details.join('\n'))
  }
}

function check(dir) {
  if (!targets.includes(dir)) throw Error('Choose one of ' + targets.join(', '))
  const folder = resolve(repo, dir)
  const files = JSON.parse(readFileSync(report(dir), 'utf8'))
  const built = readdirSync(folder, { recursive: true }).map(normalize).filter(n => /\.(?:html|css|js)$/.test(n))
  const expected = dir === 'dist/notes' ? ['index.html'] : pages
  const sizes = new Map()
  const instances = new Map()
  const failures = []
  if (built.length !== Object.keys(files).length) throw Error('Rebuild before checking ' + dir)
  for (const name of built) {
    const bytes = readFileSync(resolve(folder, name))
    const file = files[name]
    if (hash(bytes) !== file?.hash) throw Error('Stale bundle report: ' + dir + '/' + name)
    if (name.endsWith('.html') && !expected.includes(name)) throw Error('Unexpected entry ' + name)
    sizes.set(name, gzipSync(bytes).length)
    for (const id of file.modules) {
      if (/(^|\/)(?:__tests__|__fixtures__|tests?|fixtures?|mocks?)(\/|$)|\.(?:test|spec)\./.test(id)) {
        throw Error('Test code in ' + name + ' -> ' + id)
      }
      const pkg = id.match(/^(react|react-dom|three)@/)?.[1]
      if (!pkg) continue
      const prior = instances.get(pkg)
      if (prior && prior.id !== id) throw Error('Multiple ' + pkg + ' installations in ' + prior.name + ' and ' + name)
      instances.set(pkg, { id, name })
    }
  }

  const entries = new Map()
  console.log(dir + ' gzip bytes (-> static, ~> lazy)')
  for (const page of expected) {
    const html = readFileSync(resolve(folder, page), 'utf8')
    const boot = html.match(/<script\b[^>]*\bid=["']weg-boot["'][^>]*>([\s\S]*?)<\/script\s*>/i)?.[1] ?? ''
    const roots = [...new Set([
      ...[...html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']\/(assets\/[^"']+\.(?:js|css))["']/g)].map(m => m[1]),
      ...[...boot.matchAll(/["']\/(assets\/[\w.-]+\.(?:js|css))["']/g)].map(m => m[1]),
    ])]
    if (!roots.some(file => file.endsWith('.js'))) throw Error('Missing JS entry ' + page)
    const initial = reachable(files, page, roots, false)
    entries.set(page, { initial, inline: inlineBytes(html) })
    const all = reachable(files, page, roots, true)
    const main = page === 'index.html' && dir !== 'dist/notes'
    const scene = page === 'school/index.html' || page === 'classroom/index.html'
    const total = (paths, suffix) => [...paths.keys()].reduce((sum, n) => sum + (n.endsWith(suffix) ? sizes.get(n) : 0), 0)
    const js = total(initial, '.js')
    if (!Object.hasOwn(baseline[dir], page)) throw Error('Record a baseline for ' + dir + '/' + page)
    const delta = js - baseline[dir][page]
    console.log(page, 'JS', js, 'delta', delta, 'CSS', total(initial, '.css'), 'lazy JS', total(all, '.js') - js)
    if (main && delta > growthBudget) {
      failures.push('Root JS growth over 80 KiB: ' + [...initial.values()].join('\n'))
    }
    for (const [name, path] of all) {
      const modules = files[name].modules
      const react = modules.find(id => /^react(?:-dom)?@/.test(id))
      const campus = modules.find(id => /^(three@|src\/(classroom|engine|worlds\/school)\/)/.test(id))
      if (!main && react) failures.push('React leaked: ' + path + ' -> ' + react)
      if (!main && !scene && campus) failures.push('Campus leaked: ' + path + ' -> ' + campus)
      if (main && react && !initial.has(name)) console.log('  lazy React:', path)
      if (!main || !initial.has(name)) continue
      if (modules.includes('src/worlds/school/index.ts')) failures.push('World loaded eagerly: ' + path)
      if (react || modules.some(id => id.startsWith('three@'))) console.log('  initial framework:', initial.get(name))
    }
  }
  if (Object.hasOwn(revealBaseline, dir)) checkReveal(dir, files, entries, sizes, failures)
  if (failures.length) throw Error(failures.join('\n'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const dir of process.argv.length > 2 ? process.argv.slice(2) : targets) check(dir)
}
