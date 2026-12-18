// The bars that sit above the header: the draft notice, then suggest-edits
// mode.  The header and a few panels stick below `--site-bar-height` (an
// institution's own stylesheet can declare a starting value for its own bar).
// Each bar here reports its height; the sum goes on top of that starting
// value, and each bar sticks below the ones above it.  When the last bar
// goes, the variable is put back the way it was found.
import { computed, reactive, ref } from 'vue'

const ORDER = ['draft', 'edits']
const heights = reactive({})
const base = ref(0)
let previousInline = null
let active = false

const root = () => document.documentElement
const above = (id) => ORDER.slice(0, ORDER.indexOf(id)).reduce((n, k) => n + (heights[k] || 0), 0)

function apply() {
  const total = ORDER.reduce((n, k) => n + (heights[k] || 0), 0)
  const any = ORDER.some(k => k in heights)
  if (any && !active) {
    previousInline = root().style.getPropertyValue('--site-bar-height')
    root().style.removeProperty('--site-bar-height')
    base.value = parseFloat(getComputedStyle(root()).getPropertyValue('--site-bar-height')) || 0
    active = true
  }
  if (any) root().style.setProperty('--site-bar-height', `${base.value + total}px`)
  else if (active) {
    if (previousInline) root().style.setProperty('--site-bar-height', previousInline)
    else root().style.removeProperty('--site-bar-height')
    active = false
  }
}

/**
 * For one bar ('draft' or 'edits'): `top` is where it sticks (px), `attach(el)`
 * starts reporting the element's height, `detach()` takes the bar out.
 */
export function useSiteBar(id) {
  let observer = null
  const sync = (el) => { heights[id] = el.offsetHeight; apply() }
  function detach() {
    observer?.disconnect()
    observer = null
    delete heights[id]
    apply()
  }
  function attach(el) {
    detach()
    if (!el) return
    sync(el)
    observer = new ResizeObserver(() => sync(el))
    observer.observe(el)
  }
  return { top: computed(() => base.value + above(id)), attach, detach }
}
