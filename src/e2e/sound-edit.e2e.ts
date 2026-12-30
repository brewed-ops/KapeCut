import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { pick } from './menu'
import { wav } from './wav'

// Trim, split, slip and fade of a sound (#99), by mouse and by key. Two Scenes of 5 s, a cut at 5 s; hit.wav is 4 s long, near
// silent up to its hit at 2 s, and starts at 1 s.
const PLAIN = { file: 'hit.wav', start: 1, volume: 1 }
type Sound = { file: string; start: number; volume: number; from?: number; to?: number; fadeIn?: number; fadeOut?: number }
function hitWav() {
  const b = wav(4)
  for (let i = 0; i < 2 * 8000; i++) b.writeInt16LE(Math.round(b.readInt16LE(44 + i * 2) / 20), 44 + i * 2)
  return b
}
function project(audio: Sound[], total = 5) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-sound-'))
  for (const s of ['a.html', 'b.html']) writeFileSync(join(dir, s), `<canvas id="c"></canvas><script>
    const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
    Object.assign(document.getElementById('c'), { width: 192 * k, height: 108 * k })
    window.TOTAL = ${total}; window.renderAt = () => {}</script>`)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Sound', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', 'b.html'], audio }))
  writeFileSync(join(dir, 'hit.wav'), hitWav())
  writeFileSync(join(dir, 'tone.wav'), wav(4))
  return dir
}
const sounds = (dir: string): Sound[] => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio
const lane = (page: Page, i = 0) => page.locator('#lanes .lane').nth(i)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
async function withFilm(audio: Sound[], run: (page: Page, dir: string) => Promise<void>) {
  const dir = project(audio)
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(audio.length)
    await expect.poll(() => page.locator('#tl-scroll').evaluate((el) => Math.abs(document.getElementById('tl-track')!.getBoundingClientRect().width - (el.clientWidth - 28)))).toBeLessThan(1)
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const pps = async (page: Page) => (await boxOf(page.locator('#tl-track'))).width / 10
const waveX = async (page: Page, i = 0) => (await boxOf(lane(page, i).locator('> svg'))).x
/** Takes a handle of a sound and pulls it `by` px, holding it there. */
async function pull(page: Page, grip: string, by: number, i = 0) {
  await lane(page, i).hover({ position: { x: 40, y: 8 } })
  const b = await boxOf(lane(page, i).locator(grip))
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + by, y, { steps: 6 })
}
/** Lets go, and waits until the file and the page have the sounds `want`. */
async function become(page: Page, dir: string, want: Partial<Sound>[], i = 0) {
  await expect.poll(() => sounds(dir)).toEqual(want.map((w) => ({ ...PLAIN, ...w })).map((w) => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, typeof v === 'number' ? expect.closeTo(v, 4) : v]))))
  await expect(page.locator('#lanes .lane')).toHaveCount(want.length)
  await expect(lane(page, i)).toHaveAttribute('aria-valuenow', String(sounds(dir)[i].start))
}
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')

test('trim by either end: it catches, the wave stands still, and each drag is one step back to the plain sound', () =>
  withFilm([PLAIN], async (page, dir) => {
    const px = await pps(page)
    const still = await waveX(page)
    // The start, to 3 px before the playhead at 2 s: it catches there.
    await seek(page, 2)
    await pull(page, '.trim.start', px - 3)
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Playhead')
    expect(Math.abs((await waveX(page)) - still)).toBeLessThan(1)
    await page.mouse.up()
    await expect(page.locator('#snap-at')).toBeHidden()
    await become(page, dir, [{ start: 2, from: 1 }])
    expect(Math.abs((await waveX(page)) - still)).toBeLessThan(1)
    const block = await boxOf(lane(page))
    expect(block.width).toBeCloseTo(3 * px, 0)
    await expect(lane(page)).toHaveAttribute('aria-valuetext', '2.00s, plays 1.00s to 4.00s of the file, selected')
    // The end, in to the cut at 5 s is where it is; to 4 s it goes on a Frame.
    await pull(page, '.trim.end', -px)
    await page.mouse.up()
    await become(page, dir, [{ start: 2, from: 1, to: 3 }])
    expect(Math.abs((await waveX(page)) - still)).toBeLessThan(1)
    await undo(page)
    await become(page, dir, [{ start: 2, from: 1 }])
    await undo(page)
    await become(page, dir, [{}])
    // Pulled out it stops at its file's own ends.
    await pull(page, '.trim.end', 300)
    await page.mouse.up()
    await pull(page, '.trim.start', 2 * px)
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await boxOf(lane(page))).width).toBeCloseTo(4 * px, 0)
    await page.mouse.up()
    expect(sounds(dir)).toEqual([PLAIN]) // unchanged
  }))

test('by key: split and trims at the playhead, slips by the Frame, each one step; what cannot be done is said', () =>
  withFilm([PLAIN], async (page, dir) => {
    await page.keyboard.press('BracketRight')
    await expect(page.locator('#files-status')).toHaveText('Click a sound on the Timeline first, then try again')
    await page.keyboard.press('ControlOrMeta+b') // with nothing picked it is for the Scene under the playhead (#96)
    await expect(page.locator('#files-status')).toHaveText('The playhead is on the first Frame of this Scene. Move it later, then try again')
    await lane(page).click({ position: { x: 60, y: 8 } })
    await seek(page, 8)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.locator('#files-status')).toHaveText('Put the playhead on the sound you picked, then try again')
    await seek(page, 2.5)
    await page.keyboard.press('ControlOrMeta+b')
    await become(page, dir, [{ to: 1.5 }, { start: 2.5, from: 1.5 }])
    await expect(page.locator('#lanes .lane[aria-valuetext$=", selected"]')).toHaveCount(2)
    await undo(page)
    await become(page, dir, [{}])
    await page.keyboard.press('Shift+ControlOrMeta+z')
    await become(page, dir, [{ to: 1.5 }, { start: 2.5, from: 1.5 }])
    await undo(page)
    await become(page, dir, [{}])

    await lane(page).click({ position: { x: 60, y: 8 } })
    await seek(page, 2)
    await page.keyboard.press('Alt+BracketLeft')
    await become(page, dir, [{ start: 2, from: 1 }])
    await seek(page, 4)
    await page.keyboard.press('Alt+BracketRight')
    await become(page, dir, [{ start: 2, from: 1, to: 3 }])
    await page.keyboard.press('BracketRight')
    await become(page, dir, [{ start: 2, from: 1 - 1 / 30, to: 3 - 1 / 30 }])
    await page.keyboard.press('BracketLeft')
    await page.keyboard.press('BracketLeft')
    await become(page, dir, [{ start: 2, from: 1 + 1 / 30, to: 3 + 1 / 30 }])
    for (let i = 0; i < 3; i++) await undo(page)
    await become(page, dir, [{ start: 2, from: 1, to: 3 }])
    await seek(page, 2.5)
    await pick(page, 'Sound', 'Fade in up to the playhead')
    await become(page, dir, [{ start: 2, from: 1, to: 3, fadeIn: 0.5 }])
  }))

test('a slip moves the wave under a block that stays, and its hit catches on a cut', () =>
  withFilm([{ ...PLAIN, start: 4, from: 1, to: 3 }], async (page, dir) => {
    const px = await pps(page)
    // The hit, at 2 s in the file, is heard at 5 s, on the cut. A second later first, then back to 4 px from it.
    const [block, wave] = [await boxOf(lane(page)), await waveX(page)]
    await pull(page, '.slip', px / 2)
    expect((await waveX(page)) - wave).toBeCloseTo(px / 2, 0)
    expect(await boxOf(lane(page))).toEqual(block)
    await page.mouse.up()
    await expect.poll(() => sounds(dir)[0].from).toBeCloseTo(0.5, 1)
    expect(sounds(dir)[0].start).toBe(4)
    await expect.poll(async () => (await waveX(page)) - wave).toBeGreaterThan(px / 3)
    await pull(page, '.slip', -px / 2 + 4)
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Cut')
    await page.mouse.up()
    await expect.poll(() => sounds(dir)[0].from).toBeCloseTo(1, 1)
    expect(Math.abs(sounds(dir)[0].from! - 1)).toBeLessThan(0.021) // the wave's own steps are 0.02 s
    expect(sounds(dir)[0].to! - sounds(dir)[0].from!).toBeCloseTo(2, 5)
  }))

test('fades are pulled from the corners and drawn over the wave; a sound that outlasts the film ends with it', () =>
  withFilm([PLAIN, { ...PLAIN, file: 'tone.wav', start: 8 }], async (page, dir) => {
    const px = await pps(page)
    const tone = { ...PLAIN, file: 'tone.wav', start: 8 }
    await expect(lane(page).locator('.fade.start')).toHaveCSS('width', '0px')
    await pull(page, '.fade-grip.start', px)
    expect((await boxOf(lane(page).locator('.fade.start'))).width).toBeCloseTo(px, -1)
    await page.mouse.up()
    await expect.poll(() => sounds(dir)[0].fadeIn).toBeCloseTo(1, 1)
    await expect(lane(page)).toHaveAttribute('aria-valuetext', /fades in for \d\.\d\ds, selected/)
    await pull(page, '.fade-grip.end', -px)
    await page.mouse.up()
    await expect.poll(() => sounds(dir)[0].fadeOut).toBeCloseTo(1, 1)
    await undo(page)
    await expect.poll(() => sounds(dir)[0]).not.toHaveProperty('fadeOut')
    await undo(page)
    await expect.poll(() => sounds(dir)).toEqual([PLAIN, tone])

    await expect(lane(page, 1)).toHaveAttribute('aria-valuetext', /^8\.00s/)
    await pull(page, '.fade-grip.end', -px / 2, 1)
    await page.mouse.up()
    await expect.poll(() => sounds(dir)[1].to).toBe(2)
    expect(sounds(dir)[1].fadeOut).toBeCloseTo(0.5, 1)
    await undo(page)
    await expect.poll(() => sounds(dir)).toEqual([PLAIN, tone])
  }))

test('a fade that reaches the middle of the block can still be pulled: its dot lies over the slip handle', () =>
  withFilm([{ ...PLAIN, start: 2, from: 1, to: 3, fadeOut: 1 }], async (page, dir) => {
    await pull(page, '.fade-grip.end', (await pps(page)) / 2)
    await page.mouse.up()
    await expect.poll(() => sounds(dir)[0].fadeOut).toBeCloseTo(0.5, 1)
    expect(sounds(dir)[0]).toMatchObject({ start: 2, from: 1, to: 3 })
  }))

test('what plays is what is exported, sample for sample but for the MP4\'s own loss; an untouched film keeps its file', async () => {
  // A split with fades, a slipped piece of another file, and a plain sound.
  const dir = project([
    { file: 'tone.wav', start: 0.2, volume: 0.6, from: 0.7, to: 1.33, fadeIn: 0.4 },
    { file: 'tone.wav', start: 0.83, volume: 0.6, from: 1.33, to: 2.1, fadeOut: 0.5 },
    { file: 'hit.wav', start: 1.9, volume: 0.5, from: 1.7, fadeOut: 9 },
    { file: 'tone.wav', start: 2.6, volume: 0.3 },
  ], 1.5)
  const before = readFileSync(join(dir, 'project.json'), 'utf8')
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'film.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    // The app plays into a context that renders to memory: exactly what it would send to the speakers.
    await page.addInitScript(() => {
      const ctx = new OfflineAudioContext(2, 48000 * 3, 48000)
      Object.defineProperty(ctx, 'state', { value: 'running' })
      Object.assign(window, { heard: ctx, AudioContext: function () { return ctx } })
    })
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(4)
    const played = Float32Array.from(await page.evaluate(async () => {
      document.getElementById('play')!.click()
      const buffer = await (window as unknown as { heard: OfflineAudioContext }).heard.startRendering()
      return [...buffer.getChannelData(0)]
    }))
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Export(ed| failed)/, { timeout: 40_000 })
    await expect(page.locator('#export-status')).toContainText('Exported')
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-af', 'pan=mono|c0=c0', '-f', 'f32le', '-ar', '48000', '-'], { maxBuffer: 1 << 26, timeout: 30_000 })
    const exported = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length))
    expect(exported.length).toBeGreaterThan(48000 * 2.9)
    const size = 960 // 20 ms
    const loud = (a: Float32Array, i: number) => Math.sqrt(a.subarray(i, i + size).reduce((n, x) => n + x * x, 0) / size)
    let [most, both, one, two] = [0, 0, 0, 0]
    for (let i = 0; i + size <= 48000 * 2.9; i += size) most = Math.max(most, Math.abs(loud(played, i) - loud(exported, i)))
    for (let i = 0; i < 48000 * 2.9; i++) (both += played[i] * exported[i], one += played[i] ** 2, two += exported[i] ** 2)
    expect(one).toBeGreaterThan(100) // something was heard
    expect(most).toBeLessThan(0.01)
    expect(both / Math.sqrt(one * two)).toBeGreaterThan(0.99) // half a millisecond apart would be under 0.2
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('a drag of a sound says the time and the change; Escape in the middle of a move leaves it where it was', () =>
  withFilm([PLAIN], async (page, dir) => {
    await page.locator('#snap').click()
    const px = await pps(page)
    const says = page.locator('#edge-at')
    const b = await boxOf(lane(page))
    await page.mouse.move(b.x + 100, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + 100 + 2 * px, b.y + b.height / 2, { steps: 6 })
    await expect(says).toBeVisible()
    await expect(says).toHaveText('3.00s  +2.00s')
    await page.keyboard.press('Escape')
    await expect(says).toBeHidden()
    await page.mouse.move(b.x + 100 + 3 * px, b.y + b.height / 2)
    await page.mouse.up()
    await expect.poll(async () => Math.abs((await boxOf(lane(page))).x - b.x)).toBeLessThan(1)
    expect(sounds(dir)).toEqual([PLAIN])
    for (const [grip, by, text] of [['.trim.end', -1, '3.00s  -1.00s'], ['.trim.start', 1, '3.00s  -1.00s'], ['.fade-grip.start', 0.5, 'Fade 0.50s']] as const) {
      await pull(page, grip, by * px)
      await expect(says).toBeVisible()
      await expect(says).toHaveText(text)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await expect(says).toBeHidden()
    }
    expect(sounds(dir)).toEqual([PLAIN])
  }))

test('while a Note is put in, [ and ] are the ends of its span: what is picked is not slipped', () =>
  withFilm([{ ...PLAIN, from: 1, to: 2 }], async (page, dir) => {
    const was = readFileSync(join(dir, 'project.json'), 'utf8')
    const slips = async () => {
      await page.keyboard.press('n')
      await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'true')
      for (const key of ['[', ']']) await page.keyboard.press(key)
      await expect(page.locator('#note-pop')).toBeVisible()
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'false')
    }
    await lane(page).click({ position: { x: 40, y: 8 } })
    await slips()
    const b = await boxOf(page.locator('#strips > div').first())
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
    await slips()
    await page.waitForTimeout(300)
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(was)
    await lane(page).click({ position: { x: 40, y: 8 } })
    await page.keyboard.press(']') // and is again once it is over
    await become(page, dir, [{ from: 1 - 1 / 30, to: 2 - 1 / 30 }])
  }))
