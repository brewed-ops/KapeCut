import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { native, pick } from './menu'
import { wav } from './wav'

// Snapping (#95): a dragged edge catches on what is within 8 px of it, at any zoom. Two Scenes of 10 s at 30 fps: a cut at
// 10 s, a Part from 3 to 5 s, a beat at 7.01 s (between two Frames), a marker at 13 s and tone.wav, 2 s long, at 0.
const SCENES = {
  'a.html': `window.PARTS = [{ lane: 'type', label: 'headline', from: 3, to: 5 }]; window.EVENTS = [{ name: 'hit', t: 7.01 }]`,
  'b.html': '',
}
function project() {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-snap-'))
  for (const [file, more] of Object.entries(SCENES)) writeFileSync(join(dir, file), `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 10; window.renderAt = () => {}; ${more}</script>`)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Snap', size: { w: 192, h: 108 }, fps: 30, scenes: Object.keys(SCENES), audio: [{ file: 'tone.wav', start: 0, volume: 1 }], markers: [{ time: 13, name: 'the drop' }] }))
  for (const f of ['tone.wav', 'click.wav']) writeFileSync(join(dir, f), wav(2))
  return dir
}
async function withFilm(run: (page: Page, dir: string, app: Awaited<ReturnType<typeof launch>>['app']) => Promise<void>, userData?: string) {
  const dir = project()
  const { app, page } = await launch({ project: dir, userData })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(1)
    await fitted(page)
    await run(page, dir, app)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const fitted = (page: Page) =>
  expect.poll(() => page.locator('#tl-scroll').evaluate((el) => Math.abs(document.getElementById('tl-track')!.getBoundingClientRect().width - (el.clientWidth - 28)))).toBeLessThan(1)
const startOf = (dir: string, i = 0) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio[i]?.start
const line = (page: Page) => page.locator('#snap-at')
const xOf = async (page: Page, t: number) => {
  const track = await boxOf(page.locator('#tl-track'))
  return track.x + (track.width * t) / 20
}
/** Drags the sound so its start would be `px` screen px past Project time `t`, and holds it there. */
async function hold(page: Page, t: number, px: number) {
  const lane = page.locator('#lanes .lane').first()
  await lane.scrollIntoViewIfNeeded()
  const box = await boxOf(lane)
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 30, y)
  await page.mouse.down()
  await page.mouse.move((await xOf(page, t)) + 30 + px, y, { steps: 5 })
}
/** Where the sound lands, let go there. Its start is another one by then: until both the file and the page have that, the old block still stands. */
async function landed(page: Page, dir: string) {
  const was = startOf(dir)
  await page.mouse.up()
  await expect(line(page)).toBeHidden()
  await expect.poll(() => startOf(dir)).not.toBe(was)
  await expect(page.locator('#lanes .lane').first()).toHaveAttribute('aria-valuenow', String(startOf(dir)))
  return startOf(dir) as number
}
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)

test('a dragged sound catches by either end on a cut, the playhead, a Part, a beat, a marker and the film, and a line says which', async () => {
  await withFilm(async (page, dir) => {
    await seek(page, 16)
    for (const [t, label, start, by] of [
      [10, 'Cut', 10, 'start'],
      [16, 'Playhead', 16, 'start'],
      [3, 'Start of headline', 3, 'start'],
      [7.01, 'Beat: hit', 7.01, 'start'],
      [13, 'the drop', 13, 'start'],
      [13, 'the drop', 11, 'end'],
      [5, 'End of headline', 3, 'end'],
      [20, 'End of the film', 18, 'end'],
      [0, 'Start of the film', 0, 'start'],
    ] as const) {
      await hold(page, start, start ? -5 : 5)
      await expect(line(page), label).toBeVisible()
      if (t !== 5) await expect(line(page)).toHaveText(label) // both ends of the sound are as near there: either names it
      const at = await boxOf(line(page))
      if (t !== 5) expect(Math.abs(at.x + at.width / 2 - (await xOf(page, t))), `${label}, ${by}`).toBeLessThan(1.5)
      expect(await landed(page, dir)).toBeCloseTo(start, 9)
    }
    // Past 8 px it is left where the pointer has it, on a Frame.
    await hold(page, 10, 12)
    await expect(line(page)).toBeHidden()
    const free = await landed(page, dir)
    expect(free).toBeGreaterThan(10.1)
    expect(free * 30).toBeCloseTo(Math.round(free * 30), 6)
  })
})

test('the catch is as wide zoomed in as zoomed out', async () => {
  await withFilm(async (page, dir) => {
    for (let zooms = 0; zooms < 2; zooms++) {
      await hold(page, 3, 7)
      await expect(line(page)).toBeVisible()
      expect(await landed(page, dir)).toBe(3)
      await hold(page, 3, 10)
      await expect(line(page)).toBeHidden()
      expect(await landed(page, dir)).toBeGreaterThan(3)
      await hold(page, 1, 0) // off it again, for the next zoom
      await landed(page, dir)
      await seek(page, 2)
      await page.locator('#zoom-in').click()
      await page.locator('#tl-scroll').evaluate((el) => (el.scrollLeft = 0))
    }
  })
})

test('Alt held skips it for one drag; the button and Shift+N turn it off and on, and that is remembered', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'kapecut-snap-user-'))
  const button = (page: Page) => page.getByRole('button', { name: 'Snap', exact: true })
  try {
    await withFilm(async (page, dir, app) => {
      await expect(button(page)).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.down('Alt')
      await hold(page, 10, -5)
      await expect(line(page)).toBeHidden()
      expect(await landed(page, dir)).toBeLessThan(10)
      await page.keyboard.up('Alt')
      await hold(page, 8, 0) // away from there first: a press that moves under 4 px is a click
      await landed(page, dir)
      await hold(page, 10, -5)
      expect(await landed(page, dir)).toBe(10)

      await page.keyboard.press('Shift+N')
      await expect(button(page)).toHaveAttribute('aria-pressed', 'false')
      await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'false') // not N's Note
      await hold(page, 13, -5)
      await expect(line(page)).toBeHidden()
      expect(await landed(page, dir)).toBeLessThan(13)
      await button(page).click()
      await expect(button(page)).toHaveAttribute('aria-pressed', 'true')
      await pick(page, 'Edit', 'Snapping')
      await expect(button(page)).toHaveAttribute('aria-pressed', 'false')
      await expect.poll(async () => (await native(app, 'Edit')).find((i) => i.label === 'Snapping')?.checked).toBe(false)
      await expect.poll(() => JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')).snappingOff).toBe(true)
    }, userData)
    await withFilm(async (page) => {
      await expect(button(page)).toHaveAttribute('aria-pressed', 'false')
      await page.keyboard.press('Shift+N')
      await expect(button(page)).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))).not.toHaveProperty('snappingOff')
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('a sound dropped from the Library catches too, but never on the end of the film', async () => {
  await withFilm(async (page, dir) => {
    const drag = async (t: number, px: number, types: string[], altKey = false) => {
      const strips = await boxOf(page.locator('#strips'))
      await page.evaluate(({ x, y, types, altKey }) => {
        const w = window as unknown as { dt?: DataTransfer }
        const item = document.querySelector('#file-list li[data-file="click.wav"]')!
        if (!w.dt) item.dispatchEvent(new DragEvent('dragstart', { dataTransfer: (w.dt = new DataTransfer()), bubbles: true }))
        for (const type of types) document.getElementById('tl-scroll')!.dispatchEvent(new DragEvent(type, { dataTransfer: w.dt, bubbles: true, cancelable: true, clientX: x, clientY: y, altKey }))
        if (types.includes('drop')) delete w.dt
      }, { x: (await xOf(page, t)) + px, y: strips.y + 5, types, altKey })
    }
    await drag(10, 6, ['dragenter', 'dragover'])
    await expect(line(page)).toHaveText('Cut')
    await drag(10, 6, ['dragover'], true)
    await expect(line(page)).toBeHidden()
    await drag(10, 6, ['dragover', 'drop'])
    await expect(line(page)).toBeHidden()
    await expect(page.locator('#drop-at')).toBeHidden()
    await expect.poll(() => startOf(dir, 1)).toBe(10)
    await drag(20, -3, ['dragenter', 'dragover', 'drop'])
    await expect.poll(() => startOf(dir, 2)).toBeGreaterThan(19)
    expect(startOf(dir, 2)).toBeLessThan(20)
  })
})

test('a Note drawn over a span catches by both ends, to the Frame', async () => {
  await withFilm(async (page) => {
    const y = (await boxOf(page.locator('#strips'))).y + 5
    const span = async (from: number, a: number, to: number, b: number) => {
      await page.keyboard.press('n')
      await page.mouse.move((await xOf(page, from)) + a, y)
      await page.mouse.down()
      await page.mouse.move((await xOf(page, to)) + b, y, { steps: 5 })
    }
    await span(3, -5, 10, 6)
    await expect(line(page)).toHaveText('Cut')
    await expect(page.locator('#frame-no')).toHaveText('F 299') // the last Frame it covers, before the cut
    await page.mouse.up()
    await expect(line(page)).toBeHidden()
    await expect(page.locator('#note-pop-title')).toContainText('a.html · 3.00s · span 3.00-10.00s')
    await page.locator('#note-cancel').click()
    // Leftwards, from the marker to the cut.
    await span(13, 4, 10, -6)
    await expect(page.locator('#frame-no')).toHaveText('F 300')
    await page.mouse.up()
    await expect(page.locator('#note-pop-title')).toContainText('span 10.00-13.00s')
    await page.locator('#note-cancel').click()
    // Escape mid-drag takes the line along.
    await span(3, -5, 10, 6)
    await page.keyboard.press('Escape')
    await expect(line(page)).toBeHidden()
    await page.mouse.up()
    await expect(page.locator('#note-pop')).toBeHidden()
  })
})
