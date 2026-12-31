import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { answerSave, launch } from './launch'

// Joins, effects and colour on the graphics card (ADR 0032): what the Stage shows is what the Export writes, Frame for Frame.
const [W, H] = [320, 240]
/** Something to see: a field of one colour with a square that moves. */
const scene = (field: string, square: string) => `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${W / 2} * k), height: 2 * Math.round(${H / 2} * k) }), g = c.getContext('2d')
  window.TOTAL = 2
  window.renderAt = (t) => { g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '${field}'; g.fillRect(0, 0, ${W}, ${H}); g.fillStyle = '${square}'; g.fillRect(40 + 60 * t, 70, 100, 100) }
</script>`
function project(film: object) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-effects-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: W, h: H }, fps: 30, ...film }))
  writeFileSync(join(dir, 'a.html'), scene('#2a4a7c', '#e8b088'))
  writeFileSync(join(dir, 'b.html'), scene('#7c3a2a', '#dfe8c8'))
  return dir
}
const BOX = 10
/** Each Frame made small, every box of 10 x 10 the mean of its pixels: all of it counts, the noise of H.264 does not. The same for both, or their scalers would differ. */
const small = (rgb: Uint8Array) => {
  const out = new Array<number>((W / BOX) * (H / BOX) * 3).fill(0)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) out[(Math.floor(y / BOX) * (W / BOX) + Math.floor(x / BOX)) * 3 + c] += rgb[(y * W + x) * 3 + c] / BOX ** 2
  return out
}
const onStage = async (page: Page, frames: number[]) =>
  (await page.evaluate(async ([frames, w, h]) => {
    const scrub = document.getElementById('scrub') as HTMLInputElement
    const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!
    const two = document.getElementById('stage-join') as HTMLCanvasElement
    const out: string[] = []
    for (const f of frames) {
      Object.assign(scrub, { step: 'any', value: String(f / 30) })
      scrub.dispatchEvent(new Event('input'))
      await new Promise((r) => setTimeout(r, 120))
      const one = document.querySelector<HTMLIFrameElement>('.stage iframe.current')!.contentWindow!.document.getElementById('c') as HTMLCanvasElement
      g.drawImage(two.hidden ? one : two, 0, 0, w, h)
      out.push(g.getImageData(0, 0, w, h).data.filter((_, i) => i % 4 < 3).reduce((s, v) => s + String.fromCharCode(v), ''))
    }
    return out
  }, [frames, W, H] as const)).map((s) => small(Buffer.from(s, 'latin1')))
/** The same of the file, which is exported larger than the film's own size. */
function inFile(file: string) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area:in_color_matrix=bt709:in_range=tv`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 60_000, maxBuffer: 1 << 30 })
  return Array.from({ length: raw.length / (W * H * 3) }, (_, f) => small(raw.subarray(f * W * H * 3, (f + 1) * W * H * 3)))
}
const far = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length

test('newer joins, effects and colour are the same on the Stage and in the Export, and are really there', async () => {
  test.setTimeout(420_000)
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'out.mp4')
  const scenes = [
    { file: 'a.html', color: { look: 'golden', strength: 1, contrast: 0.3 }, effects: [{ kind: 'vignette', amount: 0.8 }, { kind: 'zoom-in', amount: 1 }] },
    { file: 'b.html', join: { kind: 'whip', length: 0.6 }, effects: [{ kind: 'backdrop', from: 1 }] },
    { file: 'a.html', join: { kind: 'page', length: 0.8, side: 'left' } },
  ]
  const { app, page } = await launch({ project: project({ scenes, effects: [{ kind: 'frame', start: 5, end: 6 }] }), onLaunch: answerSave(out) })
  try {
    const frames = [0, 20, 45, 55, 59, 62, 66, 80, 95, 110, 114, 119, 122, 128, 145, 160, 175]
    const stage = await onStage(page, frames)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 240_000 })
    const file = inFile(out)
    expect(file).toHaveLength(180)
    const off = frames.map((f, i) => far(stage[i], file[f]))
    expect(Math.max(...off), `Frames ${frames}: ${off.map((n) => n.toFixed(1))}`).toBeLessThan(6)
    const bare = await onStage(page, [145]) // a Scene with nothing on it
    for (const i of [0, 4, 8, 11, 16]) expect(far(stage[i], bare[0]), `Frame ${frames[i]} is more than its Scene`).toBeGreaterThan(8)
  } finally {
    await app.close()
  }
})

/** The same, drawn by the graphics card: a page keeps its own hold on the card. */
const cardScene = (i: number) => `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${W / 2} * k), height: 2 * Math.round(${H / 2} * k) }), g = c.getContext('webgl2', { preserveDrawingBuffer: true })
  window.TOTAL = 0.5
  window.renderAt = () => { g.clearColor(${(0.25 + i * 0.05).toFixed(2)}, 0.5, ${(0.85 - i * 0.05).toFixed(2)}, 1); g.clear(g.COLOR_BUFFER_BIT) }
</script>`

test('twelve Scenes that draw on the graphics card are all in the Export, with the Effects tab open', async () => {
  test.setTimeout(420_000)
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'out.mp4')
  const scenes = Array.from({ length: 12 }, (_, i) => ({ file: `s${i}.html`, color: { look: 'golden', strength: 0.2 }, ...(i && { join: { kind: 'fade', length: 0.2 } }) }))
  const dir = project({ scenes })
  scenes.forEach((s, i) => writeFileSync(join(dir, s.file), cardScene(i)))
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await page.getByRole('tab', { name: 'Effects' }).first().click()
    const frames = scenes.map((_, i) => i * 15 + 10)
    const stage = await onStage(page, frames)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 240_000 })
    const file = inFile(out)
    const off = frames.map((f, i) => far(stage[i], file[f]))
    expect(Math.max(...off), `Frames ${frames}: ${off.map((n) => n.toFixed(1))}`).toBeLessThan(6)
    const after = await onStage(page, frames) // and the Stage still has them
    expect(Math.max(...after.map((a, i) => far(a, stage[i])))).toBeLessThan(1)
    expect(new Set(stage.map((s) => s.slice(0, 3).map(Math.round).join())).size).toBe(12)
  } finally {
    await app.close()
  }
})
