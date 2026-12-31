import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { item, open } from './menu'

// The edges between the panels (panels/sizes.ts): pulled, put back, worked by keys, and kept for the next start.

async function withFilm(size: { w: number; h: number }, run: (page: Page) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-sizes-'))
  writeFileSync(join(dir, 'a.html'), '<canvas id="c" width="320" height="180"></canvas><script>window.TOTAL = 4; window.renderAt = () => {}</script>'.replace('width="320" height="180"', `width="${size.w}" height="${size.h}"`))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Sizes', size, fps: 30, scenes: ['a.html'] }))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await run(page)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
const edge = (page: Page, name: string) => page.locator(`.panel-edge[data-edge="${name}"]`)
const box = async (page: Page, at: string) => (await page.locator(at).boundingBox())!
async function pull(page: Page, name: string, dx: number, dy: number) {
  const b = (await edge(page, name).boundingBox())!
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 5 })
  await page.mouse.up()
}

test('each edge sizes its panel under the pointer, a double click puts it back, and the picture keeps its room', () =>
  withFilm({ w: 320, h: 180 }, async (page) => {
    for (const [name, panel, side, dx, dy] of [['shelf', 'main > .side', 'width', 60, 0], ['panel', '#controls', 'width', -50, 0], ['timeline', '#timeline', 'height', 0, -40]] as const) {
      const was = (await box(page, panel))[side]
      await pull(page, name, dx, dy)
      expect(Math.abs((await box(page, panel))[side] - was - Math.abs(dx + dy)), name).toBeLessThan(2)
      await edge(page, name).dblclick()
      expect(Math.abs((await box(page, panel))[side] - was), name).toBeLessThan(1)
    }
    await pull(page, 'shelf', 900, 0)
    expect((await box(page, '#view')).width).toBeGreaterThanOrEqual(299)
    await pull(page, 'panel', 900, 0) // to the right: down to its least
    expect(Math.round((await box(page, '#controls')).width)).toBe(224)
    await page.setViewportSize({ width: 1000, height: 600 }) // less room than those sizes ask for
    expect((await box(page, '#view')).width).toBeGreaterThanOrEqual(299)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)).toBe(true)
  }))

test('arrow keys size by 16 px and with Shift by 48, the size is there at the next start, and the menu puts all of it back', () =>
  withFilm({ w: 320, h: 180 }, async (page) => {
    const height = async () => Math.round((await box(page, '#timeline')).height)
    const was = await height()
    await edge(page, 'timeline').focus()
    await page.keyboard.press('ArrowUp')
    expect(await height()).toBe(was + 16)
    await page.keyboard.press('Shift+ArrowUp')
    expect(await height()).toBe(was + 64)
    await expect(page.locator('#frame-no')).toHaveText('F 0') // no Frame step
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    expect(await height()).toBe(was + 64)
    await open(page, 'Crew')
    await item(page, 'Put the panels back').click()
    expect(await height()).toBe(was)
  }))

test('the Library pulled far to the left closes to its tabs, and a press on a tab opens it', () =>
  withFilm({ w: 320, h: 180 }, async (page) => {
    const was = (await box(page, 'main > .side')).width
    await pull(page, 'shelf', -250, 0)
    await expect(page.locator('main > .side > .shelf')).toBeHidden()
    await expect(page.locator('#rail')).toBeInViewport({ ratio: 1 })
    await page.locator('#rail [data-tab="effect"]').click()
    await expect(page.locator('#effects')).toBeVisible()
    expect(Math.abs((await box(page, 'main > .side')).width - was)).toBeLessThan(1)
  }))

test('a tall film: the edges of the right panel, the picture and the Timeline', () =>
  withFilm({ w: 180, h: 320 }, async (page) => {
    for (const [name, panel, side, dx, dy] of [['panel', '#controls', 'width', -40, 0], ['stage', '#view', 'width', 30, 0], ['timeline', '#timeline', 'height', 0, -40]] as const) {
      const was = (await box(page, panel))[side]
      await pull(page, name, dx, dy)
      expect(Math.round(Math.abs((await box(page, panel))[side] - was)), name).toBe(Math.abs(dx + dy))
      await edge(page, name).dblclick()
    }
    await expect(edge(page, 'shelf')).toBeHidden()
  }))
