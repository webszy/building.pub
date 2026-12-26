import { readFileSync, existsSync, realpathSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createRequire } from 'node:module'

const { pascalCase, splitByCase } = createRequire(import.meta.resolve('nuxt'))('scule')

// Match the installed Nuxt naming rule: submit/SubmitProcess.vue and
// submit/submit_begin.vue resolve to SubmitProcess and SubmitBegin.
function autoImportName(relativePath) {
  const parts = relativePath.replace(/\.vue$/, '').replace(/\.client$/, '').split(path.sep)
  const fileParts = splitByCase(parts.pop())
  const prefixParts = parts.flatMap(part => splitByCase(part))
  const fileName = fileParts.join('/').toLowerCase()
  let prefixLength = prefixParts.length
  for (let index = prefixParts.length - 1; index >= 0; index--) {
    const suffix = prefixParts.slice(index).join('/').toLowerCase()
    if (fileName === suffix || fileName.startsWith(`${suffix}/`)) prefixLength = index
  }
  return pascalCase([...prefixParts.slice(0, prefixLength), ...fileParts].join('-'))
}

const defaultRoot = fileURLToPath(new URL('../', import.meta.url))
const allowedStates = new Set(['ready', 'loading', 'empty', 'error'])

function checkedFile(root, file, extension) {
  if (typeof file !== 'string' || !file.endsWith(extension) || path.isAbsolute(file)) throw new Error(`Invalid ${extension} path: ${file}`)
  const resolved = path.resolve(root, file)
  const relative = path.relative(root, resolved)
  if (relative.startsWith('..') || !existsSync(resolved)) throw new Error(`Missing or unsafe path: ${file}`)
  const realRelative = path.relative(realpathSync(root), realpathSync(resolved))
  if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) throw new Error(`Path escapes repository: ${file}`)
  return resolved
}

function macroPropertyNames(ast, macro) {
  const names = []
  const visited = new WeakSet()
  function visit(node) {
    if (!node || typeof node !== 'object') return
    if (visited.has(node)) return
    visited.add(node)
    if (node.type === 'CallExpression' && node.callee?.name === macro) {
      for (const member of node.typeParameters?.params?.[0]?.members ?? []) {
        if (member.key?.name) names.push(member.key.name)
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit)
      else if (value && typeof value === 'object') visit(value)
    }
  }
  visit(ast)
  return names.sort()
}

function componentFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name)
    return entry.isDirectory() ? componentFiles(file) : entry.name.endsWith('.vue') ? [file] : []
  })
}

/** Validate existence, containment, discovery coverage, Vue prop/slot names and version metadata. */
export function validateRegistry(root = defaultRoot) {
  root = path.resolve(root)
  const registry = JSON.parse(readFileSync(path.join(root, 'registry/components.json'), 'utf8'))
  if (registry.schemaVersion !== 1 || !Array.isArray(registry.components)) throw new Error('Unsupported registry schema')
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  for (const [name, version] of Object.entries(registry.dependencies)) {
    if ((pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]) !== version) throw new Error(`Stale dependency metadata: ${name}`)
  }
  const names = new Set()
  const sources = new Set()
  for (const entry of registry.components) {
    if (!entry.name || names.has(entry.name)) throw new Error(`Duplicate or missing component name: ${entry.name}`)
    if (!['ui', 'marketing', 'auth', 'billing'].includes(entry.category) || !['public', 'internal'].includes(entry.visibility)) throw new Error(`Invalid category/visibility: ${entry.name}`)
    if (!entry.purpose || !Array.isArray(entry.keywords) || !entry.keywords.length) throw new Error(`Missing discovery metadata: ${entry.name}`)
    names.add(entry.name)
    const source = checkedFile(root, entry.source, '.vue')
    if (sources.has(source)) throw new Error(`Duplicate source: ${entry.source}`)
    sources.add(source)
    const expectedName = autoImportName(path.relative(path.join(root, 'app/components'), source))
    if (entry.name !== expectedName) throw new Error(`Auto-import name mismatch: ${entry.name}; expected ${expectedName}`)
    const documentation = checkedFile(root, entry.docs, '.md')
    const docs = readFileSync(documentation, 'utf8')
    if (!docs.includes(entry.name) || !docs.includes('```vue')) throw new Error(`Missing named usage example: ${entry.name}`)
    const { descriptor, errors } = parse(readFileSync(source, 'utf8'), { filename: source })
    if (errors.length) throw new Error(`Invalid Vue source: ${entry.source}`)
    const script = descriptor.scriptSetup || descriptor.script ? compileScript(descriptor, {
      id: entry.name,
      fs: { fileExists: existsSync, readFile: file => readFileSync(file, 'utf8') },
    }) : { scriptSetupAst: [] }
    const declaredProps = macroPropertyNames(script.scriptSetupAst, 'defineProps')
    if (!Array.isArray(entry.props) || new Set(entry.props.map(prop => prop.name)).size !== entry.props.length) throw new Error(`Duplicate/invalid props: ${entry.name}`)
    const registeredProps = entry.props.map(prop => prop.name).sort()
    if (JSON.stringify(declaredProps) !== JSON.stringify(registeredProps)) throw new Error(`Prop metadata mismatch: ${entry.name}: expected ${declaredProps.join(', ')}`)
    for (const prop of entry.props) {
      if (!prop.type || typeof prop.required !== 'boolean' || !prop.description || !docs.includes(`\`${prop.name}\``)) throw new Error(`Incomplete prop docs: ${entry.name}.${prop.name}`)
    }
    if (!Array.isArray(entry.slots) || new Set(entry.slots.map(slot => slot.name)).size !== entry.slots.length) throw new Error(`Duplicate/invalid slots: ${entry.name}`)
    const declaredSlots = macroPropertyNames(script.scriptSetupAst, 'defineSlots')
    if (JSON.stringify(declaredSlots) !== JSON.stringify(entry.slots.map(slot => slot.name).sort())) throw new Error(`Slot metadata mismatch: ${entry.name}`)
    for (const slot of entry.slots) if (!slot.description || !slot.scope || !docs.includes(`\`${slot.name}\``)) throw new Error(`Incomplete slot docs: ${entry.name}.${slot.name}`)
    if (!Array.isArray(entry.states) || !entry.states.length || entry.states.some(state => !allowedStates.has(state))) throw new Error(`Invalid states: ${entry.name}`)
  }
  for (const file of componentFiles(path.join(root, 'app/components'))) {
    if (!sources.has(file)) throw new Error(`Unregistered component: ${path.relative(root, file)}`)
  }
  return { components: names.size, dependencies: registry.dependencies }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = validateRegistry()
    console.log(`Registry valid: ${result.components} components; sources, docs, props, slots and versions checked.`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
