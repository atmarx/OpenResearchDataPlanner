// Turn IVaC renders into the files the walkthroughs page plays.
//
//   npm run publish:walkthroughs -- RENDERS_DIR OUT_DIR [slug ...] [--poster-at 20]
//
// RENDERS_DIR holds one folder per video, as IVaC writes them:
//   odp-03-estimate-your-needs/
//     odp-03-estimate-your-needs.webm          the picture, no captions, silent
//     odp-03-estimate-your-needs_voiced.mp4    captions burned in, with narration
//     odp-03-estimate-your-needs.vtt           the captions
//
// For each, OUT_DIR gets <slug>.mp4 (the clean picture with the narration),
// <slug>.vtt and <slug>.jpg.  The slug is the folder name without its
// "odp-03-" prefix, and has to match help-videos.yaml.  Then it prints each
// duration to copy into the config.  Needs ffmpeg.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const args = process.argv.slice(2)
const at = args.indexOf('--poster-at')
const posterAt = at < 0 ? 20 : Number(args.splice(at, 2)[1])
const [from, to, ...only] = args
if (!from || !to || !(posterAt >= 0)) {
  console.error('Usage: npm run publish:walkthroughs -- RENDERS_DIR OUT_DIR [slug ...] [--poster-at SECONDS]')
  process.exit(2)
}

async function lengthOf(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return Number(stdout)
}

const renders = fs.readdirSync(from, { withFileTypes: true })
  .filter(d => d.isDirectory() && /^[a-z]+-\d+-/.test(d.name))
  .map(d => ({ id: d.name, slug: d.name.replace(/^[a-z]+-\d+-/, '') }))
  .filter(r => !only.length || only.includes(r.slug))
for (const slug of only.filter(s => !renders.some(r => r.slug === s))) {
  console.error(`${slug}: no render for it in ${from}`)
  process.exitCode = 1
}
fs.mkdirSync(to, { recursive: true })

for (const { id, slug } of renders) {
  const src = (suffix) => path.join(from, id, id + suffix)
  const out = (ext) => path.join(to, slug + ext)
  const missing = ['.webm', '_voiced.mp4', '.vtt'].filter(s => !fs.existsSync(src(s)))
  if (missing.length) {
    console.error(`${slug}: skipped, no ${missing.map(s => id + s).join(', ')}`)
    process.exitCode = 1
    continue
  }
  const [silent, voiced] = await Promise.all([lengthOf(src('.webm')), lengthOf(src('_voiced.mp4'))])
  if (Math.abs(silent - voiced) > 0.5) {
    console.error(`${slug}: skipped, the picture is ${silent}s and the narration ${voiced}s, so they'd drift apart.  Render it again.`)
    process.exitCode = 1
    continue
  }
  // Written beside the target and renamed, so a visitor never gets half a file.
  const tmp = out('.partial.mp4')
  await run('ffmpeg', ['-v', 'error', '-y', '-i', src('.webm'), '-i', src('_voiced.mp4'),
    '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-preset', 'fast', '-crf', '26', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', tmp])
  await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.min(posterAt, silent / 2)), '-i', tmp, '-frames:v', '1', '-q:v', '4', out('.jpg')])
  fs.copyFileSync(src('.vtt'), out('.vtt'))
  fs.renameSync(tmp, out('.mp4'))
  const s = Math.round(silent)
  console.log(`${slug}: duration: "${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}"   ${(fs.statSync(out('.mp4')).size / 1e6).toFixed(1)} MB`)
}
