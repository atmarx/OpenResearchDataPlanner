import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, babelParse, walkIdentifiers, extractIdentifiers } from '@vue/compiler-sfc'

// A script that calls a helper it never declared builds, passes every other
// test, and throws the first time someone clicks (v1.1.2 shipped one: the
// suggest-edits picker called a `root()` that a refactor had moved away).
// There is no linter here, so this is the one rule we most need from one:
// every name a script uses is imported, declared, or a known global.

const SRC = fileURLToPath(new URL('../src', import.meta.url))
const BROWSER = ['window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage',
  'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'matchMedia', 'alert', 'confirm',
  'Element', 'HTMLElement', 'Node', 'Image', 'CustomEvent', 'KeyboardEvent', 'FileReader', 'DOMParser',
  'ResizeObserver', 'IntersectionObserver', 'MutationObserver', 'NodeFilter', 'CSS']
const MACROS = ['defineProps', 'defineEmits', 'defineExpose', 'defineModel', 'defineOptions', 'defineSlots', 'withDefaults']
const KNOWN = new Set([...Object.getOwnPropertyNames(globalThis), ...BROWSER, 'undefined', 'arguments', 'import'])

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = join(dir, e.name)
    if (e.isDirectory()) return files(full)
    return /\.(vue|js)$/.test(e.name) ? [full] : []
  })
}

/** Names declared at the top of a module: imports, const/let/var, functions, classes. */
function topLevel(ast) {
  const names = new Set()
  const declare = d => {
    if (!d) return
    if (d.type === 'VariableDeclaration') for (const v of d.declarations) for (const id of extractIdentifiers(v.id)) names.add(id.name)
    else if (d.id?.name) names.add(d.id.name)   // function, class
  }
  for (const node of ast.body) {
    if (node.type === 'ImportDeclaration') for (const s of node.specifiers) names.add(s.local.name)
    else if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') declare(node.declaration)
    else declare(node)
  }
  return names
}

/** Names a script uses that nothing declares. */
export function undeclared(code, extra = []) {
  const ast = babelParse(code, { sourceType: 'module' }).program
  if (!ast.body.length) return []
  const declared = topLevel(ast)
  const missing = new Set()
  walkIdentifiers(ast, (id, parent, stack, isReference, isLocal) => {
    if (!isReference || isLocal) return
    if (declared.has(id.name) || KNOWN.has(id.name) || extra.includes(id.name)) return
    missing.add(id.name)
  }, true)
  return [...missing]
}

function scripts(file) {
  const text = readFileSync(file, 'utf8')
  if (file.endsWith('.js')) return [{ code: text, extra: [] }]
  const { descriptor } = parse(text, { filename: file })
  return [descriptor.script, descriptor.scriptSetup].filter(Boolean).map(b => ({ code: b.content, extra: MACROS }))
}

describe('every name a script uses is declared', () => {
  it('catches a helper that was never declared', () => {
    expect(undeclared("const a = 1\nfunction go(on) { root().classList.toggle('x', on); return a }")).toEqual(['root'])
    expect(undeclared("import { ref } from 'vue'\nconst { a, b: [c] } = ref({})\nexport function f(x) { const y = x; return [a, c, y, document.body] }")).toEqual([])
  })

  const all = files(SRC)
  it('finds the source', () => expect(all.length).toBeGreaterThan(100))

  it('in every component, store, composable and lib file', () => {
    const found = []
    for (const file of all) {
      for (const { code, extra } of scripts(file)) {
        const names = undeclared(code, extra)
        if (names.length) found.push(`${relative(SRC, file)}: ${names.join(', ')}`)
      }
    }
    expect(found).toEqual([])
  }, 60000)   // parses every source file: slow when the whole suite runs at once
})
