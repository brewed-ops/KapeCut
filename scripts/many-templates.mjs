// A folder of made-up Templates (ADR 0011) for testing and shooting the style screen with a big collection. They are
// copies of the stand-in under other names, kinds and formats, with a flat moving test picture. Never commit them.
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const KINDS = ['ad', 'how-to', 'story', 'quote', 'launch', 'list', 'recap']
const SIZES = { '9:16': [360, 640], '16:9': [640, 360], '1:1': [480, 480] }
const COLORS = ['#7d4f50', '#4f6d7a', '#8a7a4c', '#51705a', '#6a5a7d', '#a0673f']

/** Makes n of them in a new temp folder and returns its path. Remove it when done. */
export function manyTemplates(n) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-templates-'))
  const media = mkdtempSync(join(tmpdir(), 'kapecut-media-'))
  const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 30_000 })
  const formats = Object.keys(SIZES)
  // A few pictures, shared out: a bar that crosses a flat ground in two seconds.
  const pictures = COLORS.flatMap((color, c) =>
    formats.map((format) => {
      const [w, h] = SIZES[format]
      const base = join(media, `${c}-${format.replace(':', 'x')}`)
      ffmpeg('-f', 'lavfi', '-i', `color=c=${color}:s=${w}x${h}:r=30:d=2`, '-f', 'lavfi', '-i', `color=c=0xf6f2ea:s=${w / 4}x${h / 2}:r=30:d=2`, '-filter_complex', `overlay=x='(W-w)*t/2':y=${h / 4}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${base}.mp4`)
      ffmpeg('-ss', '0.8', '-i', `${base}.mp4`, '-frames:v', '1', `${base}.jpg`)
      return { format, color, base }
    }),
  )
  const card = JSON.parse(readFileSync(resolve('src/e2e/fixtures/templates/stand-in/template.json'), 'utf8'))
  for (let i = 0; i < n; i++) {
    const no = String(i + 1).padStart(2, '0')
    // Mostly tall films, as the collection will be.
    const format = i % 5 === 3 ? '16:9' : i % 7 === 5 ? '1:1' : '9:16'
    const picture = pictures.filter((p) => p.format === format)[i % COLORS.length]
    const dir = join(root, `test-${no}`)
    mkdirSync(dir)
    cpSync(resolve('src/e2e/fixtures/templates/stand-in'), dir, { recursive: true })
    copyFileSync(`${picture.base}.mp4`, join(dir, 'clip.mp4'))
    copyFileSync(`${picture.base}.jpg`, join(dir, 'still.jpg'))
    const kinds = [KINDS[i % KINDS.length], ...(i % 4 === 0 ? ['ad'] : [])]
    writeFileSync(join(dir, 'template.json'), JSON.stringify({ ...card, standIn: false, name: `Test ${no}`, line: `Made for a test, number ${no}. A bar crosses a flat ground.`, kinds, goodFor: 'Testing the wall', bring: 'Nothing', colors: [picture.color, '#f6f2ea', '#1d1c1a'], formats: [format] }))
  }
  rmSync(media, { recursive: true, force: true })
  return root
}
