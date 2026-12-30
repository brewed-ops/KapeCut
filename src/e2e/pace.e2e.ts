import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { item, open, pick } from './menu'
import { wav } from './wav'

// Speed, hold and turning a Scene off (#98). Three Scenes of 2 s at 30 fps, so the film is 6 s. Each keeps every Scene time it drew.
const PARTS = `window.PARTS = [{ lane: 'type', label: 'word', from: 1, to: 1.5 }]; window.EVENTS = [{ name: 'hit', t: 1 }]`
const scene = (more = '') => `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 2; ${more}
  window.all = []; window.renderAt = (t) => { window.at = t; window.all.push(t) }</script>`
const START = { name: 'Pace', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', 'b.html', 'c.html'] as unknown[], audio: [{ file: 'x.wav', start: 4.5, volume: 1 }], markers: [{ id: 'm1', time: 5, name: 'end' }] }
const read = (dir: string): typeof START => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const strip = (page: Page, i: number) => page.locator('#strips > div').nth(i)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
const onStage = (page: Page) => page.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('iframe.current')!; return [f.dataset.scene, Number((f.contentWindow as any).at.toFixed(3))] })
const total = (page: Page, s: number) => expect(page.locator('#total')).toHaveText(`/ ${(s - 1 / 30).toFixed(2)}s`)
const near = (n: number) => expect.closeTo(n, 1)
const says = (page: Page, text: string) => expect(page.locator('#files-status')).toContainText(text)
/** Takes an end of Strip i, F held or not, and holds it `s` seconds from where it was, catching on nothing. */
async function hold(page: Page, i: number, edge: 'start' | 'end', s: number, key?: string) {
  const [b, track] = [await boxOf(strip(page, i)), await boxOf(page.locator('#tl-track'))]
  const film = parseFloat((await page.locator('#total').textContent())!.slice(2)) + 1 / 30
  const [x, y] = [edge === 'start' ? b.x + 3 : b.x + b.width - 3, b.y + b.height / 2]
  await page.mouse.move(x, y)
  if (key) await page.keyboard.down(key)
  await page.mouse.down()
  if (key) await page.keyboard.up(key) // the drag keeps what it began as
  await page.keyboard.down('Alt')
  await page.mouse.move(x + (track.width / film) * s, y, { steps: 6 })
  await page.keyboard.up('Alt')
}
async function withFilm(run: (page: Page, dir: string) => Promise<void>, more: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-pace-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...START, ...more }))
  for (const s of 'abc') writeFileSync(join(dir, `${s}.html`), scene(s === 'b' ? PARTS : ''))
  writeFileSync(join(dir, 'x.wav'), wav(0.4))
  const { app, page } = await launch({ project: dir })
  try {
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(1)
    await run(page, dir)
  } finally {
    await app.close()
  }
}

test('F held, the ends say that a drag changes the speed; the drag shows it with the length, and is one step', () =>
  withFilm(async (page, dir) => {
    const b = await boxOf(strip(page, 1))
    await page.mouse.move(b.x + b.width - 3, b.y + 9)
    await expect(page.locator('#edge-at')).toBeHidden()
    await page.keyboard.down('f')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('Drag to change speed, 1x now')
    await page.keyboard.up('f')
    await expect(page.locator('#edge-at')).toBeHidden()

    await seek(page, 3)
    await hold(page, 1, 'end', -1, 'f')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('2x  1.00s  -1.00s')
    expect(read(dir)).toEqual(START)
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', { file: 'b.html', speed: 2 }, 'c.html'])
    await total(page, 5)
    await expect(strip(page, 1).locator('.mark')).toHaveText('2x')
    await expect.poll(() => onStage(page)).toEqual(['b.html', 1]) // what was on screen is still
    await expect(page.locator('#frame-no')).toHaveText('F 75')
    expect(read(dir)).toMatchObject({ audio: START.audio, markers: START.markers })

    // Its Part and its beat, at 1 s of the Scene, are where that shows now.
    await expect(page.locator('#part-lanes button')).toHaveAttribute('title', /^word, 2\.50s to 2\.75s/)
    expect(await page.locator('#moves i').evaluateAll((els) => els.map((el) => (el as HTMLElement).title))).toEqual(['word, 2.50s', 'hit, 2.50s'])

    // As fast as it goes, and as slow, from the other end.
    await hold(page, 1, 'end', -2, 'f')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('4x  0.50s  -0.50s')
    await expect(strip(page, 1)).toHaveClass(/stop/)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await hold(page, 1, 'start', -9, 'f')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('0.25x  8.00s  +7.00s')
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', speed: 0.25 })
    await total(page, 12)
    await undo(page)
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', speed: 2 })
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await total(page, 6)
    // Without the key it is a trim, as ever.
    await hold(page, 1, 'end', -1)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.00s  -1.00s')
    await page.keyboard.press('Escape')
    await page.mouse.up()
  }))

test('a speed is typed: a picked Scene shows a button for it, the menu and Shift+F ask too, for many at once', () =>
  withFilm(async (page, dir) => {
    const pop = page.locator('#speed-pop')
    const field = pop.getByRole('spinbutton', { name: 'Speed' })
    await expect(page.locator('#strips .speed:visible')).toHaveCount(0)
    await strip(page, 1).click({ position: { x: 40, y: 8 } })
    await strip(page, 1).locator('.speed').click()
    await expect(pop).toContainText('Speed of b.html')
    await expect(field).toHaveValue('1')
    await expect(field).toBeFocused()
    await field.fill('9')
    await expect(pop).toContainText('From 0.25 to 4')
    await field.press('Enter')
    await expect(pop).toBeVisible()
    await field.fill('1.6')
    await expect(pop).toContainText('1.27s long')
    await field.press('Enter')
    await expect(pop).toBeHidden()
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', speed: 1.6 })
    await expect(strip(page, 1).locator('.speed')).toHaveText('1.6x')
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)

    // Escape sets nothing. A common speed is one press, and the window stays to try another.
    await pick(page, 'Scene', 'Speed...')
    await field.fill('3')
    await field.press('Escape')
    await expect(pop).toBeHidden()
    expect(read(dir)).toEqual(START)
    await page.keyboard.press('Shift+F')
    await pop.getByRole('button', { name: '0.5x' }).click()
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', speed: 0.5 })
    await expect(field).toHaveValue('0.5')
    await pop.getByRole('button', { name: '1x', exact: true }).click()
    await expect.poll(() => read(dir)).toEqual(START)
    await field.press('Escape')

    await strip(page, 0).click({ position: { x: 40, y: 8 } })
    await strip(page, 2).click({ position: { x: 40, y: 8 }, modifiers: ['ControlOrMeta'] })
    await page.keyboard.press('Shift+F')
    await expect(pop).toContainText('Speed of 2 Scenes')
    await field.fill('4')
    await page.mouse.click(700, 200) // a press outside keeps what was typed
    await expect.poll(() => read(dir).scenes).toEqual([{ file: 'a.html', speed: 4 }, 'b.html', { file: 'c.html', speed: 4 }])
    await total(page, 3)
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
  }))

test('a hold goes in at the playhead, is picked, and gets longer by its end; one step each', () =>
  withFilm(async (page, dir) => {
    await seek(page, 2.5)
    await page.keyboard.press('h')
    const first = { file: 'b.html', to: 0.5 }
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', first, { file: 'b.html', hold: 0.5, length: 1 }, { file: 'b.html', from: 0.5 }, 'c.html'])
    await total(page, 7)
    await expect(strip(page, 2)).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => onStage(page)).toEqual(['b.html', 0.5]) // the same picture
    await page.keyboard.press('h')
    await says(page, 'This is a hold already')
    await page.keyboard.press('Shift+F')
    await says(page, 'A hold shows one moment')

    // F changes nothing about a hold, and its end says so.
    const box = await boxOf(strip(page, 2))
    await page.mouse.move(box.x + box.width - 3, box.y + 9)
    await page.keyboard.down('f')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('A hold has no speed: drag for its length')
    await page.keyboard.up('f')
    await hold(page, 2, 'end', 0.5, 'f')
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.50s  +0.50s')
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes[2]).toEqual({ file: 'b.html', hold: 0.5, length: 1.5 })
    await undo(page)
    await expect.poll(() => read(dir).scenes[2]).toEqual({ file: 'b.html', hold: 0.5, length: 1 })
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)

    // On the first Frame of a Scene it goes before it.
    await total(page, 6)
    await seek(page, 2)
    await pick(page, 'Scene', 'Hold the picture at the playhead')
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', { file: 'b.html', hold: 0, length: 1 }, 'b.html', 'c.html'])
  }))

test('turned off, a Scene is a dimmed tab that takes no time, with a button beside it that turns it on again', () =>
  withFilm(async (page, dir) => {
    await seek(page, 3)
    await page.keyboard.press('v')
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', { file: 'b.html', off: true }, 'c.html'])
    await total(page, 4)
    await expect.poll(() => onStage(page)).toEqual(['c.html', 0])
    await expect(strip(page, 1)).toHaveClass(/off/)
    const button = page.locator('#turn-on')
    await expect(button).toHaveText('Turn on b.html')
    await page.keyboard.press('Escape')
    await expect(button).toBeHidden()
    await strip(page, 1).click()
    await open(page, 'Scene')
    await expect(item(page, 'Turn Scene on')).toBeVisible()
    await page.keyboard.press('Escape')
    await button.click()
    await expect.poll(() => read(dir)).toEqual(START)
    await expect.poll(() => onStage(page)).toEqual(['b.html', 0]) // it shows what came back
    await expect(button).toBeHidden()
    await undo(page)
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', off: true })
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await expect(strip(page, 1)).not.toHaveClass(/off/)

    // Two at once; from the Scenes grid; by keyboard alone; never all of them.
    await strip(page, 0).click({ position: { x: 40, y: 8 } })
    await strip(page, 1).click({ position: { x: 40, y: 8 }, modifiers: ['Shift'] })
    await page.keyboard.press('v')
    await total(page, 2)
    await expect(button).toHaveText('Turn 2 Scenes on')
    await page.locator('#scene-list').getByRole('button', { name: 'Turn on a.html' }).click()
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', { file: 'b.html', off: true }, 'c.html'])
    await total(page, 4)
    await strip(page, 1).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('v')
    await expect.poll(() => read(dir)).toEqual(START)
    await total(page, 6)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Escape')
    for (const i of [0, 1, 2]) await strip(page, i).click({ position: { x: 40, y: 8 }, modifiers: i ? ['ControlOrMeta'] : [] })
    await page.keyboard.press('v')
    await says(page, 'A film needs at least one Scene that is on')
    expect(read(dir)).toEqual(START)
    // Nor taking out the last one that is on.
    await strip(page, 0).click({ position: { x: 40, y: 8 } })
    await strip(page, 1).click({ position: { x: 40, y: 8 }, modifiers: ['Shift'] })
    await page.keyboard.press('v')
    await total(page, 2)
    await strip(page, 2).click({ position: { x: 40, y: 8 } })
    await page.keyboard.press('Delete')
    await says(page, 'A film needs at least one Scene that is on')
  }))

test('with Sound follows on, sounds and markers after it go along with a speed, a hold and a Scene turned off', () =>
  withFilm(async (page, dir) => {
    const times = () => [read(dir).audio[0].start, read(dir).markers[0].time]
    await hold(page, 1, 'end', -1, 'f')
    await page.mouse.up()
    await expect.poll(times).toEqual([near(3.5), near(4)])
    await total(page, 5)
    await seek(page, 1)
    await page.keyboard.press('h')
    await expect.poll(times).toEqual([near(4.5), near(5)])
    await total(page, 6)
    await seek(page, 0.5)
    await page.keyboard.press('Escape')
    await page.keyboard.press('v')
    await expect.poll(times).toEqual([near(3.5), near(4)])
    for (const at of [[4.5, 5], [3.5, 4], [4.5, 5]]) {
      await undo(page)
      await expect.poll(times).toEqual(at.map(near))
    }
    expect(read(dir)).toEqual({ ...START, soundFollows: true })
  }, { soundFollows: true }))

test('at 0.25x and 4x the Stage plays every moment between two Frames, evenly, and never jumps back or past the end', () =>
  withFilm(async (page) => {
    for (const [file, from, seconds, speed] of [['a.html', 0, 8, 0.25], ['b.html', 8, 0.5, 4]] as const) {
      await seek(page, from)
      const { drawn, took } = await page.evaluate(async ([file, seconds]) => {
        const w = document.querySelector<HTMLIFrameElement>(`iframe[data-scene="${file}"]`)!.contentWindow as any
        const pictures: [number, number][] = []
        w.renderAt = (t: number) => void pictures.push([performance.now(), t])
        document.getElementById('play')!.click()
        await new Promise((r) => setTimeout(r, Math.min(seconds, 1.5) * 1000 - 50))
        document.getElementById('play')!.click()
        return { drawn: pictures.map(([, t]) => t), took: pictures.map(([at]) => at) }
      }, [file, seconds] as const)
      const played = drawn.slice(1, -1)
      expect(played.length).toBeGreaterThan(5)
      expect(played.every((t, i) => !i || t > played[i - 1])).toBe(true) // each picture is a new one
      expect(played.at(-1)!).toBeLessThan(2)
      // As much of the Scene goes by as the clock says. A busy computer may be late with a picture now and then, not with one in ten.
      const off = played.map((t, i) => t / speed - took[i + 1] / 1000)
      const usual = [...off].sort((a, b) => a - b)[off.length >> 1]
      expect(off.filter((o) => Math.abs(o - usual) > 0.05).length).toBeLessThanOrEqual(off.length / 10)
    }
  }, { scenes: [{ file: 'a.html', speed: 0.25 }, { file: 'b.html', speed: 4 }, 'c.html'] }))

test('a typed speed is kept for its Scene when the next press picks a sound', () =>
  withFilm(async (page, dir) => {
    await strip(page, 1).click({ position: { x: 40, y: 8 } })
    await page.keyboard.press('Shift+F')
    await page.locator('#speed-pop').getByRole('spinbutton', { name: 'Speed' }).fill('2')
    await page.locator('#lanes .lane').first().click()
    await expect(page.locator('#speed-pop')).toBeHidden()
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', { file: 'b.html', speed: 2 }, 'c.html'])
    await expect(page.locator('#tl-selected')).toHaveText('1 sound selected')
  }))
