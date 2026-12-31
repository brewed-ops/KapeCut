import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// A clip is carried along the Timeline to another place. The sums are in timeline/strip-place.test.ts, the life of a drag in drag.test.ts.

const SCENES = ['a.html', 'b.html', 'c.html', 'd.html']
async function withFilm(run: (page: Page, dir: string) => Promise<void>, scenes: unknown[] = SCENES) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-carry-'))
  for (const f of SCENES) writeFileSync(join(dir, f), '<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 2; window.renderAt = () => {}</script>')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Carry', size: { w: 192, h: 108 }, fps: 30, scenes }))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).scenes
const boxes = (page: Page) => page.locator('#strips > div').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))
const names = (page: Page) => page.locator('#strips > div').evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.file))
const goTo = (page: Page, t: number) => page.locator('#scrub').evaluate((el, t) => (Object.assign(el, { step: 'any', value: String(t) }), void el.dispatchEvent(new Event('input'))), t)

test('a carried clip follows the pointer, the others open a gap of its length, and let go it is there, one step of Undo', () =>
  withFilm(async (page, dir) => {
    await goTo(page, 5) // in the third
    const was = await boxes(page)
    const y = was[0].y + was[0].height / 2
    await page.mouse.move(was[0].x + 40, y)
    await page.mouse.down()
    await page.mouse.move(was[0].x + 60, y, { steps: 3 })
    await page.mouse.move(was[2].x + 40, y, { steps: 8 })
    const by = was[2].x - was[0].x
    await expect.poll(async () => Math.round((await boxes(page))[0].x - was[0].x)).toBe(Math.round(by))
    await expect.poll(async () => (await boxes(page)).map((b, i) => Math.round((b.x - was[i].x) / was[0].width))).toEqual([2, -1, -1, 0])
    const gap = (await page.locator('#strip-gap').boundingBox())!
    expect(Math.abs(gap.x - was[2].x)).toBeLessThan(2)
    expect(Math.abs(gap.width - was[0].width)).toBeLessThan(2)
    await expect(page.locator('#edge-at')).toHaveText('Place 3 of 4')
    expect(read(dir)).toEqual(SCENES) // nothing is saved while it is in hand
    await page.mouse.up()
    await expect.poll(() => read(dir)).toEqual(['b.html', 'c.html', 'a.html', 'd.html'])
    await expect.poll(() => names(page)).toEqual(['b.html', 'c.html', 'a.html', 'd.html'])
    await expect(page.locator('#strip-gap')).toBeHidden()
    await expect(page.locator('#strips > [aria-selected="true"]')).toHaveAttribute('data-file', 'a.html')
    await expect(page.locator('#scene-name')).toHaveText('c.html') // what was on screen stays
    await expect(page.locator('#time')).toHaveText('3.00s')
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir)).toEqual(SCENES)
  }))

test('Escape puts a carried clip back, a press alone goes to that moment and picks the clip, and a short pull changes nothing', () =>
  withFilm(async (page, dir) => {
    const was = await boxes(page)
    const y = was[0].y + was[0].height / 2
    await page.mouse.move(was[3].x + 40, y)
    await page.mouse.down()
    await page.mouse.move(was[0].x + 20, y, { steps: 6 })
    await expect(page.locator('#edge-at')).toHaveText('Place 1 of 4')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(page.locator('#strip-gap')).toBeHidden()
    await expect.poll(async () => (await boxes(page)).map((b, i) => Math.round(b.x - was[i].x))).toEqual([0, 0, 0, 0])
    expect(read(dir)).toEqual(SCENES)

    await page.mouse.click(was[1].x + was[1].width / 2, y)
    await expect(page.locator('#time')).toHaveText(/^(2\.9|3\.0)\ds$/)
    await expect(page.locator('#strips > [aria-selected="true"]')).toHaveAttribute('data-file', 'b.html')
    await page.mouse.down()
    await page.mouse.move(was[1].x + was[1].width / 2 + 30, y, { steps: 4 })
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(read(dir)).toEqual(SCENES)
    await expect.poll(async () => (await boxes(page)).map((b, i) => Math.round(b.x - was[i].x))).toEqual([0, 0, 0, 0])
  }))

test('zoomed in, a clip held near the side scrolls the Timeline on, so it reaches the end of the film', () =>
  withFilm(async (page, dir) => {
    for (let i = 0; i < 2; i++) await page.locator('#zoom-in').click()
    await page.locator('#tl-scroll').evaluate((el) => (el.scrollLeft = 0))
    const [first] = await boxes(page)
    const view = (await page.locator('#tl-scroll').boundingBox())!
    await page.mouse.move(first.x + 60, first.y + first.height / 2)
    await page.mouse.down()
    await page.mouse.move(view.x + view.width - 6, first.y + first.height / 2, { steps: 5 })
    await expect(page.locator('#edge-at')).toHaveText('Place 4 of 4', { timeout: 10_000 }) // the pointer stands still
    await page.mouse.up()
    await expect.poll(() => read(dir)).toEqual(['b.html', 'c.html', 'd.html', 'a.html'])
  }))
