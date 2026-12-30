import { expect, test, type Page } from '@playwright/test'
import type { crew } from '../renderer/crew/crew-ui'
import { CURSORS } from '../renderer/crew/motion'
import { boxOf } from './box'
import { launch } from './launch'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The Crew's dock and cursors in the built app (#75), sent about by the hidden kapecutCrew. How they move is motion.test.ts.

type Hooked = Window & { kapecutCrew: typeof crew }
const IDS = CURSORS.map((c) => c.id)

async function withApp(run: (page: Page) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-crew-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Crew', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html'], audio: [] }))
  writeFileSync(join(dir, 'a.html'), '<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>')
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await run(page)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const out = (page: Page) => page.evaluate((ids) => ids.filter((id) => (window as unknown as Hooked).kapecutCrew.at(id)), IDS)
const at = (page: Page, id: (typeof IDS)[number]) => page.evaluate((id) => (window as unknown as Hooked).kapecutCrew.at(id), id)
const send = (page: Page, id: (typeof IDS)[number], x: number, y: number) => page.evaluate(([id, x, y]) => (window as unknown as Hooked).kapecutCrew.send(id, { x, y }), [id, x, y] as const)
const home = (page: Page) => page.evaluate(() => (window as unknown as Hooked).kapecutCrew.home())
/** Its own clock stopped, moved on by hand: the same picture however busy the machine is. */
const pass = (page: Page, seconds: number) =>
  page.evaluate((n) => {
    const { hold, frame } = (window as unknown as Hooked).kapecutCrew
    hold(true)
    for (let i = 0; i < n; i++) frame(1 / 60)
  }, Math.round(seconds * 60))
/** How many pixels of the window there are magenta, loud enough to know through any screen's colour profile. */
const magenta = async (page: Page, clip: { x: number; y: number; width: number; height: number }) => {
  const png = (await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async (png) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))]))
    const g = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    g.drawImage(image, 0, 0)
    const d = g.getImageData(0, 0, image.width, image.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 100 && d[i + 2] > 180) n++
    return n
  }, png)
}
const near = async (page: Page, id: (typeof IDS)[number], x: number, y: number) => {
  const p = await at(page, id)
  return p ? Math.hypot(p.x - x, p.y - y) : Infinity
}

test('a cursor leaves the dock, takes no click, stays under menus and dialogs, and flies home', async () => {
  await withApp(async (page) => {
    await expect(page.locator('#crew-dock')).toBeVisible()
    await expect(page.locator('#crew-layer')).toBeHidden()
    for (const id of ['#crew-dock', '#crew-layer']) await expect(page.locator(id)).toHaveAttribute('aria-hidden', 'true')

    // Over the Play button, on its own clock: the click goes through
    const play = await boxOf(page.locator('#play'))
    const [x, y] = [play.x + play.width / 2, play.y + play.height / 2]
    await send(page, 'stage-type', x, y)
    await expect.poll(() => near(page, 'stage-type', x, y)).toBeLessThan(6)
    await expect(page.locator('#crew-layer')).toBeVisible()
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.id, [x, y])).toBe('play')

    await page.evaluate(() => document.documentElement.style.setProperty('--crew-type', '#ff00ff'))
    // Under an open menu and an open dialog: the cursor's colour is not in the picture there until it closes
    for (const [open, shut, box] of [
      [() => page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click(), () => page.keyboard.press('Escape'), '#menus .drop:visible'],
      [() => page.locator('#settings-panel').evaluate((d: HTMLDialogElement) => d.showModal()), () => page.keyboard.press('Escape'), '#settings-panel'],
    ] as const) {
      await home(page)
      await pass(page, 3)
      expect(await out(page)).toEqual([])
      await open()
      const surface = page.locator(box).first()
      await surface.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))))
      const b = await boxOf(surface)
      const clip = { x: b.x + 4, y: b.y + 4, width: b.width - 8, height: b.height - 8 }
      await send(page, 'stage-type', b.x + b.width / 2, b.y + b.height / 2)
      await pass(page, 2)
      expect(await near(page, 'stage-type', b.x + b.width / 2, b.y + b.height / 2)).toBeLessThan(60)
      expect(await magenta(page, clip)).toBe(0)
      await shut()
      await expect.poll(() => magenta(page, clip)).toBeGreaterThan(100)
    }
    await page.evaluate(() => (window as unknown as Hooked).kapecutCrew.hold(false))
    await home(page)
    await expect.poll(() => out(page)).toEqual([])
    await expect(page.locator('#crew-layer')).toBeHidden()
  })
})

test('everyone gets home when the window changes size halfway, and then nothing runs, in front or in the background', async () => {
  await withApp(async (page) => {
    await page.evaluate((ids) => ids.forEach((id, i) => (window as unknown as Hooked).kapecutCrew.send(id, { x: 100 + i * 110, y: 850 - i * 40 })), IDS)
    await expect.poll(async () => (await out(page)).length).toBe(IDS.length)
    await page.setViewportSize({ width: 1000, height: 600 })
    await home(page)
    await expect.poll(() => out(page)).toEqual([])

    const running = () => page.evaluate(() => (window as unknown as Hooked).kapecutCrew.stats().running)
    const focus = (on: boolean) =>
      page.evaluate((on) => {
        document.hasFocus = () => on
        window.dispatchEvent(new Event(on ? 'focus' : 'blur'))
      }, on)
    // Nor in front: with everyone home nothing is drawn at all
    for (const on of [true, false]) {
      await focus(on)
      await expect.poll(running).toBe(false)
    }
    // Sent out in the background it still flies, and lands
    await send(page, 'code', 500, 300)
    expect(await running()).toBe(true)
    await expect.poll(() => near(page, 'code', 500, 300)).toBeLessThan(8)
    await home(page)
    await expect.poll(running).toBe(false)
    expect(await out(page)).toEqual([])
  })
})

test('with reduced motion a cursor appears in place and disappears in place', async () => {
  await withApp(async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => (window as unknown as Hooked).kapecutCrew.hold(true))
    await send(page, 'review', 700, 500)
    await pass(page, 1 / 60)
    expect(await at(page, 'review')).toEqual({ x: 700, y: 500 })
    await pass(page, 0.3) // faded in
    await home(page)
    await pass(page, 1 / 60)
    expect(await at(page, 'review')).toEqual({ x: 700, y: 500 }) // fading where it was
    await pass(page, 0.3)
    expect(await at(page, 'review')).toBeNull()
  })
})

test('all cursors in flight take under 2 ms of script a Frame', async () => {
  await withApp(async (page) => {
    const median = await page.evaluate((ids) => {
      const { hold, frame, send, stats } = (window as unknown as Hooked).kapecutCrew
      hold(true)
      const took: number[] = []
      for (let i = 0; i < 480; i++) {
        if (i % 60 === 0) ids.forEach((id, n) => send(id, { x: 100 + ((n * 397 + i * 11) % 1200), y: 80 + ((n * 251 + i * 7) % 700) }))
        frame(1 / 60)
        took.push(stats().scriptMs)
      }
      return took.sort((a, b) => a - b)[240]
    }, IDS)
    expect(median).toBeLessThan(2)
  })
})
