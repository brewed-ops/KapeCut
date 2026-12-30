import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { native } from './menu'
import { pngPixel } from './scene-pixel'

// Points over time for a Part (#106). The square is 100 px, drawn round its middle with its turn and opacity; plain gives neither.
const PAGE = `<canvas id="c" width="1600" height="900"></canvas><script src="kc-parts.js"></script><script>
  const c = document.getElementById('c')
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  Object.assign(c, { width: 1600 * k, height: 900 * k })
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k)
  window.TOTAL = 3
  window.renderAt = kcParts([
    { id: 'square', lane: 'layout', label: 'square', from: 0, to: 3, x: 100, y: 100, w: 100, h: 100, turn: 0, opacity: 1, color: '#00cc00' },
    { id: 'plain', lane: 'layout', label: 'plain', from: 0, x: 1300, y: 700, w: 100, h: 100, color: '#cc0000' },
  ], (t, { square: s, plain }) => {
    g.fillStyle = '#203040'; g.fillRect(0, 0, 1600, 900)
    g.fillStyle = plain.color; g.fillRect(plain.x, plain.y, plain.w, plain.h)
    if (!s.on) return
    g.save(); g.globalAlpha = s.opacity; g.translate(s.x + s.w / 2, s.y + s.h / 2); g.rotate(s.turn * Math.PI / 180)
    g.fillStyle = s.color; g.fillRect(-s.w / 2, -s.h / 2, s.w, s.h); g.restore()
  })
</script>`
const GREEN = [0, 204, 0]
type Run = (page: Page, dir: string, app: ElectronApplication) => Promise<void>
async function withFilm(run: Run, { scenes = ['a.html'], edits, onLaunch }: { scenes?: unknown[]; edits?: object; onLaunch?: (app: ElectronApplication) => unknown } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-moving-'))
  writeFileSync(join(dir, 'a.html'), PAGE)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Moving', size: { w: 1600, h: 900 }, fps: 30, scenes }))
  if (edits) writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { square: edits } } }))
  const { app, page } = await launch({ project: dir, onLaunch })
  try {
    await run(page, dir, app)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const square = (dir: string) => (existsSync(join(dir, 'edits.json')) ? JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8')).scenes['a.html']?.square : undefined)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const clip = (page: Page) => page.locator('#part-lanes button', { hasText: 'square' }).first()
const dots = (page: Page) => page.locator('#part-lanes .point')
const spots = (page: Page) => page.locator('#part-stage .dot')
const kind = (page: Page, name: string) => page.locator('#part-controls .kinds').getByRole('button', { name, exact: true })
const control = (page: Page, name: string) => page.locator('#part-controls').getByLabel(name, { exact: true })
const undoName = async (app: ElectronApplication) => (await native(app, 'Edit'))[0].label
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => Array.from(document.querySelector<HTMLIFrameElement>('iframe.current')!.contentDocument!.querySelector('canvas')!.getContext('2d')!.getImageData(x, y, 1, 1).data.slice(0, 3)), [x, y])
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const s = await boxOf(page.locator('#stage'))
  const at = ([x, y]: [number, number]) => [s.x + (x * s.width) / 1600, s.y + (y * s.width) / 1600] as const
  await page.mouse.move(...at(from))
  await page.mouse.down()
  await page.mouse.move(...at(to), { steps: 6 })
}
/** Drags a dot of the clip by seconds of film; the button stays down. */
async function dragDot(page: Page, n: number, by: number) {
  const [dot, track] = [await boxOf(dots(page).nth(n)), await boxOf(page.locator('#tl-track'))]
  const film = await page.locator('#strips > *').evaluateAll((els) => els.length) // Strips of 3 s, unless the test says how long it is
  const [x, y] = [dot.x + dot.width / 2, dot.y + dot.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + (by * track.width) / (3 * film), y, { steps: 6 })
}
const MOVING = { x: { points: [[0, 100, 'smooth'], [2, 900, 'even']] }, y: { points: [[0, 100, 'smooth'], [2, 100, 'even']] } }

test('a point is put at the playhead, a drag on the Stage makes the next one, and the Part goes from one to the other', () =>
  withFilm(async (page, dir, app) => {
    await page.locator('#snap').click()
    await clip(page).click()
    await expect(kind(page, 'Place')).toHaveAttribute('aria-pressed', 'false')
    await kind(page, 'Place').click()
    await expect.poll(() => square(dir)).toEqual({ x: { points: [[0, 100, 'smooth']] }, y: { points: [[0, 100, 'smooth']] } })
    await expect(kind(page, 'Place')).toHaveAttribute('aria-pressed', 'true')
    await expect(dots(page)).toHaveCount(1)
    await seek(page, 2)
    await expect(kind(page, 'Place')).toHaveAttribute('aria-pressed', 'false')
    await drag(page, [150, 150], [950, 550])
    await expect.poll(() => pixel(page, 950, 550)).toEqual(GREEN) // the picture follows
    await page.mouse.up()
    await expect.poll(() => square(dir)).toEqual({ x: { points: [[0, 100, 'smooth'], [2, 900, 'smooth']] }, y: { points: [[0, 100, 'smooth'], [2, 500, 'smooth']] } })
    await expect(dots(page)).toHaveCount(2)
    await expect(page.locator('#part-stage .path')).toBeVisible()
    await expect(spots(page)).toHaveCount(2)
    await seek(page, 1)
    expect(await pixel(page, 550, 350)).toEqual(GREEN) // half way at half time
    expect(await pixel(page, 150, 150)).not.toEqual(GREEN)
    // Each was one step.
    await undo(page)
    await expect.poll(() => square(dir)?.x.points.length).toBe(1)
    await expect(page.locator('#part-stage .path polyline').last()).toHaveAttribute('points', /^150.0,150.0( 150.0,150.0)*$/)
    await expect.poll(() => undoName(app)).toBe('Undo Add point')
    await undo(page)
    await expect.poll(() => square(dir)).toBeUndefined()
    await expect(dots(page)).toHaveCount(0)
    await expect(page.locator('#part-stage .path')).toBeHidden()
  }))

test('a point is moved in place by its dot on the Stage, whatever is on screen; a click goes to it', () =>
  withFilm(async (page, dir, app) => {
    await page.locator('#snap').click()
    await clip(page).click()
    await seek(page, 1)
    await drag(page, [950, 150], [950, 550])
    await expect(page.locator('#part-stage .tag .name')).toHaveText('900, 500')
    await expect.poll(() => pixel(page, 550, 350)).toEqual(GREEN) // on the way there now
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect.poll(() => pixel(page, 550, 150)).toEqual(GREEN)
    expect(square(dir)).toEqual(MOVING)
    await drag(page, [950, 150], [950, 550])
    await page.mouse.up()
    await expect.poll(() => square(dir).y).toEqual({ points: [[0, 100, 'smooth'], [2, 500, 'even']] })
    await expect.poll(() => undoName(app)).toBe('Undo Move point')
    await spots(page).last().click()
    await expect(page.locator('#frame-no')).toHaveText('F 60')
    await expect(spots(page).last()).toHaveClass(/here/)
    // The dot is in the middle of the Part now, which takes the press: a double click there is not one on a dot.
    await expect(spots(page).last()).toHaveCSS('pointer-events', 'none')
  }, { edits: MOVING }))

test('on the Timeline a dot moves in time with a readout, by keys too, and is taken out', () =>
  withFilm(async (page, dir, app) => {
    await page.locator('#snap').click()
    await dragDot(page, 1, -1)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('1.00s  -1.00s')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(square(dir)).toEqual(MOVING) // unchanged
    await dragDot(page, 1, -1)
    await page.mouse.up()
    await expect.poll(() => square(dir).x.points[1]).toEqual([1, 900, 'even'])
    expect(square(dir).y.points[1]).toEqual([1, 100, 'even'])
    await undo(page)
    await expect.poll(() => square(dir)).toEqual(MOVING)
    // Not past the one beside it. The clip is drawn anew after the file: until then its dot is at 1 s.
    const [bar, last] = [await boxOf(clip(page)), dots(page).nth(1)]
    await expect.poll(async () => (await boxOf(last)).x).toBeGreaterThan(bar.x + bar.width / 2)
    await dragDot(page, 1, -2.9)
    await page.mouse.up()
    await expect.poll(() => square(dir).x.points[1][0]).toBeCloseTo(1 / 30, 4)
    await undo(page)
    await expect.poll(() => square(dir)).toEqual(MOVING)

    await dots(page).nth(1).click()
    await expect(page.locator('#frame-no')).toHaveText('F 60')
    await expect(clip(page)).toHaveClass(/picked/)
    await expect(dots(page).nth(1)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => square(dir).x.points[1][0]).toBeCloseTo(2 + 2 / 30, 4)
    await expect(dots(page).nth(1)).toBeFocused()
    await page.keyboard.press('Delete')
    await expect.poll(() => square(dir).x).toEqual({ points: [[0, 100, 'smooth']] })
    await expect.poll(() => undoName(app)).toBe('Undo Remove point')
    await dots(page).first().dblclick()
    await expect(dots(page)).toHaveCount(0)
    await expect.poll(() => square(dir)).toBeUndefined() // the Scene's own place again
    // The same by its switch and by key: the last one goes too.
    for (const out of [() => kind(page, 'Place').click(), () => page.keyboard.press('Shift+K')]) {
      await kind(page, 'Place').click()
      await expect(dots(page)).toHaveCount(1)
      await out()
      await expect(dots(page)).toHaveCount(0)
      await expect.poll(() => square(dir)).toBeUndefined()
    }
  }, { edits: MOVING }))

test('size, turn and opacity have points of their own; easing is chosen for the point here; a typed number is for this moment', () =>
  withFilm(async (page, dir, app) => {
    await clip(page).click()
    for (const name of ['Turn', 'Opacity', 'Size']) await kind(page, name).click()
    await seek(page, 2)
    await control(page, 'Turn').fill('90')
    await page.keyboard.press('Enter')
    await expect.poll(() => square(dir)?.turn).toEqual({ points: [[0, 0, 'smooth'], [2, 90, 'smooth']] })
    await control(page, 'Opacity').fill('0')
    await page.keyboard.press('Enter')
    await expect.poll(() => square(dir).opacity).toEqual({ points: [[0, 1, 'smooth'], [2, 0, 'smooth']] })
    await control(page, 'Width').fill('300')
    await page.keyboard.press('Enter')
    await expect.poll(() => square(dir).w).toEqual({ points: [[0, 100, 'smooth'], [2, 300, 'smooth']] })
    await page.locator('#part-controls select').selectOption('even')
    await expect.poll(() => square(dir).turn.points[1]).toEqual([2, 90, 'even'])
    await expect.poll(() => undoName(app)).toBe('Undo Change easing of point')
    await seek(page, 1)
    await expect(control(page, 'Turn')).toHaveValue('45')
    await expect(control(page, 'Opacity')).toHaveValue('50')
    await expect(control(page, 'Width')).toHaveValue('200')
    await expect(page.locator('#part-stage .path')).toBeHidden() // it stays in its place
    // A Part whose Scene gives neither has no control for them.
    await page.locator('#part-lanes button', { hasText: 'plain' }).click()
    await expect(kind(page, 'Place')).toBeVisible()
    await expect(kind(page, 'Turn')).toHaveCount(0)
    await expect(control(page, 'Opacity')).toHaveCount(0)
  }))

test('points go with their Part when it moves, and stay on their moment when its start is trimmed', () =>
  withFilm(async (page, dir) => {
    await page.locator('#snap').click()
    const second = (await boxOf(clip(page))).width / 3
    /** From px into the clip as it is now: it changes rows as it starts later. */
    const pull = async (into: number, by: number) => {
      const c = await boxOf(clip(page))
      await page.mouse.move(c.x + into, c.y + 5)
      await page.mouse.down()
      await page.mouse.move(c.x + into + by * second, c.y + 5, { steps: 6 })
      await page.mouse.up()
    }
    await pull(2, 0.5)
    await expect.poll(() => square(dir).from).toBeCloseTo(0.5, 4)
    expect(square(dir).x.points).toEqual([[-0.5, 100, 'smooth'], [1.5, 900, 'even']])
    await seek(page, 1)
    await expect.poll(() => pixel(page, 550, 150)).toEqual(GREEN) // as before the trim
    await expect(dots(page)).toHaveCount(1) // the other is trimmed off, and comes back with the start
    await pull(0.7 * second, 0.5)
    await expect.poll(() => square(dir).from).toBeCloseTo(1, 4)
    expect(square(dir).x.points).toEqual([[-0.5, 100, 'smooth'], [1.5, 900, 'even']])
    await seek(page, 1.5)
    await expect.poll(() => pixel(page, 550, 150)).toEqual(GREEN)
  }, { edits: MOVING }))

test('a Strip that is split, sped up or held shows its own moments of the path', () =>
  withFilm(async (page) => {
    // 0 to 1 at twice the speed, 1 to 3 as it is, then a second of the moment 0.5.
    await expect(page.locator('#part-lanes button', { hasText: 'square' })).toHaveCount(3)
    expect(await page.locator('#part-lanes button', { hasText: 'square' }).evaluateAll((els) => els.map((el) => el.querySelectorAll('.point').length))).toEqual([1, 1, 0])
    for (const [t, x] of [[0.25, 350], [1, 750], [3, 350]]) {
      await seek(page, t)
      await expect.poll(() => pixel(page, x, 150), `at ${t}`).toEqual(GREEN)
    }
  }, { edits: MOVING, scenes: [{ file: 'a.html', to: 1, speed: 2 }, { file: 'a.html', from: 1 }, { file: 'a.html', hold: 0.5, length: 1 }] }))

test('the Export has the Part where the Stage has it, and no path, in it or in a picture for the Agent', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-moving-out-')), 'out.mp4')
  await withFilm(async (page, dir) => {
    await clip(page).click()
    await seek(page, 1)
    await expect(page.locator('#part-stage .path')).toBeVisible()
    const drawn = () => page.evaluate(() => {
      const c = document.querySelector<HTMLIFrameElement>('iframe.current')!.contentDocument!.querySelector('canvas')!
      return c.toDataURL()
    })
    const withPath = await drawn()
    await page.keyboard.press('Escape')
    await expect(page.locator('#part-stage .path')).toBeHidden()
    expect(await drawn()).toBe(withPath)
    await clip(page).click()
    await seek(page, 1)
    // A Note's picture, with the path on the Stage
    await page.keyboard.press('n')
    const s = await boxOf(page.locator('#stage'))
    await page.mouse.click(s.x + s.width * 0.8, s.y + s.height * 0.3)
    await page.locator('#note-pop textarea').fill('here')
    await page.keyboard.press('Enter')
    const near = (px: number[] | null, want: number[]) => !!px && px.slice(-3).every((v, i) => Math.abs(v - want[i]) < 14)
    const read = (file: string, x: number, y: number) => pngPixel(page, file, x, y).catch(() => null)
    await expect.poll(async () => near(await read('notes/note-1.png', 800, 150), [32, 48, 64])).toBe(true) // the line goes by there
    expect(near(await read('notes/note-1.png', 550, 150), GREEN)).toBe(true)

    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const png = join(dir, 'frame.png') // at 1080p: 1.2 times the Design size
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', out, '-vf', 'select=eq(n\\,30)', '-frames:v', '1', png], { timeout: 30_000 })
    expect(near(await read('frame.png', 660, 180), GREEN)).toBe(true)
    expect(near(await read('frame.png', 960, 180), [32, 48, 64])).toBe(true)
  }, { edits: MOVING, onLaunch: answerSave(out) })
})

test('by key a point is put here and taken out; one the Agent changes is said, and one click puts the path back', () =>
  withFilm(async (page, dir) => {
    await clip(page).click()
    await seek(page, 1)
    await page.keyboard.press('Shift+K')
    await expect.poll(() => square(dir)?.x.points.length).toBe(3)
    expect(square(dir).x.points[1]).toEqual([1, 500, 'even'])
    await page.keyboard.press('Shift+K')
    await expect.poll(() => square(dir)).toEqual(MOVING)
    execFileSync('node', ['skills/kapecut/change-hand-edit.mjs', dir, 'a.html', 'square', 'x', '60'], { timeout: 20_000 })
    await expect(page.locator('#hand-lost')).toBeVisible()
    await expect(page.locator('#hand-lost')).toContainText('square in a.html (place)')
    await expect.poll(() => pixel(page, 110, 150)).toEqual(GREEN)
    await page.getByRole('button', { name: 'Put mine back' }).click()
    await expect.poll(() => square(dir)).toEqual(MOVING)
    await expect.poll(() => pixel(page, 550, 150)).toEqual(GREEN)
  }, { edits: MOVING }))

test('a clip too small for a point beside its ends is still taken by its middle', () =>
  withFilm(async (page, dir) => {
    await page.locator('#snap').click()
    const at = await boxOf(clip(page))
    expect(at.width).toBeLessThan(38)
    await expect(dots(page)).toHaveCount(1)
    await page.mouse.move(at.x + at.width / 2, at.y + at.height - 5)
    await page.mouse.down()
    await page.mouse.move(at.x + at.width / 2 + 60, at.y + at.height - 5, { steps: 5 })
    await page.mouse.up()
    await expect.poll(() => square(dir)?.from).toBeGreaterThan(1.05)
    expect(square(dir).to - square(dir).from).toBeCloseTo(0.1, 3)
    expect(square(dir).x.points).toEqual([[0.05, 300, 'smooth']])
  }, { edits: { from: 1, to: 1.1, x: { points: [[0.05, 300, 'smooth']] }, y: { points: [[0.05, 100, 'smooth']] } } }))

test('a point dragged while the Agent takes its Part out is not saved, and that is said', () =>
  withFilm(async (page, dir) => {
    await page.locator('#snap').click()
    await dragDot(page, 1, -1)
    writeFileSync(join(dir, 'a.html'), PAGE.replace("id: 'square'", "id: 'other'").replace('{ square: s,', '{ other: s,'))
    await expect.poll(() => page.evaluate(() => (document.querySelector<HTMLIFrameElement>('iframe.current')?.contentWindow as any)?.PARTS?.[0]?.id).catch(() => null)).toBe('other')
    await page.mouse.up()
    await expect(page.locator('#files-status')).toContainText('Your AI took this Part out meanwhile, so its point was not moved')
    expect(square(dir)).toEqual(MOVING)
  }, { edits: MOVING }))
