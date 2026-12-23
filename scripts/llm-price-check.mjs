// What changed in the LLM API price list since we last checked it.
//
//   node scripts/llm-price-check.mjs                    # fetch BenchLM's file and compare
//   node scripts/llm-price-check.mjs --save NEW.json    # ... and keep a copy for next time
//   node scripts/llm-price-check.mjs --prev OLD.json    # new models only since that copy
//   node scripts/llm-price-check.mjs FILE.json          # compare against a saved copy
//
// It compares config/calculators.yaml with BenchLM's public pricing file
// (https://benchlm.ai/data/pricing.json: no key, no reads used) and prints
// what to look at: a price that differs, a model we list that it doesn't,
// and a model from a provider we cover that we don't list.
//
// It is a tripwire, not a source.  BenchLM's data is CC BY-NC 4.0 and its
// terms want a license to redistribute it, so nothing it prints is copied
// into the config.  Each of its rows cites the provider's own page in its
// note; confirm the number there, and the config carries the provider's
// figure with the provider's link, as it always has.
//
// It writes nothing and exits 0 whatever it finds.  A difference isn't an
// error: some are on purpose (a price we budget ahead of a known rise).

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'

const SOURCE = 'https://benchlm.ai/data/pricing.json'
const PROVIDERS = ['OpenAI', 'Anthropic', 'Google', 'DeepSeek']
const HERE = path.dirname(fileURLToPath(import.meta.url))

const norm = (s) => s.toLowerCase().replace(/claude|gemini/g, '').replace(/[^a-z0-9]/g, '')

const cfgPath = path.resolve(HERE, '..', 'config', 'calculators.yaml')
const models = yaml.load(fs.readFileSync(cfgPath, 'utf8')).calculator_config['llm-api-costs'].models
  .filter((m) => !m.route_only) // Azure's prices: cloud-price-check.mjs has those

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1] }
const prevPath = flag('--prev')
const savePath = flag('--save')
const saved = args[0]
const data = saved
  ? JSON.parse(fs.readFileSync(saved, 'utf8'))
  : await (await fetch(SOURCE, { headers: { 'User-Agent': 'ordp-price-check' } })).json()

if (savePath) fs.writeFileSync(savePath, JSON.stringify(data))

// The current row per model: priced, from a provider we cover, not marked historical.
const theirs = new Map()
for (const r of data.items) {
  if (!PROVIDERS.includes(r.creator) || r.inputPrice == null) continue
  if ((r.note || '').startsWith('Historical')) continue
  if (!theirs.has(norm(r.model))) theirs.set(norm(r.model), r)
}
const ours = new Map(models.map((m) => [norm(m.label), m]))

const changed = []
const unmatched = []
for (const [k, m] of ours) {
  const r = theirs.get(k)
  if (!r) { unmatched.push(m.label); continue }
  if (r.inputPrice !== m.input_per_million || r.outputPrice !== m.output_per_million) {
    changed.push(`  ${m.label}: ours $${m.input_per_million} / $${m.output_per_million}, theirs $${r.inputPrice} / $${r.outputPrice}\n    ${r.note || ''}`)
  }
}
// Without --prev this is every model of theirs we don't list, old ones included.
const before = prevPath ? new Set(JSON.parse(fs.readFileSync(prevPath, 'utf8')).items.map((r) => norm(r.model))) : null
const absent = [...theirs].filter(([k]) => !ours.has(k) && !(before && before.has(k))).map(([, r]) => `  ${r.creator}: ${r.model} ($${r.inputPrice} / $${r.outputPrice})`)

console.log(`BenchLM pricing, source updated ${data.sourceLastUpdated} (${SOURCE})`)
console.log(`Data from BenchLM.ai, ${data.license}.  Confirm each number on the provider's page before it goes in the config.\n`)
console.log(`Prices that differ (${changed.length}):`)
console.log(changed.join('\n') || '  none')
console.log(`\nWe list, they don't (${unmatched.length}); a specialized or preview model, or a name that doesn't match:`)
console.log(unmatched.map((l) => `  ${l}`).join('\n') || '  none')
console.log(before
  ? `\nNew since ${prevPath}, and we don't list them (${absent.length}):`
  : `\nThey list, we don't (${absent.length}); new models, and old ones we dropped on purpose:`)
console.log(absent.sort().join('\n') || '  none')
