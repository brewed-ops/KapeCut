import { expect, test, type Page } from '@playwright/test'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// The tall window's switch and the small windows (#70, docs/design/editor-layout.md): what Your Crew opens, and the picture
// and the Timeline at 1000 x 600. The full-size grids are in layout.e2e.ts.

const PARTS = ['layout', 'type', 'camera', 'light'].map((lane) => ({ lane, label: `${lane} part`, from: 0, to: 1 }))
// Each Scene fits its canvas to the Project's size, so one page serves every film shape.
const scene = (w: number, h: number) =>
  `<canvas id="c" width="${w}" height="${h}"></canvas><script>window.TOTAL = 2; window.PARTS = ${JSON.stringify(PARTS)}; window.renderAt = () => {}</script>`
function write(dir: string, w: number, h: number) {
  for (const f of ['a.html', 'b.html']) writeFileSync(join(dir, f), scene(w, h))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Small', size: { w, h }, fps: 30, scenes: ['a.html', 'b.html'] }))
}
async function withFilm(w: number, h: number, viewport: { width: number; height: number }, run: (page: Page, dir: string) => Promise<void>, more?: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-small-'))
  write(dir, w, h)
  more?.(dir)
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize(viewport)
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`${selector} is not on screen`)
  return b
}
const near = (got: number, want: number, slack = 1) => expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(slack)
const tabs = (page: Page) => page.locator('main > [data-tab]').getByRole('tab') // the side panels'; the Library's column has its own two
const SMALL = { width: 1000, height: 600 }
const FILMS = [['tall', 108, 192], ['wide', 192, 108]] as const

test('a new size in project.json switches the window and keeps the current time', async () => {
  await withFilm(192, 108, { width: 1440, height: 900 }, async (page, dir) => {
    const stageRight = () => box(page, '#view').then((b) => b.x + b.width > 1400, () => null)
    expect(await stageRight()).toBe(false)
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.value = '2.5'), el.dispatchEvent(new Event('input'))))
    await expect(page.locator('#time')).toHaveText('2.50s')
    for (const [w, h, right] of [[108, 192, true], [108, 108, false]] as const) {
      write(dir, w, h)
      await expect.poll(stageRight, { timeout: 15_000 }).toBe(right)
      await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
      await expect(page.locator('#time')).toHaveText('2.50s')
      await expect(page.locator('#scene-name')).toHaveText('b')
    }
  })
})

test('in the smallest window a long Scene name is cut short and the Safe zone switch stays on one line', async () => {
  await withFilm(108, 192, SMALL, async (page, dir) => {
    writeFileSync(join(dir, 'a-very-long-opening-title.html'), scene(108, 192))
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Small', size: { w: 108, h: 192 }, fps: 30, scenes: ['a-very-long-opening-title.html'] }))
    await expect(page.locator('#scene-name')).toHaveText('a-very-long-opening-title', { timeout: 15_000 })
    const lines = await page.locator('#safe-zone > span').evaluate((el) => el.getClientRects().length)
    expect(lines).toBe(1)
    const [tools, bar] = [await box(page, '#safe-zone'), await box(page, '#view .titlebar')]
    expect(tools.x + tools.width).toBeLessThanOrEqual(bar.x + bar.width)
  })
})

for (const [shape, w, h] of FILMS) {
  test(`${shape}: Your Crew opens Code, Motion, the Crew log and Notes as tabs in the place of the controls, at every size`, async () => {
    await withFilm(w, h, { width: 1200, height: 700 }, async (page) => {
      const names = shape === 'tall' ? ['Parts', 'Code', 'Motion', 'Log', 'Notes'] : ['Code', 'Motion', 'Log', 'Notes']
      const crew = page.locator('#your-crew')
      const [controls, code, notes] = [page.locator('#controls'), page.locator('#code'), page.locator('.notes')]
      await expect(controls).toBeVisible()
      await expect(tabs(page)).toHaveCount(0)
      for (const [width, height] of [[1200, 700], [1000, 600]]) {
        await page.setViewportSize({ width, height })
        const place = await box(page, '#controls')
        await crew.click()
        await expect(crew).toHaveAttribute('aria-pressed', 'true')
        await expect(controls).toBeHidden()
        await expect(tabs(page).filter({ visible: true })).toHaveText(names)
        await page.getByRole('tab', { name: 'Code' }).click()
        await expect(code).toBeVisible()
        await expect(notes).toBeHidden()
        expect(await box(page, '#code')).toEqual(place)
        await page.getByRole('tab', { name: 'Notes' }).click()
        await expect(notes).toBeVisible()
        await expect(code).toBeHidden()
        expect(await box(page, '.notes')).toEqual(place)
        await expect(page.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true')
        await expect(page.getByRole('tab', { name: 'Notes' })).toBeFocused()

        // The arrows move between the tabs, not the film.
        const time = await page.locator('#time').textContent()
        for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft') // past the Crew log and Motion
        await expect(code).toBeVisible()
        await expect(page.getByRole('tab', { name: 'Code' })).toBeFocused()
        expect(await page.locator('#time').textContent()).toBe(time)

        // N brings the Notes up, so the Note is seen landing.
        await page.keyboard.press('n')
        await expect(notes).toBeVisible()
        await page.keyboard.press('Escape')

        // All names fit in the column, whichever is in front.
        for (const [i, panel] of (shape === 'tall' ? ['#parts', '#code', '#motion', '#crew-log', '.notes'] : ['#code', '#motion', '#crew-log', '.notes']).entries()) {
          await tabs(page).filter({ visible: true }).nth(i).click()
          await expect(page.locator(panel)).toBeVisible()
          expect(await page.locator(`${panel} .titlebar`).evaluate((el) => el.scrollWidth <= el.clientWidth), `${width} ${panel}`).toBe(true)
        }
        // Pressed again, or with something picked, the controls are back.
        await crew.click()
        await expect(controls).toBeVisible()
        await crew.click()
        await expect(controls).toBeHidden()
        await page.locator('#strips > div').nth(1).click({ position: { x: 30, y: 10 } })
        await expect(controls).toBeVisible()
        await expect(crew).toHaveAttribute('aria-pressed', 'false')
        await page.keyboard.press('Escape')
      }
    })
  })

  test(`${shape}: at 1000 x 600 the Stage, the transport and the Lanes are usable, and a Note lands where it is clicked`, async () => {
    await withFilm(w, h, SMALL, async (page, dir) => {
      await expect(async () => {
        const [stage, scroll] = [await box(page, '#stage'), await box(page, '#tl-scroll')]
        expect(Math.max(stage.width, stage.height)).toBeGreaterThanOrEqual(shape === 'tall' ? 420 : 440)
        const rows = await page.locator('#tl-track > [data-lane], #part-lanes > [data-lane]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().bottom))
        // notes, scenes, four Part Lanes and moves. In the wide window the picture comes first: the clips show, and the rest scrolls into sight below.
        expect(rows.length).toBe(7)
        expect(rows.filter((bottom) => bottom <= scroll.y + scroll.height).length).toBeGreaterThanOrEqual(shape === 'tall' ? 7 : 2)
      }).toPass({ timeout: 5000 }) // fit() runs on the resize
      // The clock says which Scene it is, in full.
      await page.locator('#clock').hover()
      expect(await page.locator('#clock').getAttribute('title')).toContain('a (a.html), 1 of ')
      const timeline = await box(page, '#timeline')
      expect(timeline.y + timeline.height).toBeLessThanOrEqual(600)
      await page.locator('#fwd').click() // a click lands on it: nothing covers it
      await expect(page.locator('#frame-no')).toHaveText('F 1')
      await page.locator('#part-lanes [data-lane="light"] button').nth(1).click()
      await expect(page.locator('#scene-name')).toHaveText('b')

      const marks = await box(page, '#marks')
      await page.keyboard.press('n')
      await page.mouse.click(marks.x + marks.width * 0.75, marks.y + marks.height * 0.9) // low: no room for the popover under it
      await page.locator('#note-pop textarea').fill('Here')
      await page.locator('#note-pop').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))) // full size
      const [pop, view] = [await box(page, '#note-pop'), await box(page, '#view')]
      expect(pop.x).toBeGreaterThanOrEqual(view.x - 1)
      expect(pop.x + pop.width).toBeLessThanOrEqual(view.x + view.width + 1)
      expect(pop.y + pop.height).toBeLessThanOrEqual(view.y + view.height + 1)
      expect(pop.y + pop.height).toBeLessThan(marks.y + marks.height * 0.9) // above its Mark, not over it
      await page.keyboard.press('Enter')
      await expect(page.locator('#note-list .said')).toHaveText('Here')
      await expect(page.locator('#note-list .said')).toBeVisible()
      const { point } = JSON.parse(readFileSync(join(dir, 'notes.json'), 'utf8')).notes[0]
      near(point.x, w * 0.75)
      near(point.y, h * 0.9)
    })
  })
}

// While the Crew builds the film all it works at is in sight at once, and after it all is as it was.
test('Replay build shows Code, Motion, the Crew log and the Parts at once in both windows, then puts the panels back', async () => {
  for (const [shape, w, h] of FILMS)
    await withFilm(w, h, { width: 1440, height: 900 }, async (page) => {
      const was = await box(page, '#view')
      await page.keyboard.press('r')
      await expect(page.locator('#main')).toHaveAttribute('data-crew', 'all')
      await expect(async () => {
        const [code, motion, log, view] = await Promise.all(['#code', '#motion', '#crew-log', '#view'].map((s) => box(page, s)))
        near(log.x, motion.x)
        near(log.y, motion.y + motion.height + 5)
        if (shape === 'wide') {
          near(motion.x, code.x)
          near(motion.y, code.y + code.height + 5)
          near(code.height / motion.height, 1.18 / 0.92, 0.02)
          near(view.x + view.width, code.x - 5)
          return
        }
        // Beside each other: the room is the Crew's, not the Media's.
        const [side, parts, timeline] = await Promise.all(['.side', '#parts', '#timeline'].map((s) => box(page, s)))
        near(side.width, 252)
        near(parts.x, side.x + side.width + 5)
        near(code.x, parts.x + parts.width + 5)
        near(motion.x, code.x + code.width + 5)
        near(view.x, motion.x + motion.width + 5)
        near(timeline.x + timeline.width, view.x - 5)
        near(view.x + view.width, 1440 - 8)
      }).toPass({ timeout: 5000 })
      await page.keyboard.press('Escape')
      await expect(page.locator('#controls')).toBeVisible()
      for (const panel of ['#code', '#motion', '#crew-log']) await expect(page.locator(panel)).toBeHidden()
      expect(await box(page, '#view')).toEqual(was)
    })
})

test('a long message stays in the window, and can be read to its end', async () => {
  await withFilm(192, 108, SMALL, async (page) => {
    const line = page.locator('#files-status')
    await line.evaluate((el) => (el.classList.add('long'), el.textContent = 'Could not copy these files into the Project, as each is too large or cannot be read: '.concat('a-long-recording-of-the-kitchen.mov, '.repeat(60))))
    await expect(async () => {
      const said = await box(page, '.message')
      expect(said.x).toBeGreaterThanOrEqual(0)
      expect(said.x + said.width).toBeLessThanOrEqual(SMALL.width)
      expect(said.y).toBeGreaterThan(SMALL.height / 3)
      expect(said.y + said.height).toBeLessThanOrEqual(SMALL.height)
    }).toPass({ timeout: 5000 })
    await line.hover()
    await page.mouse.wheel(0, 9999)
    await expect.poll(() => line.evaluate((el) => Math.abs(el.scrollTop + el.clientHeight - el.scrollHeight))).toBeLessThanOrEqual(1)
  }, (dir) => ['lines.json', 'names.json'].forEach((f) => writeFileSync(join(dir, f), '{}')))
})

test('at 1440 x 900 every control of a picked Part is in view, words and points too', async () => {
  await withFilm(1920, 1080, { width: 1440, height: 900 }, async (page) => {
    const clip = page.locator('#part-lanes button', { hasText: 'title' })
    await expect(clip).toHaveCount(1, { timeout: 15_000 })
    await clip.click()
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.value = '1'), el.dispatchEvent(new Event('input'))))
    await expect(page.locator('#part-controls .way')).toBeAttached() // how it gets here: the last row, at a point only
    await expect.poll(() => page.locator('#part-controls').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0)
  }, (dir) => {
    cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
    const points = (from: number, to: number) => ({ points: [[0, from, 'smooth'], [1, to, 'smooth']] })
    writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { title: { x: points(100, 500), y: points(100, 300) } } } }))
    writeFileSync(join(dir, 'a.html'), `<canvas id="c" width="1920" height="1080"></canvas><script src="kc-parts.js"></script><script>
      window.TOTAL = 2
      window.renderAt = kcParts([{ id: 'title', lane: 'type', label: 'title', from: 0, x: 100, y: 100, w: 900, h: 200, size: 90, turn: 0, opacity: 1, color: '#ffffff', text: 'Fresh bread', ease: 'settle' }], () => {})
    </script>`)
  })
})
