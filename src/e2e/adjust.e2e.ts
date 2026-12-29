import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { item, open, pick } from './menu'
import { wav } from './wav'

// Roll, slip and slide (#97). Three Scenes of 2 s at 30 fps, the middle second of each in the film, so it is 3 s. A Scene's picture
// gets lighter with its time, and it keeps the Scene time it drew last.
const scene = (total = 2) => `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = ${total}; const g = document.getElementById('c').getContext('2d')
  window.renderAt = (t) => { window.at = t; g.fillStyle = 'rgb(' + Math.round(t * 100) + ',0,0)'; g.fillRect(0, 0, 192, 108) }</script>`
const cut = (file: string, more: object = {}) => ({ file, from: 0.5, to: 1.5, ...more })
const [A, B, C] = [cut('a.html'), cut('b.html'), cut('c.html')]
const START = { name: 'Adjust', size: { w: 192, h: 108 }, fps: 30, scenes: [A, B, C] as unknown[], audio: [{ file: 'x.wav', start: 2.2, volume: 1 }], markers: [{ id: 'm1', time: 1.3, name: 'word' }], soundFollows: true }
type Film = typeof START
const read = (dir: string): Film => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const strip = (page: Page, i: number) => page.locator('#strips > div').nth(i)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
const onStage = (page: Page) => page.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('iframe.current')!; return [f.dataset.scene, Number((f.contentWindow as any).at.toFixed(3))] })
const near = (n: number) => expect.closeTo(n, 1)
const at = (n: number) => expect.closeTo(n, 5)
const says = (page: Page, text: string) => expect(page.locator('#files-status')).toContainText(text)
const readout = (page: Page) => page.locator('#edge-at')
const SPOT = { start: (w: number) => 3, end: (w: number) => w - 3, middle: (w: number) => w / 2 }
/** With `key` held, takes Strip i at a spot and holds it `s` seconds from there. Alt: it catches on nothing. */
async function hold(page: Page, key: 't' | 'y' | 'u', i: number, spot: keyof typeof SPOT, s: number, alt = true) {
  const [b, track] = [await boxOf(strip(page, i)), await boxOf(page.locator('#tl-track'))]
  const film = parseFloat((await page.locator('#total').textContent())!.slice(2)) + 1 / 30
  const [x, y] = [b.x + SPOT[spot](b.width), b.y + b.height / 2]
  await page.mouse.move(x, y)
  await page.keyboard.down(key)
  await page.mouse.down()
  await page.keyboard.up(key) // the drag keeps what it began as
  if (alt) await page.keyboard.down('Alt')
  await page.mouse.move(x + (track.width / film) * s, y, { steps: 6 })
  if (alt) await page.keyboard.up('Alt')
}
async function withFilm(run: (page: Page, dir: string, app: ElectronApplication) => Promise<void>, more: object = {}, broken?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-ends-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...START, ...more }))
  for (const s of 'abc') writeFileSync(join(dir, `${s}.html`), `${s}.html` === broken ? '<p>nothing here</p>' : scene())
  writeFileSync(join(dir, 'x.wav'), wav(0.4))
  const { app, page } = await launch({ project: dir, waitForExport: !broken })
  try {
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(1, { timeout: 15_000 })
    await run(page, dir, app)
  } finally {
    await app.close()
  }
}
/** The film is as long as it was, and the sound and the marker are where they were, though they follow the Scenes. */
const rest = async (page: Page, dir: string) => {
  await expect(page.locator('#total')).toHaveText('/ 2.97s')
  expect(read(dir)).toMatchObject({ audio: START.audio, markers: START.markers })
}

test('T held over an end says it rolls; the drag moves the cut, one gets longer as the other gets shorter, in one step', () =>
  withFilm(async (page, dir) => {
    const b = await boxOf(strip(page, 0))
    await page.mouse.move(b.x + b.width - 3, b.y + 9)
    await expect(readout(page)).toBeHidden()
    await page.keyboard.down('t')
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('Drag to roll the cut: one gets longer, the other shorter')
    await expect(page.locator('#strips .edge.rolls')).toHaveCount(2) // both sides of it
    await page.keyboard.up('t')
    await expect(readout(page)).toBeHidden()
    await expect(page.locator('#strips .edge.rolls')).toHaveCount(0)

    await hold(page, 't', 0, 'end', 0.3)
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('1.30s | 0.70s  +0.30s')
    expect(await onStage(page)).toEqual(['a.html', near(1.8 - 1 / 30)])
    const [left, right] = [await boxOf(strip(page, 0)), await boxOf(strip(page, 1))]
    expect(right.x - left.x - left.width).toBeCloseTo(4, 0) // they still meet
    expect(read(dir)).toEqual(START)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1.8) }, { ...B, from: at(0.8) }, C])
    await expect(readout(page)).toBeHidden()
    await rest(page, dir)
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)

    // By the start of the later one too, up to where that has no more to show.
    await expect.poll(async () => (await boxOf(strip(page, 1))).width).toBeCloseTo(b.width, 0) // drawn as it was: the three are as long
    await hold(page, 't', 1, 'start', -0.8)
    await expect(strip(page, 1)).toHaveClass(/stop/)
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('0.50s | 1.50s  -0.50s')
    expect(await onStage(page)).toEqual(['b.html', 0])
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1) }, { file: 'b.html', to: 1.5 }, C])
    await expect(page.locator('#files-status')).toHaveText('') // no error
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)

    // An end of the film is no cut.
    await hold(page, 't', 0, 'start', 0.3)
    await page.mouse.up()
    await says(page, 'a.html is the first Scene of the film, so there is no cut to roll here')
    expect(read(dir)).toEqual(START)
  }))

test('Y held over a Scene says it slips; the drag shows its first and last Frame in the same place, in one step', () =>
  withFilm(async (page, dir) => {
    const b = await boxOf(strip(page, 1))
    await page.mouse.move(b.x + b.width / 2, b.y + 9)
    await page.keyboard.down('y')
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('Drag to slip: other moments in the same place')
    await page.keyboard.up('y')
    await seek(page, 2.5)
    const ends = page.locator('#slip-ends')
    await expect(ends).toBeHidden()
    await hold(page, 'y', 1, 'middle', -0.3)
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('0.80s to 1.77s  +0.30s')
    await expect(ends).toBeVisible()
    await expect(ends.locator('figcaption')).toHaveText(['First 0.80s', 'Last 1.77s'])
    // The pictures are of those very moments.
    const reds = () => ends.locator('img').evaluateAll((imgs) => imgs.map((img) => {
      const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!
      c.drawImage(img as HTMLImageElement, 0, 0, 1, 1)
      return c.getImageData(0, 0, 1, 1).data[0]
    }))
    await expect.poll(reds).toEqual([expect.closeTo(80, -1), expect.closeTo(177, -1)])
    await expect.poll(() => onStage(page)).toEqual(['b.html', near(0.8)])
    const [now, box] = [await boxOf(strip(page, 1)), await boxOf(ends)]
    expect([now.x, now.width]).toEqual([b.x, b.width]) // the same place
    expect(box.y + box.height).toBeLessThan(now.y)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([A, { ...B, from: at(0.8), to: at(1.8) }, C])
    await expect(ends).toBeHidden()
    await expect.poll(() => onStage(page)).toEqual(['c.html', 1])
    await rest(page, dir)
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)

    // No further than its Scene goes; Escape puts all back.
    await hold(page, 'y', 1, 'middle', 0.8)
    await expect(strip(page, 1)).toHaveClass(/stop/)
    await expect(ends.locator('figcaption')).toHaveText(['First 0.00s', 'Last 0.97s'])
    await page.keyboard.press('Escape')
    await expect(ends).toBeHidden()
    await expect(strip(page, 1)).not.toHaveClass(/stop/)
    await page.mouse.up()
    await expect.poll(() => onStage(page)).toEqual(['c.html', 1])
    expect(read(dir)).toEqual(START)
    // A press that does not move is a click.
    await hold(page, 'y', 1, 'middle', 0)
    await page.mouse.up()
    await expect(strip(page, 1)).toHaveAttribute('aria-selected', 'true')
    expect(read(dir)).toEqual(START)
  }))

test('U held over a Scene says it slides; its neighbours give and take, either end catches, in one step', () =>
  withFilm(async (page, dir) => {
    const b = await boxOf(strip(page, 1))
    await page.mouse.move(b.x + b.width / 2, b.y + 9)
    await page.keyboard.down('u')
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('Drag to slide it between its neighbours')
    await page.keyboard.up('u')
    await hold(page, 'u', 1, 'middle', 0.4)
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('Starts at 1.40s  +0.40s')
    const [l, m, r] = [await boxOf(strip(page, 0)), await boxOf(strip(page, 1)), await boxOf(strip(page, 2))]
    expect(m.width).toBeCloseTo(b.width, 0)
    expect(m.x - l.x - l.width).toBeCloseTo(4, 0)
    expect(r.x - m.x - m.width).toBeCloseTo(4, 0)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1.9) }, B, { ...C, from: at(0.9) }])
    await rest(page, dir)
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await expect.poll(async () => (await boxOf(strip(page, 1))).x).toBeCloseTo(b.x, 0)

    // Its end catches on the start of the sound, at 2.2 s; then its start on the marker, at 1.3 s.
    await hold(page, 'u', 1, 'middle', 0.18, false)
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Start of x.wav')
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('Starts at 1.20s  +0.20s')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await hold(page, 'u', 1, 'middle', 0.29, false)
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('word')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await hold(page, 'u', 1, 'middle', 0.9)
    await expect(strip(page, 1)).toHaveClass(/stop/)
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('Starts at 1.50s  +0.50s')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await hold(page, 'u', 2, 'middle', 0.3)
    await page.mouse.up()
    await says(page, 'c.html is the last Scene of the film, so it cannot slide between two others')
    expect(read(dir)).toEqual(START)
  }))

test('no mouse: Alt with comma and full stop slides the picked Scene or rolls the picked cut, [ and ] slip it; a held key is one step', () =>
  withFilm(async (page, dir) => {
    await page.keyboard.press('Alt+Period')
    await says(page, 'Click one Scene first to slide it. To roll a cut, press Shift+[ or Shift+] to pick it')
    await strip(page, 1).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Shift+Alt+Period')
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1.5 + 1 / 3) }, B, { ...C, from: at(0.5 + 1 / 3) }])
    await page.keyboard.down('Alt')
    for (let i = 0; i < 4; i++) await page.keyboard.down('Comma')
    await page.keyboard.up('Comma')
    await page.keyboard.up('Alt')
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1.7) }, B, { ...C, from: at(0.7) }])
    await undo(page)
    await expect.poll(() => read(dir).scenes[0]).toEqual({ ...A, to: at(1.5 + 1 / 3) })
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)

    await page.keyboard.press(']') // the moments go later in the film, so earlier ones show
    await expect.poll(() => read(dir).scenes[1]).toEqual({ ...B, from: at(0.5 - 1 / 30), to: at(1.5 - 1 / 30) })
    await expect.poll(() => onStage(page)).toEqual(['b.html', near(0.5 - 1 / 30)])
    await page.keyboard.press('[')
    await expect.poll(() => read(dir)).toEqual(START)
    for (let i = 0; i < 18; i++) await page.keyboard.down('[')
    await page.keyboard.up('[')
    await says(page, 'b.html has nothing more to show that way')
    expect(read(dir).scenes[1]).toEqual({ file: 'b.html', from: at(1) })
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)

    // With an end picked the same keys roll its cut, and it stays picked.
    await page.keyboard.press('Shift+BracketRight')
    await page.keyboard.press('Shift+Alt+Comma')
    await expect.poll(() => read(dir).scenes).toEqual([A, { ...B, to: at(1.5 - 1 / 3) }, { ...C, from: at(0.5 - 1 / 3) }])
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('0.67s  -0.33s')
    await expect.poll(() => onStage(page)).toEqual(['b.html', near(1.5 - 11 / 30)])
    await pick(page, 'Scene', 'Roll the cut a Frame later')
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('0.70s  -0.30s')
    await rest(page, dir)
    await undo(page)
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await page.keyboard.press('Escape')
    await open(page, 'Scene')
    for (const name of ['Roll the cut a Frame later', 'Slide Scene a Frame later', 'Slip Scene a Frame later']) await expect(item(page, name)).toHaveAttribute('aria-disabled', 'true')
  }))

test('a hold slips to another moment, one that is off is passed over, and a Scene that did not open says so', () =>
  withFilm(async (page, dir) => {
    const hinted = async (key: string, i: number, text: string) => {
      await strip(page, i).hover()
      await page.keyboard.down(key)
      await expect(readout(page)).toBeVisible()
      await expect(readout(page)).toHaveText(text)
      await page.keyboard.up(key)
    }
    await hinted('y', 1, 'b.html is turned off. Turn it on first, then try again')
    await hinted('y', 3, 'c.html has not opened, so it cannot be adjusted yet')
    await hinted('u', 2, 'c.html has not opened, so it cannot be adjusted yet')
    await hold(page, 'y', 2, 'middle', -0.2)
    await expect(page.locator('#slip-ends figcaption:visible')).toHaveText(['Held 1.20s'])
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('1.20s  +0.20s')
    await page.mouse.up()
    const [off, held] = [{ ...B, off: true }, { file: 'b.html', hold: at(1.2), length: 1 }]
    await expect.poll(() => read(dir).scenes).toEqual([A, off, held, C])
    await expect(page.locator('#slip-ends')).toBeHidden()
    await hold(page, 't', 0, 'end', 0.3)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1.8) }, off, { ...held, length: at(0.7) }, C])
  }, { scenes: [A, { ...B, off: true }, { file: 'b.html', hold: 1, length: 1 }, C] }, 'c.html'))

test("an Agent's save during a drag: the edit goes where its Scenes went, or is not made when one of them changed", () =>
  withFilm(async (page, dir) => {
    const save = (json: object) => writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
    await hold(page, 't', 0, 'end', 0.3)
    save({ ...START, name: 'Longer', scenes: ['c.html', A, B, C] })
    await expect(page).toHaveTitle('Longer - KapeCut')
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual(['c.html', { ...A, to: at(1.8) }, { ...B, from: at(0.8) }, C])
    await expect(strip(page, 3)).toBeVisible()
    save(START)
    await expect(page).toHaveTitle('Adjust - KapeCut')
    await expect(strip(page, 3)).toHaveCount(0)
    await hold(page, 'u', 1, 'middle', 0.3)
    const other = [A, B, { ...C, from: 0.9 }]
    save({ ...START, name: 'Other', scenes: other })
    await expect(page).toHaveTitle('Other - KapeCut')
    await page.mouse.up()
    await says(page, 'Your Agent changed b.html or a Scene beside it while you dragged')
    expect(read(dir).scenes).toEqual(other)
  }))

test('beside a join: its cut rolls, its Scenes slip and slide from anywhere, and the join keeps the length asked for', () => {
  const join = { kind: 'fade', length: 0.6 }
  const [J, K] = [{ ...B, join }, { ...C, join }]
  return withFilm(async (page, dir) => {
    const band = (i: number) => page.locator(`#joins > [data-at="${i}"]`)
    const long = async (i: number, s: number) => expect.poll(async () => ((await boxOf(band(i))).width / (await boxOf(page.locator('#tl-track'))).width) * 3).toBeCloseTo(s, 1)
    await long(1, 0.6)
    // With T held the press goes past the join's own bar, at the foot, to the end of the Scene.
    const [b, track] = [await boxOf(strip(page, 0)), await boxOf(page.locator('#tl-track'))]
    const foot = b.y + b.height - 4
    await page.mouse.move(b.x + b.width - 3, foot)
    await page.keyboard.down('t')
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('Drag to roll the cut: one gets longer, the other shorter')
    await page.mouse.down()
    await page.keyboard.up('t')
    await page.keyboard.down('Alt')
    const was = await boxOf(band(1))
    await page.mouse.move(b.x + b.width - 3 - (track.width / 3) * 0.5, foot, { steps: 6 })
    await page.keyboard.up('Alt')
    await expect(readout(page)).toBeVisible()
    await expect(readout(page)).toHaveText('0.50s | 1.50s  -0.50s')
    expect(was.x - (await boxOf(band(1))).x).toBeCloseTo(track.width / 6, -1) // it goes along
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1) }, { file: 'b.html', to: 1.5, join }, K])
    await long(1, 14 / 30) // half of what is left of a.html, on each side
    await undo(page)
    await expect.poll(() => read(dir).scenes).toEqual([A, J, K])
    await long(1, 0.6)

    await hold(page, 'y', 1, 'middle', -0.3)
    await expect(page.locator('#slip-ends figcaption')).toHaveText(['First 0.80s', 'Last 1.77s'])
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([A, { ...J, from: at(0.8), to: at(1.8) }, K])
    await undo(page)
    await expect.poll(() => read(dir).scenes).toEqual([A, J, K])
    await hold(page, 'u', 1, 'middle', 0.3)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([{ ...A, to: at(1.8) }, J, { ...K, from: at(0.8) }])
    await long(1, 0.6)
    await rest(page, dir)
  }, { scenes: [A, J, K] })
})
