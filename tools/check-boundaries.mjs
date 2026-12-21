import { readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import ts from 'typescript'

const repo = resolve(import.meta.dirname, '..')
const src = resolve(repo, 'src')
const config = ts.readConfigFile(resolve(repo, 'tsconfig.json'), ts.sys.readFile).config
const options = ts.convertCompilerOptionsFromJson(config.compilerOptions, repo).options
const name = file => relative(src, file).replaceAll('\\', '/')
const files = ts.sys.readDirectory(src, ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts'], ['**/node_modules/**'])
const graph = new Map()
const violations = []

// Each exception covers exactly one old edge. Remove it when completing the named migration task.
const legacy = new Map([
  ['app/bootstrap.ts -> moments/index.ts', 'M4C.1'],
  ['classroom/main.ts -> moments/index.ts', 'M6.7'],
  ['classroom/storyArc.ts -> moments/index.ts', 'M6.6'],
  ['worlds/school/runtime.ts -> moments/index.ts', 'M6.7'],
  ['moments/index.ts -> worlds/index.ts', 'M4C.1'],
  ['moments/index.ts -> worlds/school/moments/index.ts', 'M4C.1'],
])

// Files still in classroom belong to the school world until M6.6 moves them.
function allowed(from, to) {
  const [layer, scope] = from.replace(/^classroom\//, 'worlds/school/').split('/')
  const [target, other] = to.replace(/^classroom\//, 'worlds/school/').split('/')
  if (to.startsWith('shared/lib/')) return true
  if (layer === 'shared') {
    if (scope === 'lib') return false
    return target === 'shared' && (scope === 'ui' || scope === other)
  }
  if (layer === 'app') {
    if (target === 'features') return /^features\/[^/]+\/index\.tsx?$/.test(to)
    return ['app', 'platform', 'shared'].includes(target) || to === 'worlds/index.ts'
  }
  if (layer === 'features') {
    return ['platform', 'shared'].includes(target) || (target === layer && scope === other)
  }
  if (layer === 'worlds') {
    if (target === 'worlds') return from === 'worlds/index.ts' || scope === other
    return ['platform', 'engine'].includes(target)
  }
  if (layer === 'moments') return target === 'platform'
  if (layer === 'about' && other === 'standalone' && scope !== 'standalone') return false
  return layer === target && ['engine', 'platform', 'about'].includes(layer)
}

function checkImport(file, location, specifier, typeOnly) {
  const from = name(file)
  const target = specifier.split(/[?#]/)[0]
  const local = target.startsWith('@/') || target.startsWith('/')
    ? resolve(src, target.replace(/^@?\//, ''))
    : target
  const resolved = ts.resolveModuleName(local, file, options, ts.sys).resolvedModule
  let to
  if (resolved && !resolved.isExternalLibraryImport) {
    to = name(resolved.resolvedFileName)
  } else if (/^(?:\.|\/|@\/)/.test(target)) {
    const absolute = resolve(dirname(file), local)
    if (!ts.sys.fileExists(absolute)) return violations.push(location + ' unresolved ' + specifier)
    to = name(absolute)
  } else {
    const framework = /^(?:react(?:-dom)?|lucide-react|@radix-ui\/[^/]+)(?:\/|$)/.test(target)
    const renderer = /^(?:three|three-mesh-bvh)(?:\/|$)/.test(target)
    if (framework && !/^(?:app|features|shared\/(?:ui|hooks))\//.test(from)
      || renderer && !/^(?:worlds|classroom|engine)\//.test(from)
      || target.startsWith('node:')) {
      violations.push(location + ' forbidden package ' + target)
    }
    return
  }
  const edge = from + ' -> ' + (typeOnly ? 'type ' : '') + to
  if (!allowed(from, to) && !legacy.has(edge)) violations.push(location + ' forbidden ' + edge)
  graph.get(from).add(to)
}

for (const path of files.sort()) {
  const from = name(path)
  graph.set(from, new Set())
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest)
  function visit(node) {
    let specifier
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier
    else if (ts.isImportTypeNode(node)) specifier = node.argument.literal
    else if (ts.isExternalModuleReference(node)) specifier = node.expression
    else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      ts.isIdentifier(node.expression) && node.expression.text === 'require')) specifier = node.arguments[0]
    if (specifier) {
      const line = source.getLineAndCharacterOfPosition(specifier.getStart(source)).line + 1
      const location = 'src/' + from + ':' + line
      const typeOnly = !!(node.importClause?.isTypeOnly || node.isTypeOnly || ts.isImportTypeNode(node))
      if (ts.isStringLiteralLike(specifier)) checkImport(path, location, specifier.text, typeOnly)
      else violations.push(location + ' use a literal import path')
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}

// Type-only and lazy edges must obey the same acyclic graph as static imports.
const checked = new Set()
const stack = []
function checkCycles(file) {
  if (checked.has(file)) return
  const start = stack.indexOf(file)
  if (start !== -1) {
    violations.push('cycle ' + [...stack.slice(start), file].join(' -> '))
    return
  }
  stack.push(file)
  for (const dependency of graph.get(file) ?? []) checkCycles(dependency)
  stack.pop()
  checked.add(file)
}
for (const file of graph.keys()) checkCycles(file)

console.log('Checked ' + graph.size + ' source modules')
if (violations.length) {
  console.error(violations.join('\n'))
  process.exitCode = 1
}
