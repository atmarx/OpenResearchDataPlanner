/**
 * Attach icon components to a plain-data result map.  The flow files in this
 * folder stay free of Vue/lucide imports so tests can load them directly; each
 * applet supplies its icons by key.
 */
export function withIcons(map, icons) {
  return Object.fromEntries(
    Object.entries(map).map(([key, value]) => [key, { ...value, icon: icons[key] }])
  )
}
