import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

function git(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', ...opts }).trim()
}

function replaceVersionInJson(raw, nextVersion) {
  const updated = raw.replace(/("version"\s*:\s*")([^"]+)(")/, `$1${nextVersion}$3`)
  if (updated === raw) {
    throw new Error('[Version Bump] Failed to locate "version" field in package.json')
  }
  return updated
}

const root = git(['rev-parse', '--show-toplevel'])
const pkgPath = path.join(root, 'package.json')

let stagedRaw
try {
  stagedRaw = execFileSync('git', ['show', ':package.json'], { cwd: root, encoding: 'utf8' })
} catch {
  stagedRaw = fs.readFileSync(pkgPath, 'utf8')
}

const pkg = JSON.parse(stagedRaw)
if (typeof pkg.version !== 'string') {
  throw new Error('[Version Bump] Missing string "version" in package.json')
}

const parts = pkg.version.split('.')
if (parts.length !== 3 || parts.some(part => !/^\d+$/.test(part))) {
  throw new Error(`[Version Bump] Invalid 3-part version format in package.json: ${pkg.version}`)
}

// Strictly bump PATCH (3rd segment) only; MAJOR and MINOR are reserved for explicit milestones.
const nextVersion = `${parts[0]}.${parts[1]}.${Number(parts[2]) + 1}`
const nextStagedRaw = replaceVersionInJson(stagedRaw, nextVersion)

const diskRaw = fs.readFileSync(pkgPath, 'utf8')
const nextDiskRaw = diskRaw === stagedRaw ? nextStagedRaw : replaceVersionInJson(diskRaw, nextVersion)
fs.writeFileSync(pkgPath, nextDiskRaw, 'utf8')

// Write the bumped blob directly into the active index (supports normal commits and `git commit --only`).
const blobSha = git(['hash-object', '-w', '--stdin'], { cwd: root, input: nextStagedRaw })
git(['update-index', '--cacheinfo', `100644,${blobSha},package.json`], { cwd: root })

console.log(`[Version Bump] package.json version bumped to ${nextVersion}`)
