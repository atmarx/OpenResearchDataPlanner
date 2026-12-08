// Service slugs that were renamed when Northwinds moved to open-source,
// self-hosted services with StratusQuo (fictional; see the StratusQuo block in
// config/services.yaml) as its cloud: AWS/Azure to StratusQuo, Globus to
// Fauxbus, OneDrive to ownCloud, LabArchives to eLabFTW.  A session saved in
// this browser, or a plan file exported before the rename, still carries the
// old slugs; without this map those services would silently drop out of the
// wizard on load.
//
// Forks: add a line here whenever you rename a service slug.

export const LEGACY_SERVICE_SLUGS = {
  'aws-compute-small': 'stratusquo-compute-small',
  'aws-compute-medium': 'stratusquo-compute-medium',
  'aws-compute-large': 'stratusquo-compute-large',
  'azure-compute-small': 'stratusquo-compute-small',
  'azure-compute-medium': 'stratusquo-compute-medium',
  'azure-compute-large': 'stratusquo-compute-large',
  'aws-storage-hot': 'stratusquo-storage-hot',
  'aws-storage-cold': 'stratusquo-storage-cool',
  'aws-storage-archive': 'stratusquo-storage-archive',
  'azure-storage-hot': 'stratusquo-storage-hot',
  'azure-storage-cold': 'stratusquo-storage-cool',
  'azure-storage-archive': 'stratusquo-storage-archive',
  'azure-openai': 'stratusquo-ai',
  'onedrive': 'owncloud',
  'labarchives': 'elabftw',
  'globus-transfer': 'fauxbus-transfer',
  'globus-storage': 'northstar'
}

export const LEGACY_SUBSIDY_SLUGS = {
  'aws-credits': 'stratusquo-credits',
  'azure-credits': 'stratusquo-credits'
}

/**
 * Rewrite old service and subsidy slugs in a saved session.  Returns a new
 * session object; the input is not modified.  When two old services collapse
 * into one new one (aws-compute-small and azure-compute-small), the first
 * selection wins; its estimate is kept as the researcher entered it.
 */
export function migrateLegacySlugs(session) {
  const selected = session?.selected_services
  if (!Array.isArray(selected)) return session
  const seen = new Set()
  const migrated = []
  for (const item of selected) {
    const slug = LEGACY_SERVICE_SLUGS[item.service_slug] ?? item.service_slug
    if (seen.has(slug)) continue
    seen.add(slug)
    const next = { ...item, service_slug: slug }
    if (next.use_subsidy && LEGACY_SUBSIDY_SLUGS[next.use_subsidy]) {
      next.use_subsidy = LEGACY_SUBSIDY_SLUGS[next.use_subsidy]
    }
    migrated.push(next)
  }
  return { ...session, selected_services: migrated }
}
