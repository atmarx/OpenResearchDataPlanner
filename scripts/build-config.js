#!/usr/bin/env node

/**
 * OpenResearchDataPlanner Config Build Script
 *
 * Compiles YAML configuration files into a single JSON file for the frontend.
 * Also validates referential integrity between config files.
 *
 * Usage:
 *   node scripts/build-config.js           # Build config.json
 *   node scripts/build-config.js --validate-only  # Validate without building
 */

import fs from 'fs'
import path from 'path'
import yaml from 'js-yaml'
import { fileURLToPath } from 'url'
import { resolveCalculatorTarget } from '../src/lib/calculatorTargets.js'
import { BILLING_PERIODS } from '../src/lib/pricing.js'
import { validateNavigation } from '../src/lib/navigation.js'
import { validateWalkthroughs } from '../src/lib/walkthroughs.js'
import { validateDraftNotice } from '../src/lib/draftNotice.js'
import { staleGuides, staleGuidesMessage } from '../src/lib/guideReviews.js'
import { selectLayer, createConfigReader, reviewMode, inCI } from './lib/layers.js'
import { buildQueue } from './review-upstream.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')

const CONFIG_DIR = path.join(ROOT_DIR, 'config')
const OUTPUT_DIR = path.join(ROOT_DIR, 'public')
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'config.json')

const VALIDATE_ONLY = process.argv.includes('--validate-only')

// The base config/ plus the active school layer (layers/<name>/), merged.
// See scripts/lib/layers.js and docs/ADMIN-GUIDE/LAYERS.md.
let reader = null
function getReader() {
  if (!reader) reader = createConfigReader({ baseDir: CONFIG_DIR, layer: selectLayer(ROOT_DIR) })
  return reader
}

// Config files to load. Order only sets load/log order and key order in
// config.json — validation runs after everything is loaded. Each file becomes
// config.<basename with - -> _> (tier-questionnaire.yaml -> tier_questionnaire),
// which is the key the app reads.
export const CONFIG_FILES = [
  'meta.yaml',
  'categories.yaml',
  'tiers.yaml',
  'tier-questionnaire.yaml',
  'tier-workflow.yaml',
  'services.yaml',
  'service-families.yaml',
  'cloud-prices.yaml',
  'mappings.yaml',
  'bundles.yaml',
  'retention.yaml',
  'software.yaml',
  'acronyms.yaml',
  'calculators.yaml',
  'help.yaml',
  'help-videos.yaml',
  'legal.yaml',
  'explainers.yaml',
  'navigation.yaml'
]

/**
 * Load a YAML file (base + layer) and return parsed content
 */
function loadYamlFile(filename) {
  return getReader().yaml(filename)
}

/**
 * Load all DMP templates from dmp-templates/ (base + layer).
 * Key format: "hpc-slurm/low" (path without .md).
 */
function loadDmpTemplates() {
  const templates = {}
  const r = getReader()
  const files = r.files('dmp-templates').filter(f => f.endsWith('.md'))
  if (!files.length) console.warn('Warning: no DMP templates found (dmp-templates/)')
  for (const rel of files) {
    templates[rel.replace(/^dmp-templates\//, '').replace(/\.md$/, '')] = r.text(rel)
  }
  return templates
}

/**
 * Load export templates from export-templates/ (base + layer).
 * Key format: "slate-export" (without .md.hbs).
 */
function loadExportTemplates() {
  const templates = {}
  const r = getReader()
  for (const rel of r.files('export-templates').filter(f => f.endsWith('.md.hbs') && !f.slice('export-templates/'.length).includes('/'))) {
    templates[rel.replace(/^export-templates\//, '').replace(/\.md\.hbs$/, '')] = r.text(rel)
  }
  return templates
}

/** Every top-level .yaml in a config subdirectory, keyed by basename. */
function loadYamlDir(sub) {
  const out = {}
  const r = getReader()
  const files = r.files(sub).filter(f => f.endsWith('.yaml') && !f.slice(sub.length + 1).includes('/'))
  if (!files.length) console.warn(`Warning: no configs found in ${sub}/`)
  for (const rel of files) out[path.basename(rel, '.yaml')] = r.yaml(rel)
  return out
}

/** AI guidance applet configs (general track) */
function loadAiGuidance() {
  return loadYamlDir('ai-guidance')
}

/** Clinical guidance applet configs */
function loadClinicalGuidance() {
  return loadYamlDir('clinical')
}

/**
 * Validate referential integrity of the configuration
 */
export function validateConfig(config) {
  const errors = []
  const warnings = []

  // Build lookup sets
  const tierSlugs = new Set(config.tiers?.map(t => t.slug) || [])
  const categorySlugs = new Set(config.categories?.map(c => c.slug) || [])
  const serviceSlugs = new Set(config.services?.map(s => s.slug) || [])
  const familySlugs = new Set((Array.isArray(config.service_families) ? config.service_families : []).map(f => f.slug))
  const cloudPriceSlugs = new Set((Array.isArray(config.cloud_prices) ? config.cloud_prices : []).map(p => p.slug))
  const templateKeys = new Set(Object.keys(config.dmpTemplates || {}))

  // 1. Validate services reference valid categories
  for (const service of config.services || []) {
    if (!categorySlugs.has(service.category)) {
      errors.push(`Service "${service.slug}" references unknown category: "${service.category}"`)
    }

    // Validate pricing_explainer names an explainer in explainers.yaml
    if (service.pricing_explainer && !config.explainers?.[service.pricing_explainer]) {
      errors.push(`Service "${service.slug}" pricing_explainer references unknown explainer: "${service.pricing_explainer}"`)
    }

    // Validate family + option (service-families.yaml)
    if (service.family && !familySlugs.has(service.family)) {
      errors.push(`Service "${service.slug}" family references unknown family: "${service.family}" (service-families.yaml)`)
    }
    if (service.option != null) {
      const o = service.option
      if (typeof o !== 'object' || Array.isArray(o)) {
        errors.push(`Service "${service.slug}" option must be a map (label, type, specs, hourly_rate, own)`)
      } else {
        if (!service.family) errors.push(`Service "${service.slug}" has an option but no family: add family: <slug>`)
        if (o.hourly_rate != null && !(Number(o.hourly_rate) > 0)) {
          errors.push(`Service "${service.slug}" option.hourly_rate must be a number above 0`)
        }
        // Budgeting from an hourly rate only works where the quantity is dollars.
        if ((o.own || o.hourly_rate != null) && service.cost_model?.unit !== 'USD') {
          errors.push(`Service "${service.slug}" option.${o.own ? 'own' : 'hourly_rate'} needs a pass-through cost model (cost_model.unit: "USD"), because the rate is turned into a monthly dollar budget`)
        }
      }
    }

    // Validate cloud_equivalent (cloud-prices.yaml)
    if (service.cloud_equivalent != null) {
      const items = service.cloud_equivalent.items
      if (!Array.isArray(items) || !items.length) {
        errors.push(`Service "${service.slug}" cloud_equivalent needs an items list ({ price, quantity })`)
      } else {
        for (const it of items) {
          if (!cloudPriceSlugs.has(it?.price)) errors.push(`Service "${service.slug}" cloud_equivalent references unknown cloud price: "${it?.price}" (cloud-prices.yaml)`)
          if (it?.quantity != null && !(Number(it.quantity) > 0)) errors.push(`Service "${service.slug}" cloud_equivalent quantity must be a number above 0`)
        }
        if (items.length > 1 && !service.cloud_equivalent.per) {
          errors.push(`Service "${service.slug}" cloud_equivalent adds up several prices, so it needs its own "per" (e.g. "month")`)
        }
      }
      if (service.cost_model?.unit === 'USD') {
        errors.push(`Service "${service.slug}" is billed at the provider's price already, so cloud_equivalent has nothing to compare`)
      }
    }

    // Validate archive_option references valid service
    if (service.archive_option?.service_slug) {
      if (!serviceSlugs.has(service.archive_option.service_slug)) {
        errors.push(`Service "${service.slug}" archive_option references unknown service: "${service.archive_option.service_slug}"`)
      }
    }
  }

  // 1b. Validate service families
  if (config.service_families != null && !Array.isArray(config.service_families)) {
    errors.push('service-families.yaml: service_families must be a list')
  }
  for (const family of Array.isArray(config.service_families) ? config.service_families : []) {
    if (!family.slug || !family.name) {
      errors.push(`Service family ${JSON.stringify(family.slug || family.name || '?')} needs both a slug and a name`)
      continue
    }
    const members = (config.services || []).filter(s => s.family === family.slug)
    if (!members.length) errors.push(`Service family "${family.slug}" has no members: no service says family: ${family.slug}`)
    if (members.filter(s => s.option?.own).length > 1) {
      errors.push(`Service family "${family.slug}" has more than one member marked option.own`)
    }
    if (family.rate_basis != null && !['hourly', 'gb_month'].includes(family.rate_basis)) {
      errors.push(`Service family "${family.slug}" rate_basis must be "hourly" or "gb_month"`)
    }
    if (family.rate_basis === 'gb_month' && members.some(s => s.option?.hourly_rate != null)) {
      errors.push(`Service family "${family.slug}" is budgeted by the GB-month: its members can't carry option.hourly_rate`)
    }
    if (family.explainers != null && !Array.isArray(family.explainers)) {
      errors.push(`Service family "${family.slug}" explainers must be a list of explainer ids`)
    }
    for (const id of Array.isArray(family.explainers) ? family.explainers : []) {
      if (!config.explainers?.[id]) errors.push(`Service family "${family.slug}" explainers references unknown explainer: "${id}"`)
    }
    if (family.pricing_url && !/^https?:\/\//.test(family.pricing_url)) {
      errors.push(`Service family "${family.slug}" pricing_url must start with http:// or https://`)
    }
  }

  // 1b-2. The pricing engine reads billing_period, and prices one it doesn't
  //       know as monthly: a typo'd "onetime" is billed every month of the grant.
  for (const service of config.services || []) {
    const period = service.cost_model?.billing_period
    if (period != null && !BILLING_PERIODS.includes(period)) {
      warnings.push(`Service "${service.slug}" has unknown billing_period "${period}" — it will be priced as monthly (use ${BILLING_PERIODS.join(', ')})`)
    }
  }

  // 1c. Validate cloud reference prices
  if (config.cloud_prices != null && !Array.isArray(config.cloud_prices)) {
    errors.push('cloud-prices.yaml: cloud_prices must be a list')
  }
  for (const price of Array.isArray(config.cloud_prices) ? config.cloud_prices : []) {
    const at = `Cloud price "${price.slug || price.name || '?'}"`
    if (!price.slug || !price.name || !price.per) errors.push(`${at} needs a slug, a name and a per`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(price.as_of || '')) errors.push(`${at} as_of must be a quoted "YYYY-MM-DD" date`)
    if (!Array.isArray(price.providers) || !price.providers.length) {
      errors.push(`${at} needs at least one provider`)
      continue
    }
    for (const p of price.providers) {
      if (!(Number(p.low) > 0) || !(Number(p.high) >= Number(p.low))) errors.push(`${at}, ${p.name}: low must be above 0 and no higher than high`)
      if (!/^https:\/\//.test(p.url || '')) errors.push(`${at}, ${p.name}: url must be the provider's own price page (https://)`)
    }
  }

  // 1d. Validate where LLM models are bought (calculators.yaml buy_through)
  const llm = config.calculator_config?.['llm-api-costs']
  if (llm?.buy_through != null) {
    const apiIds = new Set((llm.models || []).map(m => m.api_id))
    const seen = new Set()
    for (const route of Array.isArray(llm.buy_through) ? llm.buy_through : [{}]) {
      const at = `calculators.yaml: buy_through "${route.id || '?'}"`
      if (!route.id || !route.label) errors.push(`${at} needs an id and a label`)
      if (seen.has(route.id)) errors.push(`${at} is listed twice`)
      seen.add(route.id)
      if (route.multiplier != null && !(Number(route.multiplier) > 0)) errors.push(`${at}: multiplier must be a number above 0`)
      const named = Object.keys(route.models || {})
      for (const id of named) {
        if (!apiIds.has(id)) errors.push(`${at} names a model that isn't in the list: "${id}"`)
      }
      if (route.models && !named.length) errors.push(`${at} sells no models; leave "models" out if it sells them all`)
    }
    if ((llm.buy_through || []).filter?.(r => r.default).length > 1) errors.push('calculators.yaml: only one buy_through route can be the default')
  }

  // 2. Validate mappings reference valid services and tiers
  for (const mapping of config.mappings || []) {
    if (!serviceSlugs.has(mapping.service)) {
      errors.push(`Mapping references unknown service: "${mapping.service}"`)
    }
    if (!tierSlugs.has(mapping.tier)) {
      errors.push(`Mapping references unknown tier: "${mapping.tier}"`)
    }

    // Validate DMP template exists (if specified)
    if (mapping.dmp_template && !templateKeys.has(mapping.dmp_template.replace(/\.md$/, ''))) {
      errors.push(`Mapping "${mapping.service}:${mapping.tier}" references missing DMP template: "${mapping.dmp_template}"`)
    }
  }

  // 3. Validate bundles reference valid services
  for (const bundle of config.bundles || []) {
    for (const item of bundle.services || []) {
      if (!serviceSlugs.has(item.service)) {
        errors.push(`Bundle "${bundle.slug}" references unknown service: "${item.service}"`)
      }
    }

    // Validate recommended_tiers
    for (const tier of bundle.recommended_tiers || []) {
      if (!tierSlugs.has(tier)) {
        errors.push(`Bundle "${bundle.slug}" references unknown tier in recommended_tiers: "${tier}"`)
      }
    }
  }

  // 4. Validate retention schedules reference valid tiers
  for (const schedule of config.retention?.schedules || []) {
    for (const tier of schedule.applies_to_tiers || []) {
      if (!tierSlugs.has(tier)) {
        errors.push(`Retention schedule "${schedule.slug}" references unknown tier: "${tier}"`)
      }
    }
  }

  // 5. Validate compliance-block invariants.
  //
  //    Sections 1-4 check shapes and references. These check *meaning* — they're
  //    what makes "policy as code" enforce policy instead of just structure. Every
  //    rule here is deliberately UNIVERSAL (a regulatory or logical truth, not a
  //    Northwinds-specific rule) and carries its reasoning, so a fork whose rules
  //    genuinely differ can see what a check is for and bend it on purpose rather
  //    than trip over it. Errors block the build; warnings are advisory.
  const BAA_STATUSES = new Set(['in_place', 'available', 'not_available', 'not_applicable'])

  for (const mapping of config.mappings || []) {
    const compliance = mapping.compliance
    if (!compliance) continue
    const where = `Mapping "${mapping.service}:${mapping.tier}"`
    const frameworks = compliance.frameworks || []

    // 5a. baa_status must be a known value. The matrix lights the BAA badge only on
    //     an exact "in_place" match, so a typo fails closed — it would silently hide
    //     a real agreement. Catch the misspelling at build time instead.
    if (compliance.baa_status && !BAA_STATUSES.has(compliance.baa_status)) {
      errors.push(`${where} has unknown baa_status "${compliance.baa_status}" (expected one of: ${[...BAA_STATUSES].join(', ')})`)
    }

    // 5b. HIPAA requires a secured BAA. Processing PHI through a third party is only
    //     lawful under a signed Business Associate Agreement (45 CFR 164.502(e)). The
    //     lone exception is a service with no business associate at all — e.g. on-prem
    //     institutional infrastructure — which is why "not_applicable" is allowed
    //     alongside "in_place". Claiming "hipaa" while a BAA is only "available"
    //     (offered, unsigned) or "not_available" is a contradiction: the badge would
    //     advertise PHI capability the paperwork doesn't support.
    //     To bend: an institution that secures PHI through some instrument other than
    //     a BAA should widen the allowed set below — don't delete the check.
    if (frameworks.includes('hipaa') && !['in_place', 'not_applicable'].includes(compliance.baa_status)) {
      errors.push(`${where} lists framework "hipaa" but baa_status is "${compliance.baa_status ?? 'unset'}" — PHI needs an in-place BAA (or "not_applicable" for on-prem services with no business associate)`)
    }

    // 5c. If a BAA is in place, name it. This is an auditability convention — a
    //     reviewer should be able to find the actual contract — not a legal
    //     requirement, so it's a warning, not a red build. A fork that records
    //     agreements elsewhere can ignore it.
    if (compliance.baa_status === 'in_place' && !compliance.baa_reference) {
      warnings.push(`${where} has baa_status "in_place" but no baa_reference — name the agreement so it can be audited`)
    }
  }

  // 6. Validate calculator slate targets. A calculator whose result lands on an
  //    unknown service adds a $0 line to the slate — it reads as "free".
  const calculators = config.calculators || {}
  for (const [category, ids] of Object.entries(calculators.enabled_calculators || {})) {
    for (const id of ids || []) {
      const calcConfig = calculators.calculator_config?.[id]
      const targets = [
        resolveCalculatorTarget(calcConfig, category, calculators.default_targets),
        ...(calcConfig?.target_services?.alternatives || [])
      ].filter(Boolean)
      for (const slug of targets) {
        if (!serviceSlugs.has(slug)) {
          errors.push(`Calculator "${id}" targets unknown service: "${slug}"`)
        }
      }
    }
  }

  // Header navigation + the AI guidance catalog (shape, icons, counts, live
  // kinds).  Route existence is checked by tests/navigation.test.js.
  errors.push(...validateWalkthroughs(config))
  const nav = validateNavigation(config)
  errors.push(...nav.errors)
  warnings.push(...nav.warnings)

  // The draft notice bar (meta.draft_notice)
  errors.push(...validateDraftNotice(config))

  return { errors, warnings }
}

/**
 * Main build function
 */
function buildConfig() {
  console.log('Building OpenResearchDataPlanner configuration...\n')
  let r
  try { r = getReader() } catch (e) { console.error(`  ${e.message}`); process.exit(1) }
  console.log(r.layer
    ? `  Base: config/   Layer: layers/${r.layer.name}/ (from ${r.layer.from})\n`
    : '  Base: config/   Layer: none (ORDP_LAYER=none)\n')

  const config = {}

  // Load each YAML config file
  for (const file of CONFIG_FILES) {
    // Convert hyphens to underscores for JS object key compatibility
    const key = path.basename(file, '.yaml').replace(/-/g, '_')
    console.log(`  Loading ${file}...`)

    try {
      const data = loadYamlFile(file)
      // Most files have a root key matching the filename (e.g., tiers.yaml has { tiers: [...] })
      // We flatten this to just the array/object
      // Exception: some YAML files have multiple root keys that need to be preserved
      // - software.yaml: software, categories, license_statuses
      // - acronyms.yaml: acronyms, annotation_config
      // Files with no root key named after the file (meta, retention, help, ...)
      // fall through to the whole document. A file that HAS a same-named key
      // plus siblings must be listed above, or the siblings are silently dropped.
      if (key === 'software' || key === 'acronyms') {
        config[key] = data // Keep full structure
      } else {
        config[key] = data[key] || data
      }
    } catch (e) {
      console.error(`  Error loading ${file}: ${e.message}`)
      process.exit(1)
    }
  }

  // Load DMP templates
  console.log('  Loading DMP templates...')
  config.dmpTemplates = loadDmpTemplates()
  console.log(`    Found ${Object.keys(config.dmpTemplates).length} templates`)

  // Load export templates
  console.log('  Loading export templates...')
  config.exportTemplates = loadExportTemplates()
  console.log(`    Found ${Object.keys(config.exportTemplates).length} templates`)

  // Load AI guidance configs (general track)
  console.log('  Loading AI guidance configs...')
  config.aiGuidance = loadAiGuidance()
  console.log(`    Found ${Object.keys(config.aiGuidance).length} AI guidance configs`)

  // Load clinical guidance configs
  console.log('  Loading clinical guidance configs...')
  config.clinicalGuidance = loadClinicalGuidance()
  console.log(`    Found ${Object.keys(config.clinicalGuidance).length} clinical applets`)

  // Validate configuration
  console.log('\nValidating configuration...')
  const { errors, warnings } = validateConfig(config)

  if (warnings.length > 0) {
    console.warn('\nValidation warnings (advisory — not blocking):')
    for (const warning of warnings) {
      console.warn(`  - ${warning}`)
    }
  }

  if (errors.length > 0) {
    console.error('\nValidation errors:')
    for (const error of errors) {
      console.error(`  - ${error}`)
    }
    process.exit(1)
  }

  console.log('  All validations passed!')

  // AI guides nobody has re-checked in review_window_months.  Warns, never
  // fails: a school's layer owns its own review dates.  See guideReviews.js.
  const staleMsg = staleGuidesMessage(staleGuides(config))
  if (staleMsg) console.warn(`\n  ${staleMsg}`)

  // The layer's review queue: base changes it hasn't decided on.  layer.yaml
  // review: audit (say so) | enforce (fail in CI) | off.  See LAYERS.md.
  if (r.layer) {
    const mode = reviewMode(r.layer)
    if (mode !== 'off') {
      const { q, ledger } = buildQueue(r.layer)
      const pending = q.decide.length + q.recheck.length
      const unseen = q.flowing.length + q.gone.length
      // audit nags about decisions; enforce wants the ledger fully current —
      // the layer has seen this exact base, flowing-in changes included.
      const blocking = mode === 'enforce' ? pending + unseen : pending
      if (blocking || unseen) {
        const parts = []
        if (!ledger.base_commit) parts.push(`never reviewed against the base (${pending} units)`)
        else {
          if (pending) parts.push(`${pending} base change${pending === 1 ? '' : 's'} to decide (${q.decide.length} new, ${q.recheck.length} under an override)`)
          if (unseen) parts.push(`${unseen} flowing in as shipped, not yet marked seen`)
        }
        const msg = `layers/${r.layer.name}: ${parts.join('; ')}.  Run: npm run review:upstream`
        if (mode === 'enforce' && blocking && inCI()) {
          console.error(`\n  ${msg}\n  This layer enforces its review (layer.yaml review: enforce), so the build stops here.`)
          process.exit(1)
        }
        console.warn(`\n  ${msg}${mode === 'enforce' && blocking ? '\n  (review: enforce — CI will fail until the review is recorded)' : ''}`)
      }
    }
  }

  if (VALIDATE_ONLY) {
    console.log('\n--validate-only flag set, skipping build.')
    return
  }

  // Ensure output directory exists
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true })
  }

  // Write JSON output
  console.log(`\nWriting ${OUTPUT_FILE}...`)
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(config, null, 2))

  console.log('\nBuild complete!')
  console.log(`  Output: ${OUTPUT_FILE}`)
  console.log(`  Size: ${(fs.statSync(OUTPUT_FILE).size / 1024).toFixed(1)} KB`)
}

// Run only when executed directly, so tests can import validateConfig()
// without triggering a full build.
if (path.resolve(process.argv[1]) === __filename) {
  buildConfig()
}
