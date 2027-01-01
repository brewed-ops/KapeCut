import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { standInCutOut } from '../main/stand-in-cut-out'
import { answerSave, launch } from './launch'

// "Cut out the speaker" for a clip that lies over the film (ADR 0033), with the stand-in that takes red for the person: a red box on green that goes to the right.
const [W, H, FPS] = [360, 640, 30]
const read = (dir: string, file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
// White bars that go to the right over blue: any moment of the Scene is another picture.
const SCENE = `<canvas id="c" width="${W}" height="${H}"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = document.getElementById('c')
  Object.assign(c, { width: 2 * Math.round(${W / 2} * k), height: 2 * Math.round(${H / 2} * k) })
  const g = c.getContext('2d')
  window.TOTAL = 3
  window.renderAt = (t) => {
    g.setTransform(c.width / ${W}, 0, 0, c.height / ${H}, 0, 0)
    g.fillStyle = '#0000ff'
    g.fillRect(0, 0, ${W}, ${H})
    g.fillStyle = '#ffffff'
    for (let x = -120; x < ${W}; x += 60) g.fillRect(x + t * 30, 0, 30, ${H})
  }
</script>`
/** The clip from its second 1, over the film from 0.5 to 2.5, which is longer than there is of it, so its last picture is held. Brought by Points from the middle into the lower right corner and made small. An outline is on it. */
const CLIP = { id: 'clip-1', kind: 'clip', label: 'talk.mp4', file: 'footage/talk.mp4', from: 0.5, to: 2.5, start: 1, x: 90, y: 160, w: 180, h: 320 }
const to = (value: number, end: number) => ({ points: [[0, value], [1, end]] })
const EDITS = { 'clip-1': { x: to(90, 230), y: to(160, 420), w: to(180, 108), h: to(320, 192), edge: '#ffff00', edgew: 0.03 } }

const seek = (page: Page, frame: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), frame / FPS)
/** The film as the Stage shows it, 360 x 640 with three colours: the Scene, and what lies over it. */
async function onStage(page: Page) {
  const now = () => page.evaluate(([w, h]) => {
    const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!
    for (const name of ['current', 'over']) g.drawImage(document.querySelector<HTMLIFrameElement>(`.stage iframe.${name}`)!.contentDocument!.querySelector('canvas')!, 0, 0, w, h)
    const { data } = g.getImageData(0, 0, w, h)
    return (Uint8Array.from({ length: w * h * 3 }, (_, i) => data[i + Math.floor(i / 3)]) as unknown as { toBase64(): string }).toBase64()
  }, [W, H])
  let last = ''
  await expect.poll(async () => ((next) => (next === last ? true : ((last = next), false)))(await now()), { intervals: [300] }).toBe(true) // it stands still
  return Buffer.from(last, 'base64')
}
/** How much of the picture is of that colour, in thousandths. */
const share = (picture: Buffer, is: (r: number, g: number, b: number) => boolean) => {
  let n = 0
  for (let i = 0; i < picture.length; i += 3) n += Number(is(picture[i], picture[i + 1], picture[i + 2]))
  return Math.round((n / (picture.length / 3)) * 1000)
}
const [red, green] = [(r: number, g: number, b: number) => r > 180 && g < 90 && b < 90, (r: number, g: number, b: number) => g > 180 && r < 90 && b < 90]

test('a clip on top of the film loses its background where it lies, the film shows beside the person on the Stage and in the Export, and Undo brings it back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-cut-over-'))
  for (const f of ['footage', '.kapecut']) mkdirSync(join(dir, f))
  const clip = 'color=lime:s=360x640:r=30:d=2.8[g];color=red:s=120x400:r=30:d=2.8[p];[g][p]overlay=x=30*t:y=120'
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2.8', '-filter_complex', clip, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', join(dir, CLIP.file), '-map', '0:a', join(dir, 'footage/talk.voice.flac')])
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: CLIP.file, voice: 'footage/talk.voice.flac', name: 'talk.mp4', seconds: 2.8, width: 360, height: 640 }] }))
  writeFileSync(join(dir, 'a.html'), SCENE)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: W, h: H }, fps: FPS, scenes: ['a.html'], audio: [{ file: 'footage/talk.voice.flac', start: 0.5, from: 1, to: 2.8, volume: 0.4, soft: true }], over: [CLIP] }))
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { over: EDITS } }))
  const [out, server] = [join(mkdtempSync(join(tmpdir(), 'kapecut-cut-over-out-')), 'out.mp4'), await standInCutOut()]
  const { app, page } = await launch({ project: dir, env: server.env, onLaunch: answerSave(out) })
  const pick = () => page.locator('#part-lanes [data-lane="over"] button').first().click()
  const press = (name: string) => page.locator('#part-controls').getByRole('button', { name }).click()
  try {
    const [film, edits] = [read(dir), read(dir, 'edits.json')]
    await seek(page, 60)
    await expect.poll(async () => share(await onStage(page), green)).toBeGreaterThan(40)
    await pick()
    await press('Cut out the speaker')
    await expect(page.locator('#cut-out-text')).toHaveText(/^This takes about /, { timeout: 60_000 })
    await page.locator('#cut-out-go').click()
    await expect(page.locator('#cut-out-line-text')).toHaveText('The speaker of talk.mp4 is cut out. Undo brings the background back.', { timeout: 60_000 })

    // Only the background went: the clip, its voice, times, place, size and Points are as they were.
    const [cut] = read(dir, '.kapecut/footage.json').cutOuts
    await expect.poll(() => read(dir)).toEqual({ ...film, over: [{ ...CLIP, cut: { file: cut.file, from: cut.from, to: cut.to } }] })
    expect(read(dir, 'edits.json')).toEqual(edits)
    await expect(page.locator('#part-controls').getByRole('button', { name: 'Put the background back' })).toBeVisible()
    await expect(page.locator('#part-controls').getByRole('button', { name: 'Cut out the speaker' })).toBeHidden()

    const frames = [16, 30, 60, 74, 80] // the first and the last of the clip, on its way, in the corner, and the film without it
    const stage: Buffer[] = []
    for (const n of frames) (await seek(page, n), stage.push(await onStage(page)))
    expect(stage.map((p) => share(p, green))).toEqual([0, 0, 0, 0, 0])
    const box = (p: Buffer) => {
      const at = Array.from({ length: W * H }, (_, i) => i).filter((i) => red(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]))
      return at.length ? [Math.min(...at.map((i) => i % W)), Math.min(...at.map((i) => Math.floor(i / W))), Math.max(...at.map((i) => i % W)), Math.max(...at.map((i) => Math.floor(i / W)))] : []
    }
    // At 2 s it is second 2.5 of the clip: the red box is at 75 to 195 of 360, in a clip 108 wide that lies at 230, 420.
    const want = [230 + 75 * 0.3, 420 + 120 * 0.3, 230 + 195 * 0.3, 420 + 520 * 0.3]
    box(stage[2]).forEach((v, i) => expect(Math.abs(v - want[i]), `side ${i}: ${v} for ${want[i]}`).toBeLessThanOrEqual(2))
    const beside = (p: Buffer) => p[(500 * W + 240) * 3 + 2] // inside the clip and its outline, left of the box: the blue or the white of the Scene
    expect(beside(stage[2])).toBeGreaterThan(200)
    expect(share(stage[2], (r, g, b) => r > 200 && g > 200 && b < 90)).toBeGreaterThan(0) // the outline is there
    expect(box(stage[4])).toEqual([])

    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 })
    const inFile = (n: number) => raw.subarray(n * W * H * 3, (n + 1) * W * H * 3)
    const apart = (a: Buffer, b: Buffer) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
    frames.forEach((n, f) => {
      const [was, is] = [box(stage[f]), box(inFile(n))]
      expect(is.length).toBe(was.length)
      is.forEach((v, i) => expect(Math.abs(v - was[i]), `Frame ${n}, side ${i}`).toBeLessThanOrEqual(1))
      if (f === 2) expect(beside(inFile(n))).toBeGreaterThan(200)
      expect(apart(stage[f], inFile(n)), `Frame ${n}`).toBeLessThan(apart(stage[f], inFile(n + 3)) / 2) // 3 Frames later is another picture
    })

    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir)).toEqual(film)
    await seek(page, 60)
    await expect.poll(async () => share(await onStage(page), green)).toBeGreaterThan(40)

    // The next time it is there at once, and a button takes it off again too.
    await pick()
    await press('Cut out the speaker')
    await expect.poll(() => read(dir).over[0].cut?.file).toBe(cut.file)
    expect(readdirSync(join(dir, 'footage')).filter((f) => f.endsWith('.webm'))).toHaveLength(1)
    await press('Put the background back')
    await expect.poll(() => read(dir)).toEqual(film)
    expect(read(dir, 'edits.json')).toEqual(edits)
  } finally {
    await app.close()
    await server.close()
  }
})
