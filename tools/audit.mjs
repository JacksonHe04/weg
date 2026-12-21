import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { ASSETS } from './assets/manifest.mjs'
import { blocked, distributable } from './privacy.mjs'

const output = process.argv[2]
const demo = process.argv.includes('--demo')
const approved = new Map()
for (const asset of ASSETS) {
  const match = /^worlds\/school\/(textures\/[a-z0-9_]+\.webp|characters\/(?:accessories\/)?[a-z0-9_]+\.glb|vehicles\/[a-z0-9_]+\.glb|(?:daylight|dusk)-probes\.bin)$/.exec(asset.key)
  if (!match) throw Error('Unrecognized asset key')
  approved.set(output ? 'api/weg-assets/' + asset.key : 'public/classroom/' + match[1], asset)
}
if (ASSETS.length !== 69 || approved.size !== ASSETS.length) throw Error('Expected 69 approved school assets')

function verified(file, bytes) {
  const entry = approved.get(file)
  return entry && bytes.length === entry.bytes && createHash('sha256').update(bytes).digest('hex') === entry.sha256
}

if (output) {
  const files = readdirSync(output, { recursive: true }).filter(f => !lstatSync(join(output, f)).isDirectory())
  for (const file of files) {
    const path = join(output, file)
    if (!lstatSync(path).isFile()) throw Error('Unexpected link ' + file)
    const bytes = readFileSync(path)
    if (demo && verified(file, bytes)) continue
    if (!distributable(file) || bytes.includes(0) ||
        /data:(?:image\/(?!svg\+xml,)[a-z0-9.+-]+[;,]|audio\/|video\/|application\/octet-stream)|\/Users\/|\/object\/sign\//i.test(bytes.toString())) {
      throw Error('Unexpected output ' + file)
    }
  }
  for (const entry of ['index.html', 'classroom/index.html', 'school/index.html', 'about/index.html', 'privacy/index.html',
    ...(demo ? approved.keys() : [])]) {
    if (!files.includes(entry)) throw Error('Missing ' + entry)
  }
  console.log('Output checked', files.sort())
} else {
  const git = (...args) => execFileSync('git', args, { maxBuffer: 16 * 1024 * 1024 })
  const paths = (...args) => git(...args).toString().split('\0').filter(Boolean)
  const check = path => blocked(path) && path !== 'public/classroom/CREDITS.md'
  const tracked = []
  let count = 0
  for (const path of paths('ls-files', '-z')) {
    const bytes = git('show', ':' + path)
    if (verified(path, bytes)) count++
    else if (check(path) || bytes.includes(0)) tracked.push(path)
  }
  console.log('Verified index assets', count, 'Restricted or changed', tracked.length, tracked)
  for (const ref of ['HEAD', 'origin/main']) {
    try { git('rev-parse', '--verify', '--quiet', '--end-of-options', ref + '^{commit}') }
    catch { continue }
    const names = paths('log', ref, '--format=', '--name-only', '-z').filter(check)
    console.log('Historical paths including media', ref, new Set(names).size)
  }
  if (tracked.length || count !== approved.size) process.exitCode = 1
}
