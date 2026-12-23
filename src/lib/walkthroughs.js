/**
 * The walkthroughs page: short videos of the planner in use.  Pure.
 *
 * Config: help-videos.yaml → walkthroughs { title, intro, media_url, videos }.
 * Each video is three files under media_url, named by its slug:
 *   <slug>.mp4   the picture and the narration, with no captions burned in
 *   <slug>.vtt   the captions, which are also the transcript
 *   <slug>.jpg   the still shown before it plays
 * `npm run publish:walkthroughs` makes all three from an IVaC render.
 *
 * A video shows once it says `ready: true`.  With none ready, the page's menu
 * entry and its links disappear (see resolveNavigation).
 */

export const WALKTHROUGHS_ROUTE = '/walkthroughs'

function mediaUrl(base, file) {
  return `${String(base || '/media/walkthroughs').replace(/\/+$/, '')}/${file}`
}

/** "5:26" → "5 min"; under a minute and a half reads as "1 min". */
export function minutesText(duration) {
  const m = /^(\d+):([0-5]\d)$/.exec(String(duration || ''))
  if (!m) return null
  return `${Math.max(1, Math.round(Number(m[1]) + Number(m[2]) / 60))} min`
}

/** The videos a visitor can watch, in the order the config lists them. */
export function readyVideos(config) {
  const w = config?.help_videos?.walkthroughs
  return (w?.videos || []).filter(v => v.ready === true).map(v => ({
    slug: v.slug,
    title: v.title,
    description: v.description || '',
    audience: v.for || null,
    duration: v.duration || null,
    minutes: minutesText(v.duration),
    tryIt: v.try_it?.to ? { to: v.try_it.to, label: v.try_it.label || 'Try it yourself' } : null,
    filmedOn: v.filmed_on || null,
    src: mediaUrl(w.media_url, `${v.slug}.mp4`),
    captions: mediaUrl(w.media_url, `${v.slug}.vtt`),
    poster: mediaUrl(w.media_url, `${v.slug}.jpg`)
  }))
}

function seconds(stamp) {
  const parts = stamp.replace(',', '.').split(':').map(Number)
  return parts.reduce((total, p) => total * 60 + p, 0)
}

/** WebVTT text → [{ start, end, text }].  Anything that isn't a cue is skipped. */
export function parseVtt(text) {
  const cues = []
  for (const block of String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n')
    const at = lines.findIndex(l => l.includes('-->'))
    if (at < 0) continue
    const m = /((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})/.exec(lines[at])
    const words = lines.slice(at + 1).join(' ').replace(/<[^>]+>/g, '').trim()
    if (m && words) cues.push({ start: seconds(m[1]), end: seconds(m[2]), text: words })
  }
  return cues
}

/** 91.4 → "1:31" */
export function clockText(s) {
  const n = Math.max(0, Math.floor(Number(s) || 0))
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}

/** Shape checks for build-config. */
export function validateWalkthroughs(config) {
  const errors = []
  const w = config?.help_videos?.walkthroughs
  if (w == null) return errors
  if (w.media_url != null && !/^(\/(?!\/)|https:\/\/)/.test(w.media_url)) {
    errors.push('help-videos.yaml walkthroughs.media_url must be a path on this site ("/media/walkthroughs/") or an https:// address')
  }
  if (w.videos != null && !Array.isArray(w.videos)) {
    errors.push('help-videos.yaml walkthroughs.videos must be a list')
    return errors
  }
  const seen = new Set()
  for (const [i, v] of (w.videos || []).entries()) {
    const at = `Walkthrough ${v?.slug ? `"${v.slug}"` : `#${i + 1}`}`
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v?.slug || '')) errors.push(`${at}: slug must be lower-case words joined by hyphens (it names the video's files)`)
    else if (seen.has(v.slug)) errors.push(`${at}: listed twice`)
    seen.add(v?.slug)
    if (!v?.title) errors.push(`${at}: missing "title"`)
    if (v?.ready != null && typeof v.ready !== 'boolean') errors.push(`${at}: ready must be true or false`)
    if (v?.ready && !minutesText(v.duration)) errors.push(`${at}: a ready video needs its duration, quoted, as "M:SS"`)
    if (v?.try_it != null && !String(v.try_it.to || '').startsWith('/')) errors.push(`${at}: try_it.to must be an app route starting with "/"`)
  }
  return errors
}
