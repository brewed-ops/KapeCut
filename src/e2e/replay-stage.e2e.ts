import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { crew } from '../renderer/crew/crew-ui'
import { launch } from './launch'

// The Stage of a Replay build (#79, ADR 0026) in the built app: pictures of the finished film, drawn by the hidden window while the
// Crew is at work already. The Crew's clock is held, so every moment is exact.

type Hooked = Window & { kapecutCrew: typeof crew }
type SceneWin = Window & { renderAt(t: number): unknown; draws: number }
const PARTS = `[
  { lane: 'type', label: 'headline', from: 0.5, to: 2, box: { x: 20, y: 10, w: 100, h: 20 } },
  { lane: 'layout', label: 'block', from: 1, to: 2, box: { x: 130, y: 60, w: 40, h: 40 } },
  { lane: 'camera', label: 'push in', from: 0, to: 1 },
]`
/** A dark blue ground, a white headline, an amber block, and a red line that grows with time, so no two Frames are the same. */
const scene = ({ parts = PARTS, block = '#f0a726' } = {}) => `<canvas id="c" width="192" height="108"></canvas>
<script>
window.TOTAL = 2
${parts && `window.PARTS = ${parts}`}
window.draws = 0
const c = document.getElementById('c'), k = Number(new URLSearchParams(location.search).get('scale') || 1)
c.width = 2 * Math.round(c.width * k / 2); c.height = 2 * Math.round(c.height * k / 2)
const g = c.getContext('2d'); g.scale(k, k)
const draw = (t) => {
  window.draws++
  const box = (c, ...at) => { g.fillStyle = c; g.fillRect(...at) }
  box('#102040', 0, 0, 192, 108); box('#ffffff', 20, 10, 100, 20); box('${block}', 130, 60, 40, 40); box('#ff0000', 0, 104, 96 * t, 4)
}
window.renderAt = draw
</script>`

async function withFilm(files: Record<string, string>, run: (page: Page, dir: string) => Promise<void>, size = { w: 192, h: 108 }) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-replay-stage-'))
  for (const [name, html] of Object.entries(files)) writeFileSync(join(dir, name), html)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Replay', size, fps: 30, scenes: Object.keys(files), audio: [] }))
  const { app, page } = await launch({ project: dir })
  try {
    await app.evaluate(({ dialog }) => void (dialog.showSaveDialog = (async () => ({ canceled: true, filePath: '' })) as typeof dialog.showSaveDialog))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.evaluate(() => (window as unknown as Hooked).kapecutCrew.hold(true))
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const pass = (page: Page, seconds: number) =>
  page.evaluate((n) => {
    for (let i = 0; i < n; i++) (window as unknown as Hooked).kapecutCrew.frame(1 / 60)
  }, Math.round(seconds * 60))
const key = (page: Page) => page.locator('#replay-stage .key')
/** The key, once the pictures had time to come: with the clock held nothing else tells. */
const start = async (page: Page, wait = 2500) => {
  await page.keyboard.press('r')
  await expect(key(page)).toBeFocused()
  await page.waitForTimeout(wait)
  await page.keyboard.press('Enter')
}
/** The Stage's colour at some Design px. */
const colours = (page: Page, ...at: [number, number][]) =>
  page.locator('#replay-stage .film').evaluate((el, at) => {
    const c = el as HTMLCanvasElement
    return at.map(([x, y]) => [...c.getContext('2d')!.getImageData(Math.round((x / 192) * c.width), Math.round((y / 108) * c.height), 1, 1).data])
  }, at, { timeout: 5_000 })
const HEAD: [number, number] = [70, 20]
const BLOCK: [number, number] = [150, 80]
const near = (a: number[], b: number[], by = 14) => a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= by) // JPEG, scaled
const [WHITE, AMBER, GREEN] = [[255, 255, 255], [240, 167, 38], [0, 192, 96]]
const draws = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLIFrameElement>('#stage iframe')].map((f) => (f.contentWindow as unknown as SceneWin).draws))
const film = (page: Page) => page.locator('#replay-stage .film')

test('the Stage shows true pictures of every Scene, then the first Frame; no Scene of the viewer draws for it', async () => {
  await withFilm({ 'one.html': scene(), 'two.html': scene({ block: '#00c060' }) }, async (page) => {
    await start(page)
    const before = await draws(page)
    const seen = new Set<string>()
    for (let i = 0; i < 84; i++) {
      await pass(page, 0.1)
      if (await film(page).isHidden()) continue
      const [head, block] = await colours(page, HEAD, BLOCK)
      if (near(head, WHITE)) seen.add(near(block, AMBER) ? 'one' : near(block, GREEN) ? 'two' : 'part of it')
    }
    expect([...seen]).toEqual(expect.arrayContaining(['one', 'two']))
    await pass(page, 0.95) // 9.35 s: the burst, on the first Frame, before any Part is there but with none of the red line
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'burst')
    expect(near((await colours(page, [20, 106]))[0], [16, 32, 64])).toBe(true)
    expect(await draws(page)).toEqual(before)
    await pass(page, 0.3)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play')
    await expect(film(page)).toBeHidden() // the film itself
  })
})

test('nobody waits for the pictures: pressed at once it builds, with the small ones until the others come', async () => {
  await withFilm({ 'one.html': scene(), 'two.html': scene() }, async (page) => {
    await expect(page.locator('#strips > div[style*="url("]')).toHaveCount(2)
    await start(page, 0)
    await pass(page, 1)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'build')
    await expect(film(page)).toBeVisible()
    expect(near((await colours(page, BLOCK))[0], AMBER, 40)).toBe(true)
  })
})

test('that it is a replay is said beside the picture, never on it: every shape of film, both windows', async () => {
  for (const size of [{ w: 108, h: 192 }, { w: 108, h: 108 }, { w: 192, h: 108 }]) {
    const sized = scene().replace('width="192" height="108"', `width="${size.w}" height="${size.h}"`)
    await withFilm({ 'the-first-pour.html': sized }, async (page) => {
      for (const window of [{ width: 1000, height: 600 }, { width: 1280, height: 900 }]) {
        await page.setViewportSize(window)
        await start(page, 0)
        await pass(page, 1)
        const where = `${size.w} x ${size.h} in ${window.width} x ${window.height}`
        const [badge, picture] = await page.evaluate(() => ['#replay-state', '#stage'].map((s) => { const { left, top, right, bottom } = document.querySelector(s)!.getBoundingClientRect(); return { left, top, right, bottom } }))
        expect(badge.right - badge.left, where).toBeGreaterThan(36)
        expect(badge.bottom <= picture.top || badge.top >= picture.bottom || badge.right <= picture.left || badge.left >= picture.right, where).toBe(true)
        await page.keyboard.press('Escape')
        await expect(page.locator('#replay-state')).toBeHidden()
        await expect(page.locator('#note')).toBeVisible()
      }
    }, size)
  }
})

test('a Scene that cannot be drawn does not stop it, and says so once the film plays', async () => {
  await withFilm({ 'one.html': scene(), 'two.html': scene().replace('const draw = (t) => {', 'const draw = (t) => { if (t > 1) throw new Error("no ink")') }, async (page) => {
    await start(page)
    await pass(page, 6)
    await expect(film(page)).toBeVisible()
    await expect(page.locator('#stage .error')).toHaveCount(0)
    await pass(page, 3.7)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play')
    await expect(page.locator('#stage .error')).toContainText('no ink', { timeout: 8000 })
  })
})

test('in the smallest window the clock says it is a replay, clear of the play buttons, for a tall film too', async () => {
  const tall = scene({ parts: '' }).replace('width="192" height="108"', 'width="108" height="192"')
  await withFilm({ 'one.html': tall }, async (page) => {
    await page.setViewportSize({ width: 1000, height: 700 })
    await start(page, 0)
    for (const [wait, step] of [[1, 'build'], [7.8, 'back']] as const) {
      await pass(page, wait)
      await expect(page.locator('#main')).toHaveAttribute('data-replay', step)
      await expect(page.locator('#replay-state')).toBeVisible()
      const [words, back] = await page.evaluate(() => [document.querySelector('#replay-state')!.getBoundingClientRect().right, document.querySelector('#back')!.getBoundingClientRect().left])
      expect(words).toBeGreaterThan(0)
      expect(words).toBeLessThan(back)
    }
  }, { w: 108, h: 192 })
})

test('started in the middle of the film, or over again as it plays, the first Frame is behind the pieces, not the one that was there', async () => {
  await withFilm({ 'one.html': scene() }, async (page) => {
    // The red line of the page itself, which shows until the first piece is there: 48 px long at 1 s, none at the start
    const line = () => page.evaluate(() => {
      const c = document.querySelector<HTMLIFrameElement>('#stage iframe.current')!.contentDocument!.querySelector('canvas')!
      return [...c.getContext('2d')!.getImageData(Math.round(c.width / 8), c.height - 2, 1, 1).data.slice(0, 3)]
    })
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight')
    await expect(page.locator('#frame-no')).toHaveText('F 30')
    expect(await line()).toEqual([255, 0, 0])
    await start(page)
    expect(await line()).toEqual([16, 32, 64])
    await page.keyboard.press('Escape')
    await expect(page.locator('#frame-no')).toHaveText('F 30') // back where it was
    await expect.poll(line).toEqual([255, 0, 0])
    await start(page)
    await pass(page, 9.7)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play')
    await expect.poll(line).toEqual([255, 0, 0]) // the film plays
    await page.keyboard.press('r')
    await expect.poll(line).toEqual([16, 32, 64])
  })
})

test('a save makes new pictures', async () => {
  await withFilm({ 'one.html': scene() }, async (page, dir) => {
    await start(page)
    await pass(page, 5.6)
    expect(near((await colours(page, BLOCK))[0], AMBER)).toBe(true)
    writeFileSync(join(dir, 'one.html'), scene({ block: '#8000ff' }))
    await expect(page.locator('#main')).not.toHaveAttribute('data-replay')
    await expect(page.locator('#code .ln', { hasText: '#8000ff' })).toBeAttached()
    // It opens again, which ends a Replay: from the new page on the Stage on, R counts
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLIFrameElement>('#stage iframe')].some((f) => f.contentDocument?.documentElement.innerHTML.includes('#8000ff')))).toBe(true)
    await start(page)
    await pass(page, 5.6)
    expect(near((await colours(page, BLOCK))[0], [128, 0, 255], 24)).toBe(true)
  })
})

test('R while a saved Scene still opens is not lost: the Replay starts once it is there', async () => {
  await withFilm({ 'one.html': scene() }, async (page, dir) => {
    // The new page presses it itself, so it always comes in the middle of the load
    const press = "if (parent !== window && !parent.pressed) { parent.pressed = true; parent.document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true })) }"
    writeFileSync(join(dir, 'one.html'), scene({ block: '#8000ff' }).replace('window.TOTAL = 2', `window.TOTAL = 2\n${press}`))
    await expect.poll(() => page.evaluate(() => 'pressed' in window)).toBe(true)
    await expect(key(page)).toBeFocused()
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'empty')
  })
})

test('an R whose load ends in an Export takes no later one with it', async () => {
  await withFilm({ 'one.html': scene() }, async (page, dir) => {
    // Each new page presses it itself, so it always comes in the middle of its load
    const film = (n: number, more = '') => scene({ block: `#8000f${n}` }).replace('window.TOTAL = 2', `window.TOTAL = 2
if (parent !== window && !(parent.pressed >= ${n})) { parent.pressed = ${n}; parent.document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true })); ${more} }`)
    const pressed = (n: number) => expect.poll(() => page.evaluate(() => (window as unknown as { pressed?: number }).pressed)).toBe(n)
    writeFileSync(join(dir, 'one.html'), film(1, "parent.document.getElementById('export').click()"))
    await pressed(1)
    await expect(page.locator('#export')).toBeEnabled() // the save dialog was cancelled
    await expect(page.locator('#main')).not.toHaveAttribute('data-replay')
    writeFileSync(join(dir, 'one.html'), film(2))
    await pressed(2)
    await expect(key(page)).toBeFocused()
  })
})

test('the key is named as this computer has it: return on a Mac, Enter elsewhere', async () => {
  await withFilm({ 'one.html': scene() }, async (page) => {
    for (const [platform, name] of [['win32', 'Enter'], ['darwin', 'return']]) {
      await page.addInitScript((p) => {
        new MutationObserver((_, seen) => document.documentElement && (seen.disconnect(), (document.documentElement.dataset.platform = p))).observe(document, { childList: true })
        addEventListener('readystatechange', () => (document.documentElement.dataset.platform = p), { capture: true })
      }, platform)
      await page.reload()
      await expect(page.locator('#replay')).toBeEnabled()
      await page.keyboard.press('r')
      await expect(key(page)).toHaveText(`${name} \u21b5`)
      await expect(key(page)).toHaveAccessibleName(new RegExp(`^${name}: replay the build$`, 'i'))
    }
  })
})

test('R while the film plays starts over, in the panel', async () => {
  await withFilm({ 'one.html': scene() }, async (page) => {
    await start(page)
    await pass(page, 9.7)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play')
    await page.keyboard.press('r')
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'empty')
    await expect(page.locator('#stage')).not.toHaveAttribute('popover')
    await expect(key(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await pass(page, 5.6)
    expect(near((await colours(page, BLOCK))[0], AMBER)).toBe(true)
  })
})

test('with reduced motion one picture fades into the next', async () => {
  await withFilm({ 'one.html': scene(), 'two.html': scene({ block: '#0000ff' }) }, async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await start(page)
    const seen: number[] = []
    for (let i = 0; i < 170; i++) {
      await pass(page, 0.05)
      if (await film(page).isVisible()) seen.push((await colours(page, BLOCK))[0][2])
    }
    const steps = seen.map((b, i) => (i ? Math.abs(b - seen[i - 1]) : 0))
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(150) // both were there
    expect(Math.max(...steps.slice(2))).toBeLessThan(80) // and never one at once
  })
})
