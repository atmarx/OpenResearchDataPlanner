/**
 * Final status for the IRB/Human Subjects applet (/ai → IRB Workflow).
 *
 * `status` comes from the options' setsOutput, last write wins (DecisionFlow
 * merges outputs in answer order — e.g. explicit-yes's 'covered' is downgraded
 * by 'broad'). consult_irb is the conservative fallback if a path forgets one.
 *
 * A protocol that never mentions AI can't be "covered", whatever the later
 * answers say: the BAA question only checks the vendor, not the IRB's approval.
 * Consent that mentions AI → ask the IRB; consent that's silent or vague → the
 * protocol likely needs an amendment (matching Data Check's
 * irb-amendment-needed for the same situation).
 */
export function resolveIrbStatus(output) {
  const status = output.status || 'consult_irb'
  if (output.protocolMentions === 'none' && status === 'covered') {
    return output.consentCovers === true ? 'consult_irb' : 'amendment_needed'
  }
  return status
}
