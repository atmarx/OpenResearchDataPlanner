import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
// Only the shared helper module — NOT useDMPGenerator. This is the fresh-tab
// /services → Export → Markdown path that threw `Missing helper: "number"`.
import Handlebars from '../src/lib/handlebars.js'

const root = path.resolve(__dirname, '..', 'config')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

describe('Handlebars helpers register without the DMP generator', () => {
  it('every helper the templates use is present', () => {
    for (const h of ['currency', 'number', 'eq', 'gt', 'lt', 'date', 'pluralize', 'formatDate']) {
      expect(Handlebars.helpers[h], h).toBeTypeOf('function')
    }
  })

  it('renders the real slate-export template with an item and BYOL software', () => {
    const out = Handlebars.compile(read('export-templates/slate-export.md.hbs'))({
      projectName: 'Test',
      exportedAt: '2026-11-14T12:00:00Z',
      institution: { name: 'Northwinds University' },
      items: [{ id: 'x', serviceName: 'HPC Storage', quantity: 1234, unit: 'TB',
        monthlyEstimate: 35, annualEstimate: 420, fromCalculator: 'wizard' }],
      software: [{ id: 'MATLAB', licenseModel: 'byol', costEstimate: 900, costPeriod: 'year' }],
      totals: { monthly: 35, annual: 420, totalMonthlyWithFanda: 35, totalAnnualWithFanda: 420 }
    })
    expect(out).toContain('1,234')
    expect(out).toContain('$420')
  })
})

describe('token templates print a real grant-period total', () => {
  const ctx = {
    institution: { name: 'Northwinds University' },
    tier: { name: 'Internal' },
    service: { estimate: 5, total_estimate: 5 * 36, monthly_cost: 10, total_cost: 360 }
  }
  for (const file of ['dmp-templates/stratusquo-ai/default.md', 'dmp-templates/stratusquo-ai/high.md', 'dmp-templates/librechat/default.md']) {
    it(file, () => {
      const out = Handlebars.compile(read(file))(ctx)
      expect(out).toMatch(/Grant period total: 180 million tokens/)
    })
  }
})
