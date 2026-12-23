import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { readyVideos, parseVtt, minutesText, clockText, validateWalkthroughs } from '../src/lib/walkthroughs.js'
import { resolveNavigation, countFor } from '../src/lib/navigation.js'

const root = path.resolve(import.meta.dirname, '..')
const load = f => yaml.load(fs.readFileSync(path.join(root, f), 'utf8'))
const config = (videos, over = {}) => ({ help_videos: { walkthroughs: { media_url: '/media/walkthroughs/', videos, ...over } } })
const video = (over = {}) => ({ slug: 'first-plan', title: 'First', duration: '5:26', ready: true, ...over })

describe('which videos show', () => {
  it('only the ones marked ready, in config order', () => {
    const c = config([video({ slug: 'a' }), video({ slug: 'b', ready: false }), video({ slug: 'c', ready: undefined }), video({ slug: 'd' })])
    expect(readyVideos(c).map(v => v.slug)).toEqual(['a', 'd'])
    expect(countFor('walkthroughs', c)).toBe(2)
  })

  it('names all three files by slug, wherever the media lives', () => {
    const [v] = readyVideos(config([video()]))
    expect([v.src, v.captions, v.poster]).toEqual(['mp4', 'vtt', 'jpg'].map(x => `/media/walkthroughs/first-plan.${x}`))
    expect(readyVideos(config([video()], { media_url: 'https://v.example.edu/ordp' }))[0].src).toBe('https://v.example.edu/ordp/first-plan.mp4')
  })

  it('no config, no videos, no error', () => {
    expect(readyVideos({})).toEqual([])
    expect(readyVideos(null)).toEqual([])
  })
})

describe('the menu entry', () => {
  const nav = { groups: [{ id: 'plan', label: 'Plan', items: [{ to: '/services', label: 'S' }, { to: '/walkthroughs', label: 'W', count: 'walkthroughs' }] }] }
  const items = c => resolveNavigation({ ...c, navigation: nav })[0].items.map(i => i.to)

  it('is hidden until a video is ready', () => {
    expect(items(config([video({ ready: false })]))).toEqual(['/services'])
    expect(items({})).toEqual(['/services'])
    expect(items(config([video()]))).toEqual(['/services', '/walkthroughs'])
  })
  it('is in the shipped menus', () => {
    expect(load('config/navigation.yaml').navigation.groups.flatMap(g => g.items || []).map(i => i.to)).toContain('/walkthroughs')
  })
})

describe('captions as a transcript', () => {
  it('reads cues, with or without hours, ids and tags', () => {
    const vtt = 'WEBVTT\r\n\r\nNOTE made by a machine\r\n\r\n00:00:03.133 --> 00:00:10.417\r\nOne line.\r\nAnd two.\r\n\r\n7\n01:05.000 --> 01:06.500 align:start\n<v Ann>Hi.</v>\n\n01:00:00.000 --> 01:00:01.000\nLate.\n'
    expect(parseVtt(vtt)).toEqual([
      { start: 3.133, end: 10.417, text: 'One line. And two.' },
      { start: 65, end: 66.5, text: 'Hi.' },
      { start: 3600, end: 3601, text: 'Late.' }
    ])
  })
  it('an HTML page where the captions should be gives no transcript', () => {
    expect(parseVtt('<!doctype html><html><!-- x --></html>')).toEqual([])
    expect(parseVtt(undefined)).toEqual([])
  })
  it('writes times people can read', () => {
    expect(clockText(91.4)).toBe('1:31')
    expect(minutesText('5:26')).toBe('5 min')
    expect(minutesText('0:40')).toBe('1 min')
    expect(minutesText(326)).toBeNull()
  })
})

describe('build validation', () => {
  const errs = (v, over) => validateWalkthroughs(config(v, over)).join('\n')
  it('accepts the shipped configs', () => {
    expect(validateWalkthroughs({ help_videos: load('config/help-videos.yaml') })).toEqual([])
    expect(validateWalkthroughs({ help_videos: load('layers/northwinds/help-videos.yaml') })).toEqual([])
  })
  it('catches what would break the page', () => {
    expect(errs([video({ slug: 'First Plan' })])).toMatch(/slug must be/)
    expect(errs([video(), video()])).toMatch(/listed twice/)
    expect(errs([video({ title: '' })])).toMatch(/missing "title"/)
    expect(errs([video({ duration: null })])).toMatch(/needs its duration/)
    expect(errs([video({ ready: 'yes' })])).toMatch(/true or false/)
    expect(errs([video({ try_it: { to: 'services' } })])).toMatch(/app route/)
    expect(errs([], { media_url: 'http://plain.example' })).toMatch(/media_url/)
    expect(errs([], { media_url: '//other.example/x' })).toMatch(/media_url/)
  })
  it('an unready video can be listed before anyone has filmed it', () => {
    expect(errs([{ slug: 'later', title: 'Later', ready: false }])).toBe('')
  })
  it('every "try it" button goes to a real page', () => {
    const routes = fs.readFileSync(path.join(root, 'src/router/planner.routes.js'), 'utf8')
    for (const v of load('layers/northwinds/help-videos.yaml').walkthroughs.videos) {
      const to = v.try_it.to
      expect(to === '/' || to === '/ai' || routes.includes(`path: '${to.slice(1)}'`), `${v.slug} → ${to}`).toBe(true)
    }
  })
})
