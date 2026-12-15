// Tests read config the way the build does: the base config/ with the
// Northwinds layer laid over it (scripts/lib/layers.js).  The demo's numbers
// — prices, slugs, contacts — live in that layer, so a test that pins them
// pins Northwinds, on purpose.
import path from 'node:path'
import { createConfigReader } from '../../scripts/lib/layers.js'

const ROOT = path.resolve(__dirname, '..', '..')

export const reader = createConfigReader({
  baseDir: path.join(ROOT, 'config'),
  layer: { name: 'northwinds', dir: path.join(ROOT, 'layers', 'northwinds'), from: 'tests' }
})

/** One config file (base + Northwinds layer), parsed. */
export function loadConfigYaml(rel) {
  return reader.yaml(rel)
}
