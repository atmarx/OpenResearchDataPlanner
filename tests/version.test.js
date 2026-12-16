import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// One version, three places: package.json, package-lock.json, and the config
// (meta.yaml `version`, which exports and the footer show).  On a tag build,
// CI also checks the tag names that version, so a release can't ship
// labelled as the one before it.
const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)))
const pkg = read('../package.json')
const lock = read('../package-lock.json')
const config = read('../public/config.json')

describe('version', () => {
  it('package.json, package-lock.json and meta.yaml agree', () => {
    expect(lock.version).toBe(pkg.version)
    expect(lock.packages[''].version).toBe(pkg.version)
    expect(config.meta.version).toBe(pkg.version)
  })

  it.runIf(process.env.CI_COMMIT_TAG)('the release tag matches the version', () => {
    expect(process.env.CI_COMMIT_TAG).toBe(`v${pkg.version}`)
  })
})
