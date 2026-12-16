// "This is where the conversation starts" — the one message every output of
// the planner carries.  Wording is config (meta.starting_point) so a school
// names its own support office; the fallbacks keep the message alive even if
// a layer blanks the block.  Pure, so the export code and the tests share it.

const FALLBACK = {
  heading: 'Next: talk it through with your research IT support',
  short: 'A starting point for the conversation with your research IT support, not a finished plan.',
  long: 'This is a first draft to bring to your research IT support, not a finished plan.  They will check that it fits your project, catch what a form can\'t, and work out the details with you before anything goes into a proposal or gets set up.',
  action: 'Schedule a conversation'
}

const clean = v => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s*\n\s*/g, ' ') : null)

/** The wording plus who to talk to, from a built config (or a bare meta). */
export function startingPoint(config) {
  const meta = config?.meta || config || {}
  const sp = meta.starting_point || {}
  const contact = meta.contact || {}
  const primary = contact.primary?.value
    ? {
        label: contact.primary.label || contact.primary.value,
        href: (contact.primary.type === 'email' ? 'mailto:' : '') + contact.primary.value
      }
    : null
  return {
    heading: clean(sp.heading) || FALLBACK.heading,
    short: clean(sp.short) || FALLBACK.short,
    long: clean(sp.long) || FALLBACK.long,
    action: contact.consultation_url
      ? { label: clean(sp.action) || FALLBACK.action, href: contact.consultation_url }
      : null,
    contact: primary
  }
}

/** The block that opens every exported Markdown file. */
export function startingPointMarkdown(config) {
  const sp = startingPoint(config)
  let line = `> **Draft for discussion.** ${sp.long}`
  // A site-relative contact link means nothing inside a downloaded file.
  if (sp.action) line += `  ${sp.action.label}: ${sp.action.href}`
  else if (sp.contact && !sp.contact.href.startsWith('/')) line += `  Contact: ${sp.contact.label}`
  return line
}
