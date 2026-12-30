import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { pick } from './menu'
import { wav } from './wav'

// Trimming and splitting Scenes (#96). Three Scenes of 2 s at 30 fps, so the film is 6 s. Each keeps the Scene time it drew last.
const canvas = `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  Object.assign(document.getElementById('c'), { width: 2 * Math.round(96 * k), height: 2 * Math.round(54 * k) })`
const scene = (total = 2) => `${canvas}; window.TOTAL = ${total}; window.renderAt = (t) => { window.at = t }</script>`
const sound = (file: string, start: number) => ({ file, start, volume: 1 })
const START = { name: 'Trim', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', 'b.html', 'c.html'], audio: [sound('x.wav', 0), sound('y.wav', 4.5)], markers: [{ id: 'm1', time: 5, name: 'end' }] }
type Film = typeof START & { soundFollows?: boolean; scenes: unknown[] }
function project(more: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-cut-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...START, ...more }))
  for (const s of 'abc') writeFileSync(join(dir, `${s}.html`), scene())
  for (const s of ['x.wav', 'y.wav']) writeFileSync(join(dir, s), wav(0.4))
  return dir
}
const read = (dir: string): Film => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const save = (dir: string, json: unknown) => writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
const strip = (page: Page, i: number) => page.locator('#strips > div').nth(i)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
/** The Scene the Stage shows and the Scene time it drew. */
const onStage = (page: Page) => page.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('iframe.current')!; return [f.dataset.scene, Number((f.contentWindow as any).at.toFixed(3))] })
const total = (page: Page, s: number) => expect(page.locator('#total')).toHaveText(`/ ${(s - 1 / 30).toFixed(2)}s`)
/** Takes an end of Strip i and holds it `s` seconds from where it was. Alt: it catches on nothing. */
async function hold(page: Page, i: number, edge: 'start' | 'end', s: number, alt = true) {
  const [b, track] = [await boxOf(strip(page, i)), await boxOf(page.locator('#tl-track'))]
  const film = parseFloat((await page.locator('#total').textContent())!.slice(2)) + 1 / 30
  const [x, y] = [edge === 'start' ? b.x + 3 : b.x + b.width - 3, b.y + b.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  if (alt) await page.keyboard.down('Alt')
  await page.mouse.move(x + (track.width / film) * s, y, { steps: 6 })
  if (alt) await page.keyboard.up('Alt')
}
async function withFilm(run: (page: Page, dir: string, app: ElectronApplication) => Promise<void>, more?: object) {
  const dir = project(more)
  const { app, page } = await launch({ project: dir })
  try {
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(2)
    await run(page, dir, app)
  } finally {
    await app.close()
  }
}
const near = (n: number) => expect.closeTo(n, 1)

test('either end drags: the Stage shows the Frame at it, a readout the time and the change, and the film closes up; one step', () =>
  withFilm(async (page, dir) => {
    await seek(page, 5)
    await hold(page, 1, 'end', -0.5)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.50s  -0.50s')
    expect(await onStage(page)).toEqual(['b.html', near(1.5 - 1 / 30)])
    await expect(page.locator('#frame-no')).toHaveText('F 150') // the playhead stays
    expect(read(dir)).toEqual(START)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', { file: 'b.html', to: expect.closeTo(1.5, 5) }, 'c.html'])
    await expect(page.locator('#edge-at')).toBeHidden()
    await total(page, 5.5)
    expect(read(dir)).toMatchObject({ audio: START.audio, markers: START.markers }) // sound stays where it is

    await hold(page, 1, 'start', 0.4)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.10s  -0.40s')
    expect(await onStage(page)).toEqual(['b.html', near(0.4)])
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', from: expect.closeTo(0.4, 5), to: expect.closeTo(1.5, 5) })
    await total(page, 5.1)

    // What was trimmed off comes back, up to the Scene's own start and end and no further.
    await hold(page, 1, 'end', 1.5)
    await expect(strip(page, 1)).toHaveClass(/stop/)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.60s  +0.50s')
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', from: expect.closeTo(0.4, 5) })
    await total(page, 5.6)
    await hold(page, 1, 'start', -1)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual(START.scenes) // the plain name it was
    await total(page, 6)

    // Never under one Frame.
    await hold(page, 0, 'end', -4)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('0.03s  -1.97s')
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes[0]).toEqual({ file: 'a.html', to: expect.closeTo(1 / 30, 5) })
    await total(page, 4 + 1 / 30)
    for (const s of [2, 1.6, 1.1, 1.5]) {
      await undo(page)
      await expect.poll(async () => ((await boxOf(strip(page, 1))).width / (await boxOf(page.locator('#tl-track'))).width) * (4 + s)).toBeCloseTo(s, 1)
    }
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
  }))

test('Escape puts all back; a press that does not move is a click; an end catches on the playhead and a sound', () =>
  withFilm(async (page, dir) => {
    await seek(page, 3)
    const was = await boxOf(strip(page, 1))
    await hold(page, 1, 'end', -0.7)
    await page.keyboard.press('Escape')
    await expect(page.locator('#edge-at')).toBeHidden()
    await expect.poll(() => onStage(page)).toEqual(['b.html', 1])
    expect(await boxOf(strip(page, 1))).toEqual(was)
    await page.mouse.move(was.x + 20, was.y + 5)
    await page.mouse.up()
    expect(read(dir)).toEqual(START) // unchanged
    await expect(page.locator('#frame-no')).toHaveText('F 90')

    await page.mouse.click(was.x + was.width - 2, was.y + 8)
    await expect(strip(page, 1)).toHaveAttribute('aria-selected', 'true')
    expect(read(dir)).toEqual(START)

    await seek(page, 3)
    await hold(page, 1, 'end', -0.96, false)
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Playhead')
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', to: expect.closeTo(1, 8) })
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await total(page, 6)
    await hold(page, 2, 'end', -1.46, false)
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Start of y.wav')
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes[2]).toEqual({ file: 'c.html', to: expect.closeTo(0.5, 8) })
  }))

test('split and trim at the playhead, by key and by menu, for what is selected or what is under it', () =>
  withFilm(async (page, dir) => {
    await seek(page, 3)
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', { file: 'b.html', to: 1 }, { file: 'b.html', from: 1 }, 'c.html'])
    await total(page, 6)
    await expect(strip(page, 3)).toBeVisible()
    await expect.poll(() => onStage(page)).toEqual(['b.html', 1]) // the same picture
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await expect(strip(page, 3)).toHaveCount(0)

    await seek(page, 2.5)
    await page.keyboard.press('Alt+BracketLeft')
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', from: 0.5 })
    await expect(page.locator('#frame-no')).toHaveText('F 60') // the same picture, where the film closed up to
    await expect.poll(() => onStage(page)).toEqual(['b.html', 0.5])
    await total(page, 5.5)
    await seek(page, 3)
    await pick(page, 'Edit', 'Trim end to the playhead')
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', from: 0.5, to: 1.5 })
    await total(page, 5)
    await expect.poll(() => onStage(page)).toEqual(['c.html', 0])
    await page.keyboard.press('Alt+BracketRight')
    await expect(page.locator('#files-status')).toContainText('The playhead is on the first Frame of this Scene')

    // Selected, a Scene is the one that is cut, and the later half is selected after.
    await strip(page, 0).click()
    await seek(page, 3.5)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.locator('#files-status')).toContainText('The playhead is not on the Scene you selected')
    await seek(page, 1)
    await pick(page, 'Edit', 'Split at the playhead')
    await expect.poll(() => read(dir).scenes).toHaveLength(4)
    await expect(strip(page, 1)).toHaveAttribute('aria-selected', 'true')
    await expect(strip(page, 0)).toHaveAttribute('aria-selected', 'false')
    await expect(page.locator('#files-status')).toHaveText('')
    await page.keyboard.press('Delete')
    await expect.poll(() => read(dir).scenes).toEqual([{ file: 'a.html', to: 1 }, { file: 'b.html', from: 0.5, to: 1.5 }, 'c.html'])
  }))

test('a Scene and a sound selected together are cut together, in one step; a sound that follows goes along as it was cut', () =>
  withFilm(async (page, dir) => {
    const both = async () => {
      await strip(page, 2).click()
      await page.locator('#lanes .lane').nth(1).click({ position: { x: 40, y: 8 }, modifiers: ['ControlOrMeta'] })
      await expect(page.locator('#tl-selected')).toHaveText('1 Scene and 1 sound selected')
      await seek(page, 4.7)
    }
    const at = (n: number) => expect.closeTo(n, 5)
    await both()
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', 'b.html', { file: 'c.html', to: at(0.7) }, { file: 'c.html', from: at(0.7) }])
    expect(read(dir).audio).toEqual([START.audio[0], { ...START.audio[1], to: at(0.2) }, { ...START.audio[1], start: at(4.7), from: at(0.2) }])
    await expect(page.locator('#tl-selected')).toHaveText('1 Scene and 2 sounds selected')
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await expect(strip(page, 3)).toHaveCount(0)

    await page.getByRole('button', { name: 'Sound follows', exact: true }).click()
    await expect.poll(() => read(dir).soundFollows).toBe(true)
    await both()
    await page.keyboard.press('Alt+BracketLeft')
    await expect.poll(() => read(dir).scenes[2]).toEqual({ file: 'c.html', from: at(0.7) })
    expect(read(dir).audio[1]).toEqual({ ...START.audio[1], start: at(4), from: at(0.2) }) // still heard with the same picture
    await undo(page)
    await expect.poll(() => read(dir)).toEqual({ ...START, soundFollows: true })
  }))

test('no mouse: Shift with [ or ] picks an end, comma and full stop trim it by a Frame, ten with Shift; a held key is one step', () =>
  withFilm(async (page, dir) => {
    await strip(page, 1).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Shift+BracketRight')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('2.00s  +0.00s')
    await expect(page.locator('#tl-selected')).toContainText('End of b.html, 2.00s long')
    await expect.poll(() => onStage(page)).toEqual(['b.html', near(59 / 30)])
    await page.keyboard.press('Shift+Comma')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.67s  -0.33s')
    await expect.poll(() => onStage(page)).toEqual(['b.html', near(49 / 30)])
    for (let i = 0; i < 5; i++) await page.keyboard.down(',')
    await page.keyboard.up(',')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.50s  -0.50s')
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', to: 1.5 })
    await undo(page)
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', to: expect.closeTo(5 / 3, 5) })
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('2.00s  +0.00s')
    await page.keyboard.press('.')
    await expect(page.locator('#files-status')).toContainText('This is where b.html ends')
    await page.keyboard.press('Shift+BracketLeft')
    await page.keyboard.press('Shift+Period')
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', from: expect.closeTo(1 / 3, 5) })
    await expect.poll(() => onStage(page)).toEqual(['b.html', near(1 / 3)])
    await page.keyboard.press('Shift+Comma')
    await expect.poll(() => read(dir)).toEqual(START)
    await page.keyboard.press('Escape')
    await expect(page.locator('#edge-at')).toBeHidden()
  }))

test('Sound follows: the switch is kept in the Project and undone as any edit; on, what is after the edit moves with it', () =>
  withFilm(async (page, dir) => {
    const button = page.getByRole('button', { name: 'Sound follows', exact: true })
    const times = () => [...read(dir).audio.map((a) => a.start), read(dir).markers[0].time]
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await pick(page, 'Sound', 'Sound follows the Scenes')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => read(dir).soundFollows).toBe(true)
    await undo(page)
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(read(dir)).toEqual(START)
    await button.click()
    await expect.poll(() => read(dir).soundFollows).toBe(true)

    await hold(page, 0, 'end', -1)
    await page.mouse.up()
    await expect.poll(times).toEqual([0, near(3.5), near(4)])
    await total(page, 5)
    await undo(page)
    await expect.poll(times).toEqual([0, 4.5, 5]) // the sounds and the Scene, one step
    await total(page, 6)
    await strip(page, 1).click()
    await page.keyboard.press('Delete')
    await expect.poll(times).toEqual([0, 2.5, 3])
    await total(page, 4)
    // Put back, its length is still known.
    await page.getByRole('button', { name: 'Put b.html back in the film' }).click()
    await expect.poll(times).toEqual([0, 4.5, 5])
    await total(page, 6)
    // The Agent turns it off.
    save(dir, { ...read(dir), soundFollows: false })
    await expect(button).toHaveAttribute('aria-pressed', 'false')
  }))

test("an Agent's save during a drag loses neither", () =>
  withFilm(async (page, dir) => {
    await hold(page, 1, 'end', -0.5)
    // A new Scene first, a longer b.html that starts later, and a name.
    writeFileSync(join(dir, 'b.html'), scene(3))
    save(dir, { ...START, name: 'By the Agent', scenes: ['c.html', 'a.html', { file: 'b.html', from: 0.2 }, 'c.html'] })
    await expect(page).toHaveTitle('By the Agent - KapeCut')
    await expect.poll(() => onStage(page)).toEqual(['b.html', near(1.5 - 1 / 30)]) // still the drag's Frame
    await expect(page.locator('#edge-at')).toBeVisible()
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual(['c.html', 'a.html', { file: 'b.html', from: 0.2, to: expect.closeTo(1.5, 1) }, 'c.html'])
    expect(read(dir).name).toBe('By the Agent')
    await expect(page.locator('#strips > div')).toHaveCount(4)
    // The Scene in hand is gone: that is said, and nothing else happens.
    await total(page, 2 + 2 + 1.3 + 2)
    await hold(page, 2, 'start', 0.3)
    save(dir, { ...START, scenes: ['a.html', 'c.html'] })
    await expect(page).toHaveTitle('Trim - KapeCut')
    await page.mouse.up()
    await expect(page.locator('#files-status')).toContainText('Your AI changed b.html while you dragged')
    await expect(page.locator('#strips > div')).toHaveCount(2)
    expect(read(dir).scenes).toEqual(['a.html', 'c.html'])
  }))

test('not while an Export runs, by drag or by key, and it says why', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-cut-out-')), 'out.mp4')
  return withFilm(async (page, dir, app) => {
    await answerSave(out)(app)
    // The Export stops at a Frame of c.html until it is let go on.
    writeFileSync(join(dir, 'c.html'), `${canvas}; window.TOTAL = 2; const gate = new Promise((r) => (window.openGate = r))
      window.renderAt = async (t) => { window.at = t; if (t > 1 && parent.document.getElementById('export-label').textContent === 'Cancel') { window.held = true; await gate } }</script>`)
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => (f.contentWindow as any)?.openGate))).toBe(true)
    await seek(page, 1)
    await page.locator('#export').click()
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => (f.contentWindow as any)?.held)), { timeout: 15_000 }).toBe(true)
    const was = await boxOf(strip(page, 0))
    await hold(page, 0, 'end', -0.5)
    await page.mouse.up()
    await expect(page.locator('#files-status')).toHaveText('Change the Scenes once the Export is done')
    expect(await boxOf(strip(page, 0))).toEqual(was)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.locator('#files-status')).toHaveText('Change the Scenes once the Export is done')
    expect(read(dir)).toEqual(START)
    await page.evaluate(() => document.querySelectorAll('iframe').forEach((f) => (f.contentWindow as any)?.openGate?.()))
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
  })
})
