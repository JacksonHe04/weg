import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { blocked, distributable } from './privacy.mjs'

const output = process.argv[2]
if (output) {
  const files = readdirSync(output, { recursive: true }).filter(f => !lstatSync(join(output, f)).isDirectory())
  for (const file of files) {
    const path = join(output, file)
    if (!distributable(file) || !lstatSync(path).isFile() ||
        /data:(?:image\/(?!svg\+xml,)|audio\/|video\/|application\/octet-stream)|\/Users\/|\/object\/sign\//i.test(readFileSync(path, 'utf8'))) {
      throw Error('Unexpected output ' + file)
    }
  }
  for (const entry of ['index.html', 'classroom/index.html', 'school/index.html', 'about/index.html']) {
    if (!files.includes(entry)) throw Error('Missing ' + entry)
  }
  console.log('Output checked', files.sort())
} else {
  const paths = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean)
  const check = path => blocked(path) && path !== 'public/classroom/CREDITS.md'
  const tracked = paths('ls-files', '-z').filter(check)
  console.log('Restricted index entries', tracked.length, tracked)
  for (const ref of ['HEAD', 'origin/main']) {
    const names = paths('log', ref, '--format=', '--name-only', '-z').filter(check)
    console.log('Historical paths', ref, new Set(names).size)
  }
  if (tracked.length) process.exitCode = 1
}
