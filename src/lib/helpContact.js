// What the Get Help buttons do, from help.yaml contact_options[].action.  Pure.

const MAX_BODY = 1500   // mail apps cut or refuse long mailto links

function mailto(address, subject, body) {
  if (typeof address !== 'string' || !/^[^\s@?&]+@[^\s@?&]+$/.test(address)) return null
  const text = body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}\n[...]` : body
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`
}

/** The planner's state in plain words, so an email arrives with its context. */
export function progressText(session, { stepLabel = null, tiersBySlug = {}, servicesBySlug = {} } = {}) {
  const lines = []
  if (stepLabel) lines.push(`Step: ${stepLabel}`)
  if (session?.tier) lines.push(`Data tier: ${tiersBySlug[session.tier]?.name || session.tier}`)
  const services = session?.selected_services || []
  if (services.length) {
    lines.push('Services:')
    for (const s of services) {
      const service = servicesBySlug[s.service_slug]
      const unit = service?.cost_model?.unit_label || ''
      lines.push(`- ${service?.name || s.service_slug}${s.estimate ? `: ${s.estimate} ${unit}`.trimEnd() : ''}`)
    }
  }
  return lines.join('\n')
}

/**
 * Where a contact button goes, or null when the config doesn't give it
 * somewhere real (the button is then left out).
 */
export function contactHref(option, progress = '') {
  const action = option?.action || {}
  if (action.type === 'email') {
    const context = action.include_state && progress ? `\n\n---\nWhere I am in the planner:\n${progress}\n` : ''
    return mailto(action.address, action.subject_template || 'Data planner help', `My question:\n\n${context}`)
  }
  if (action.type === 'external_link') {
    return typeof action.url === 'string' && /^(https?:\/\/|\/(?!\/))/.test(action.url) ? action.url : null
  }
  return null
}

/** A mailto for the first email contact with the given body, or null. */
export function supportEmailHref(help, subject, body) {
  const email = (help?.contact_options || []).find(o => o?.action?.type === 'email')
  return email ? mailto(email.action.address, subject, body) : null
}
