import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// The row of tools above the Timeline and the slider that zooms it (docs/design/editor-by-hand.md, 2). What a cut does is in split and trim.

const SCENE = '<canvas id="c" width="320" height="180"></canvas><script>window.TOTAL = 4; window.renderAt = () => {}</script>'
async function withFilm(size: { w: number; h: number }, run: (page: Page, scenes: () => unknown[]) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-tools-'))
  for (const f of ['a.html', 'b.html']) writeFileSync(join(dir, f), SCENE)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Tools', size, fps: 30, scenes: ['a.html', 'b.html'] }))
  const { app, page } = await launch({ project: dir })
  try {
    await run(page, () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).scenes)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const tool = (page: Page, name: string) => page.locator('#tl-tools').getByRole('button', { name, exact: true })
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el, t) => ((el as HTMLInputElement).value = String(t), el.dispatchEvent(new Event('input'))), t)
const lengths = (page: Page) => page.locator('#strips > div').evaluateAll((all) => all.map((el) => (el as HTMLElement).title.match(/([\d.]+)s/)![1]))

test('the tools cut at the playhead, put a marker there and take away what is picked; Q and W are the two cuts', () =>
  withFilm({ w: 320, h: 180 }, async (page) => {
    await expect(tool(page, 'Delete')).toBeDisabled() // nothing picked
    await seek(page, 1)
    await tool(page, 'Split').click()
    await expect.poll(() => lengths(page)).toEqual(['1.00', '3.00', '4.00'])
    await seek(page, 2)
    await tool(page, 'Cut before').click()
    await expect.poll(() => lengths(page)).toEqual(['1.00', '2.00', '4.00'])
    await page.locator('#undo').click()
    await expect.poll(() => lengths(page)).toEqual(['1.00', '3.00', '4.00'])
    await page.locator('#stage-well').focus()
    await seek(page, 2)
    await page.keyboard.press('w')
    await expect.poll(() => lengths(page)).toEqual(['1.00', '1.00', '4.00'])
    await seek(page, 0.5)
    await page.keyboard.press('q')
    await expect.poll(() => lengths(page)).toEqual(['0.50', '1.00', '4.00'])
    await tool(page, 'Marker').click()
    await expect(page.locator('#marker-lane')).toBeVisible()
    await page.locator('#stage-well').focus()
    await page.locator('#strips > div').nth(1).click()
    await tool(page, 'Delete').click()
    await expect.poll(() => lengths(page)).toEqual(['0.50', '4.00'])
  }))

test('the slider zooms the Timeline, its arrow keys are its own, and Fit puts it back', () =>
  withFilm({ w: 320, h: 180 }, async (page) => {
    const [slider, width] = [page.getByRole('slider', { name: 'Zoom' }), () => page.locator('#tl-track').evaluate((el) => el.getBoundingClientRect().width)]
    const all = await width()
    await expect(slider).toHaveValue('0')
    await slider.fill('0.5')
    await expect.poll(width).toBeGreaterThan(all * 1.5)
    const [at, half] = [await page.locator('#frame-no').textContent(), await width()]
    await slider.press('ArrowRight')
    await expect.poll(width).toBeGreaterThan(half)
    await expect(page.locator('#frame-no')).toHaveText(at!)
    await page.locator('#zoom-fit').click()
    await expect(slider).toHaveValue('0')
    await expect.poll(width).toBeCloseTo(all, 0)
    await page.keyboard.press('ControlOrMeta+Equal')
    await expect.poll(width).toBeGreaterThan(all * 1.5)
    await page.keyboard.press('ControlOrMeta+Minus')
    await expect.poll(width).toBeCloseTo(all, 0)
  }))

for (const size of [{ w: 1920, h: 1080 }, { w: 1080, h: 1920 }])
  test(`${size.w} x ${size.h}: in every window the tools and the row under the picture are whole, and nothing in them lies over another`, () =>
    withFilm(size, async (page) => {
      for (const [width, height] of [[1000, 600], [1280, 800], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        for (const row of ['#timeline > .titlebar', '#play-row'])
          await expect.poll(() => page.locator(row).evaluate((el) => {
            const inside = [...el.querySelectorAll('button, input:not(#scrub), #time, #total, #frame-no, #play-state')].filter((b) => b.checkVisibility()).map((b) => ({ id: b.id || b.getAttribute('aria-label'), box: b.getBoundingClientRect() })).filter((b) => b.box.width)
            const [room, by] = [el.getBoundingClientRect(), [...inside].sort((a, b) => a.box.x - b.box.x)]
            return by.filter((b, i) => b.box.right > room.right + 0.5 || (by[i + 1] && b.box.right > by[i + 1].box.x + 0.5)).map((b) => b.id)
          }), { message: `${row} at ${width}` }).toEqual([])
      }
    }))

for (const size of [{ w: 1920, h: 1080 }, { w: 1080, h: 1920 }])
  test(`${size.w} x ${size.h}: play is in the middle under the picture and the largest, the clock's tip names the clip, and the format opens the film's settings`, () =>
    withFilm(size, async (page) => {
      for (const [width, height] of [[1000, 600], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        await expect.poll(() => page.locator('#play').evaluate((el) => {
          const [play, row, step] = [el, document.querySelector('#play-row')!, document.querySelector('#fwd')!].map((e) => e.getBoundingClientRect())
          return Math.abs(play.x + play.width / 2 - row.x - row.width / 2) < 1 && play.width > step.width
        }), { message: `${width}` }).toBe(true)
        await expect(page.locator('#format')).toBeInViewport({ ratio: 1 })
        await expect(page.locator('#full-screen')).toBeInViewport({ ratio: 1 })
      }
      await page.locator('#clock').hover()
      expect(await page.locator('#clock').getAttribute('title')).toContain('a (a.html), 1 of 2')
      await expect(page.locator('#format')).toHaveText(size.w > size.h ? '16:9' : '9:16')
      await page.locator('#strips > div').first().click({ position: { x: 30, y: 10 } })
      await expect(page.locator('#controls-title')).toHaveText('Clip')
      await page.locator('#format').click()
      await expect(page.locator('#controls-title')).toHaveText('Film')
      await expect(page.locator('#controls')).toBeVisible()
    }))

test('full screen shows the film alone with the row to play it, and Escape leaves; a Scene cannot ask for it', () =>
  withFilm({ w: 1920, h: 1080 }, async (page) => {
    const before = (await page.locator('#stage').boundingBox())!
    expect(await page.locator('#stage iframe').first().evaluate((el: HTMLIFrameElement) => el.contentDocument!.documentElement.requestFullscreen().then(() => 'in', () => 'refused'))).toBe('refused')
    const button = page.locator('#full-screen')
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#ask-box')).toBeHidden()
    await expect(page.locator('#play')).toBeInViewport({ ratio: 1 })
    await expect.poll(async () => (await page.locator('#stage').boundingBox())!.width).toBeGreaterThan(before.width * 1.3)
    await page.locator('#play').click()
    await expect(page.locator('#play-state')).toHaveText('Playing')
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('#ask-box')).toBeVisible()
  }))
