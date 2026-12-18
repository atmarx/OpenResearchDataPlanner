// Where a finished AI guide sends you (AppletFrame's button under the result).
// Most guides hand on to another one.  Some are the end of their path: the
// last guide, or an outcome with nowhere further to go.  There the button
// takes you back to the page you started from, so it never sits there doing
// nothing.

const HOME = { to: '/ai', label: 'Return to AI Guidance' }
const CLINICAL_HOME = { to: '/ai/clinical', label: 'Return to Clinical AI' }

/**
 * @param {object} o
 * @param {Function|null} o.getNextApplet  the guide's own rule; called with its stored output
 * @param {string|null}   o.nextApplet     a fixed next guide (used when there is no rule)
 * @param {*}             o.output         the guide's entry in the AI guidance store
 * @param {string}        o.path           the current route path
 * @returns {{ to: string, label: string, end: boolean }}
 */
export function nextStep({ getNextApplet = null, nextApplet = null, output = null, path = '' } = {}) {
  const next = getNextApplet ? getNextApplet(output) : nextApplet
  if (next) return { to: `/ai/${next}`, label: 'Continue', end: false }
  const home = String(path).startsWith('/ai/clinical/') ? CLINICAL_HOME : HOME
  return { ...home, end: true }
}
