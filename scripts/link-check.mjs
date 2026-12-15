// Do the outside links in the app still go where we say they go?
//
//   node scripts/link-check.mjs                  # check every external link
//   node scripts/link-check.mjs --save OUT.json  # ... and keep the results
//   node scripts/link-check.mjs --only ai        # just /ai guidance + clinical config
//
// It finds every http(s) URL in src/ and config/ (placeholders for the
// fictional Northwinds University skipped), fetches each once, and sorts them:
//
//   broken          404/410, no such host, or connection refused — fix these
//   moved           resolves, but somewhere else — read the new page; is it
//                   still the document we cite?  (A redirect that only adds
//                   https or a trailing slash isn't listed.)
//   couldn't check  401/403/429/5xx, a reset or a timeout — usually a site that blocks
//                   scripts; open it in a browser before deciding anything
//
// Run it monthly, next to scripts/llm-price-check.mjs.  It is network-bound
// and sites block bots, so it is not part of `npm test` and never fails a
// build: it writes nothing (unless --save) and exits 0 whatever it finds.
// A link that resolves can still cite a page that changed what it says;
// this only catches the ones that stopped resolving.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EXTS = new Set(['.vue', '.js', '.mjs', '.yaml', '.yml', '.hbs', '.md'])
const SCOPES = {
  all: ['src', 'config'],
  ai: ['src/ai-guidance', 'src/lib', 'config/ai-guidance', 'config/clinical']
}
// Fictional-institution placeholders and documentation hosts, not real citations.
const PLACEHOLDER = /(^|\.)(northwinds\.edu|example\.(com|org|edu)|localhost)$|^127\./
const URL_RE = /https?:\/\/[^\s"'`<>)\]}|\\]+/g
const UA = 'Mozilla/5.0 (compatible; ordp-link-check)'
const TIMEOUT_MS = 20000
const CONCURRENCY = 8

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1] }
const savePath = flag('--save')
const scope = SCOPES[flag('--only') || 'all']
if (!scope) { console.error(`--only must be one of: ${Object.keys(SCOPES).join(', ')}`); process.exit(2) }

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) yield* walk(p)
    else if (EXTS.has(path.extname(e.name))) yield p
  }
}

// url -> [file:line, ...]
const found = new Map()
for (const dir of scope) {
  const abs = path.join(ROOT, dir)
  if (!fs.existsSync(abs)) continue
  for (const file of walk(abs)) {
    const rel = path.relative(ROOT, file)
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      for (let url of line.match(URL_RE) || []) {
        url = url.replace(/[.,;:!?*]+$/, '')
        if (/[{}$<]/.test(url) || url.endsWith('=')) continue // template placeholders
        let host
        try { host = new URL(url).hostname } catch { continue }
        // Placeholder hosts, and Northwinds accounts on real services (calendly, zoom, vimeo).
        if (PLACEHOLDER.test(host) || /northwinds/i.test(url)) continue
        if (!found.has(url)) found.set(url, [])
        found.get(url).push(`${rel}:${i + 1}`)
      }
    })
  }
}

// Same page if only the scheme, a leading www., a trailing slash or index.html,
// or the query string changed (cookie-check and tracking redirects).
const canon = (u) => {
  const x = new URL(u)
  return `${x.hostname.replace(/^www\./, '')}${x.pathname.replace(/\/index\.html?$/, '').replace(/\/+$/, '')}`
}
// A DOI resolving to its publisher is the DOI working, not the link moving.
const isDoi = (u) => new URL(u).hostname === 'doi.org'

async function check(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, {
        method,
        redirect: 'follow',
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*' },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      res.body?.cancel?.()
      // Some servers refuse HEAD but serve GET; only trust a HEAD success.
      if (method === 'HEAD' && res.status >= 400) continue
      return { status: res.status, finalUrl: res.url }
    } catch (err) {
      if (method === 'GET') return { status: 0, error: err.name === 'TimeoutError' ? 'timeout' : (err.cause?.code || err.message) }
    }
  }
}

const urls = [...found.keys()].sort()
const results = []
let next = 0
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < urls.length) {
    const url = urls[next++]
    results.push({ url, where: found.get(url), ...(await check(url)) })
  }
}))
results.sort((a, b) => a.url.localeCompare(b.url))

const broken = []
const moved = []
const unchecked = []
for (const r of results) {
  // No such host, or nothing listening: gone.  A reset or timeout is usually bot-blocking.
  const dnsOrRefused = r.status === 0 && /ENOTFOUND|ECONNREFUSED|CERT/.test(r.error)
  if (r.status === 404 || r.status === 410 || dnsOrRefused) broken.push(r)
  else if (r.status === 0 || r.status === 401 || r.status === 403 || r.status === 429 || r.status >= 500) unchecked.push(r)
  else if (r.status < 400 && r.finalUrl && !isDoi(r.url) && canon(r.finalUrl) !== canon(r.url)) moved.push(r)
  else if (r.status >= 400) broken.push(r)
}

const show = (list, describe) => list.length
  ? list.map((r) => `  ${r.url}\n    ${describe(r)}\n    in ${r.where.join(', ')}`).join('\n')
  : '  none'

console.log(`Link check, ${new Date().toISOString().slice(0, 10)}: ${urls.length} external links in ${scope.join(', ')}\n`)
console.log(`Broken (${broken.length}):`)
console.log(show(broken, (r) => r.status ? `HTTP ${r.status}` : r.error))
console.log(`\nMoved (${moved.length}); does the new page still say what we cite it for?`)
console.log(show(moved, (r) => `-> ${r.finalUrl}`))
console.log(`\nCouldn't check (${unchecked.length}); open these in a browser:`)
console.log(show(unchecked, (r) => r.status ? `HTTP ${r.status}` : r.error))

if (savePath) {
  fs.writeFileSync(savePath, JSON.stringify({ checked: new Date().toISOString(), scope, results }, null, 2))
  console.log(`\nSaved ${results.length} results to ${savePath}`)
}
