import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { answerSave, launch } from './launch'

// The check of the film sees all of it, as it will be exported (ADR 0021): colour, effects, joins, captions and what the user laid over it.
const [W, H] = [1080, 1920]
const scene = (color: string, words: string, y: number, x = 200) => `<!doctype html><canvas id="c" width="${W}" height="${H}"></canvas><script src="kc-parts.js"></script><script>
  const g = document.getElementById('c').getContext('2d')
  window.TOTAL = 2
  window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0, color: '${color}' }], (t, { ground }) => {
    g.fillStyle = ground.color; g.fillRect(0, 0, ${W}, ${H}); g.fillStyle = '#ffffff'; g.font = '80px sans-serif'; g.fillText('${words}', ${x}, ${y}); g.fillRect(100 + t * 300, 1500, 200, 200)
  })
</script>`
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
const VOICE = 'footage/talk.voice.flac'
const SAID = ['Good', 'morning', 'to', 'all'].map((w, i) => [w, 0.1 + i * 0.4, 0.4 + i * 0.4])

let [root, dir, bin] = ['', '', '']
test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kapecut-whole-look-'))
  ;[dir, bin] = ['Film', 'bin'].map((n) => join(root, n))
  for (const d of [join(dir, '.kapecut'), join(dir, 'footage'), bin]) mkdirSync(d, { recursive: true })
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, '.kapecut', 'brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: 'coffee' }))
})
test.afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))
const film = (more: object) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Pour', size: { w: W, h: H }, fps: 30, ...more }))
const title = (y: number) => ({ id: 'words-1', kind: 'words', text: 'Big title', from: 0, to: 4, x: 76, y, w: 928, h: 200, size: 120 })
const open = (out = '') => launch({ project: dir, env: { PATH: bin + delimiter + process.env.PATH }, ...(out && { onLaunch: answerSave(out) }) })
/** Has the AI change nothing, and gives what the check then told it. */
async function told(page: Awaited<ReturnType<typeof launch>>['page']): Promise<{ scene: string; faults: string[]; picture: string }[]> {
  const box = page.getByRole('textbox', { name: 'Ask for a change' })
  await box.fill('leave it')
  await box.press('Enter')
  await expect.poll(() => existsSync(join(dir, 'looks.jsonl')), { timeout: 30_000 }).toBe(true)
  await expect(page.locator('#run-text')).toHaveText(/^Done/, { timeout: 30_000 })
  return JSON.parse(readFileSync(join(dir, 'looks.jsonl'), 'utf8').split('\n')[0]).look.scenes
}

test('the AI is told that its words lie under the user’s title, logo and captions, and to move its own', async () => {
  writeFileSync(join(dir, 'a.html'), scene('#203040', 'Slow coffee', 600))
  writeFileSync(join(dir, 'b.html'), scene('#604020', 'Beans', 795, 330))
  writeFileSync(join(dir, 'c.html'), scene('#206040', 'One cup', 300))
  ffmpeg('-f', 'lavfi', '-i', 'color=lime:s=300x200:d=1', '-frames:v', '1', join(dir, 'logo.png'))
  ffmpeg('-f', 'lavfi', '-i', 'sine=d=2:f=300', join(dir, VOICE))
  writeFileSync(join(dir, 'footage/talk.mp4'), 'x')
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: VOICE, name: 'talk.mp4', seconds: 2, width: 90, height: 160 }] }))
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { bytes: statSync(join(dir, VOICE)).size, words: SAID } } }))
  film({
    scenes: ['a.html', 'b.html', 'c.html'], captions: { look: 'box', at: 'middle' }, audio: [{ file: VOICE, scene: 'b.html', volume: 1, start: 0 }],
    over: [{ ...title(480), to: 2 }, { id: 'picture-1', kind: 'picture', file: 'logo.png', from: 4, to: 6, x: 150, y: 180, w: 400, h: 200 }],
  })
  const { app, page } = await open()
  try {
    const seen = await told(page)
    expect(seen.map((s) => [s.scene, s.faults])).toEqual([
      ['a.html', [expect.stringMatching(/^over: “Slow coffee” and the user's own words over the film, “Big title”, .*Move “Slow coffee”/)]],
      ['b.html', [expect.stringMatching(/^over: “Beans” and the caption “Good morning.*Move “Beans”/)]],
      ['c.html', [expect.stringMatching(/^over: “One cup” and the user's picture over the film, “logo\.png”, .*Move “One cup”/)]],
    ])
  } finally {
    await app.close()
  }
})

const SMALL = { w: 27, h: 48 }
test('a Frame is the same picture on the Stage, in the Export and in the check, with colour, effects, a join and a title', async () => {
  test.setTimeout(120_000)
  const out = join(root, 'out.mp4')
  writeFileSync(join(dir, 'a.html'), scene('#c04020', 'Slow coffee', 600))
  writeFileSync(join(dir, 'b.html'), scene('#2040c0', 'Fresh beans', 600))
  film({
    scenes: [{ file: 'a.html', color: { look: 'mono', strength: 1 } }, { file: 'b.html', join: { kind: 'whip', length: 0.6 }, effects: [{ kind: 'frame', amount: 0.5 }] }],
    effects: [{ kind: 'vignette', start: 0, end: 3, amount: 0.8 }], over: [title(500)], audio: [],
  })
  const { app, page } = await open(out)
  try {
    const seen = await told(page)
    expect(seen.map((s) => s.scene)).toEqual(['a.html', 'b.html'])
    const each = [0, 12, 24, 35, 47, 59] // the Frames of a Scene of 60 the check makes its picture of, in both
    const frames = [...each, ...each.map((f) => 60 + f)]
    const stage = await page.evaluate(async ([frames, { w, h }]) => {
      const scrub = document.getElementById('scrub') as HTMLInputElement
      const joined = document.getElementById('stage-join') as HTMLCanvasElement
      const [W, H] = [w * 10, h * 10]
      const g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!
      g.imageSmoothingQuality = 'high'
      const list: number[][] = []
      for (const f of frames) {
        Object.assign(scrub, { step: 'any', value: String(f / 30) })
        scrub.dispatchEvent(new Event('input'))
        await new Promise((r) => setTimeout(r, 250))
        const [scene, over] = ['current', 'over'].map((name) => document.querySelector<HTMLIFrameElement>(`.stage iframe.${name}`)!.contentDocument!.querySelector('canvas')!)
        for (const c of [joined.hidden ? scene : joined, over]) g.drawImage(c, 0, 0, W, H)
        const [from, sum] = [g.getImageData(0, 0, W, H).data, new Array<number>(w * h * 3).fill(0)]
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) sum[(Math.floor(y / 10) * w + Math.floor(x / 10)) * 3 + c] += from[(y * W + x) * 4 + c] / 100
        list.push(sum)
      }
      return list
    }, [frames, SMALL] as const)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const small = `scale=${SMALL.w}:${SMALL.h}:flags=area,format=rgb24`
    const film = ffmpeg('-i', out, '-vf', small, '-f', 'rawvideo', '-')
    const one = SMALL.w * SMALL.h * 3
    expect(film.length).toBe(120 * one)
    const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.from(a, (v, i) => Math.abs(v - b[i])).reduce((x, y) => x + y) / a.length
    frames.forEach((f, i) => {
      const [strip, n] = [Math.floor(i / 6), i % 6]
      const check = ffmpeg('-i', join(dir, seen[strip].picture), '-vf', `crop=270:480:${n * 276}:0,${small}`, '-f', 'rawvideo', '-')
      expect(apart(stage[i], film.subarray(f * one, (f + 1) * one)), `Frame ${f}: the Stage and the Export`).toBeLessThan(4)
      expect(apart(stage[i], check), `Frame ${f}: the Stage and the check`).toBeLessThan(4)
    })
  } finally {
    await app.close()
  }
})
