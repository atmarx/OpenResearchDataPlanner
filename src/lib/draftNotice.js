// The draft notice: a bar across the top of every page for as long as a site
// is still being reviewed, so nobody (and no screenshot) takes it for the
// finished thing.  Off unless a school turns it on (meta.draft_notice).  Pure,
// so the config build and the tests share it.

export const DRAFT_TEXT = 'DRAFT COPY - OPEN FOR REVIEW'

const clean = v => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s*\n\s*/g, ' ') : null)

/**
 * What the bar shows, from a built config: null while it's off, otherwise
 * { text, detail, suggest }.  `suggest` offers reviewers a button that turns
 * on suggest-edits mode; it's on unless the school sets suggest_edits: false.
 */
export function draftNotice(config) {
  const d = config?.meta?.draft_notice
  if (!d || d.enabled !== true) return null
  return {
    text: clean(d.text) || DRAFT_TEXT,
    detail: clean(d.detail),
    suggest: d.suggest_edits !== false
  }
}

/** Mistakes in meta.draft_notice, as messages for the config build. */
export function validateDraftNotice(config) {
  const d = config?.meta?.draft_notice
  const errors = []
  if (d === undefined || d === null) return errors
  if (typeof d !== 'object' || Array.isArray(d)) return ['meta.yaml: draft_notice must be a map (enabled, text, detail, suggest_edits)']
  const known = ['enabled', 'text', 'detail', 'suggest_edits']
  for (const k of Object.keys(d)) {
    if (!known.includes(k)) errors.push(`meta.yaml: draft_notice.${k} is not a setting (use ${known.join(', ')})`)
  }
  for (const k of ['enabled', 'suggest_edits']) {
    if (d[k] !== undefined && typeof d[k] !== 'boolean') errors.push(`meta.yaml: draft_notice.${k} must be true or false`)
  }
  for (const k of ['text', 'detail']) {
    if (d[k] !== undefined && d[k] !== null && typeof d[k] !== 'string') errors.push(`meta.yaml: draft_notice.${k} must be text`)
  }
  return errors
}
