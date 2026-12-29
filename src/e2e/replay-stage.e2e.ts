import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { crew } from '../renderer/crew/crew-ui'
import { launch } from './launch'

// The Stage of a Replay build (#79) in the built app: made from pictures of the finished film, piece by piece. The Crew's
// clock is held, so every moment is exact. Which moments, worked out by hand for two Scenes of 2 s: the headline flies from
// 1.67 s after the key, the block from 2.61 s, the true Frame is there from 3.03 s, and the second Scene comes at 4.22 s.

type Hooked = Window & { kapecutCrew: typeof crew }
type SceneWin = Window & { renderAt(t: number): unknown; draws: number; gate?: Promise<void>; letGo?: () => void }
const PARTS = `[
  { lane: 'type', label: 'headline', from: 0.5, to: 2, box: { x: 20, y: 10, w: 100, h: 20 } },
  { lane: 'layout', label: 'block', from: 1, to: 2, box: { x: 130, y: 60, w: 40, h: 40 } },
  { lane: 'camera', label: 'push in', from: 0, to: 1 },
]`
/** A dark blue ground, a white headline, an amber block, and a red line that grows with time, so no two Frames are the same. */
const scene = ({ parts = PARTS, block = '#f0a726', gated = false } = {}) => `<canvas id="c" width="192" height="108"></canvas>
<script>
window.TOTAL = 2
${parts && `window.PARTS = ${parts}`}
window.draws = 0
const g = document.getElementById('c').getContext('2d')
const draw = (t) => {
  window.draws++
  const box = (c, ...at) => { g.fillStyle = c; g.fillRect(...at) }
  box('#102040', 0, 0, 192, 108); box('#ffffff', 20, 10, 100, 20); box('${block}', 130, 60, 40, 40); box('#ff0000', 0, 104, 96 * t, 4)
}
window.renderAt = ${gated ? 'async (t) => { await window.gate; draw(t) }' : 'draw'}
</script>`

async function withFilm(files: Record<string, string>, run: (page: Page, dir: string) => Promise<void>, size = { w: 192, h: 108 }) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-replay-stage-'))
  for (const [name, html] of Object.entries(files)) writeFileSync(join(dir, name), html)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Replay', size, fps: 30, scenes: Object.keys(files), audio: [] }))
  const { app, page } = await launch({ project: dir })
  try {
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
const start = async (page: Page) => {
  await page.keyboard.press('r')
  await expect(key(page)).toBeFocused()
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
const near = (a: number[], b: number[], by = 4) => a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= by)
const WHITE = [255, 255, 255]
const AMBER = [240, 167, 38]
/** How far the Stage is from a Scene's own Frame at Scene time t, at its worst pixel. */
const apart = (page: Page, file: string, t: number) =>
  page.evaluate(([file, t]) => {
    const shown = document.querySelector<HTMLCanvasElement>('#replay-stage .film')!
    const w = document.querySelector<HTMLIFrameElement>(`#stage iframe[data-scene="${file}"]`)!.contentWindow as unknown as SceneWin
    w.renderAt(t)
    // Each coloured area's middle and the growing line's end: scaling softens only the edges
    const own = w.document.querySelector<HTMLCanvasElement>('#c')!.getContext('2d')!
    const g = shown.getContext('2d')!
    let worst = 0
    for (const [x, y] of [[5, 5], [70, 20], [150, 80], [96 * t - 4, 106], [96 * t + 4, 106], [185, 50]]) {
      const [a, b] = [own.getImageData(Math.round(x), y, 1, 1).data, g.getImageData(Math.round(((Math.round(x) + 0.5) / 192) * shown.width), Math.round(((y + 0.5) / 108) * shown.height), 1, 1).data]
      for (let i = 0; i < 4; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]))
    }
    return worst
  }, [file, t] as const)
const draws = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLIFrameElement>('#stage iframe')].map((f) => (f.contentWindow as unknown as SceneWin).draws))
const chips = (page: Page) => page.locator('#replay-now .chips span').allTextContents()

test('pieces come one by one over a soft picture, and each Scene ends as its true Frame; no Scene draws meanwhile', async () => {
  await withFilm({ 'one.html': scene(), 'two.html': scene({ block: '#00c060' }) }, async (page) => {
    await start(page)
    const before = await draws(page)
    await pass(page, 1.2) // no piece yet: the soft picture, whole and opaque
    let [head, block] = await colours(page, HEAD, BLOCK)
    expect(near(head, WHITE, 60)).toBe(false)
    expect(near(block, AMBER, 40)).toBe(false)
    expect([head[3], block[3]]).toEqual([255, 255])
    expect(await chips(page)).toEqual(['scenes one.html'])

    await pass(page, 0.58) // 1.78 s: the headline is on its way, not there
    const [end, under] = await colours(page, [115, 14], [50, 34]) // from the left and below, so its place is not filled yet
    expect(near(end, WHITE, 60)).toBe(false)
    expect(near(under, WHITE)).toBe(true)
    expect(await chips(page)).toEqual(['scenes one.html', 'type headline'])

    await pass(page, 0.4) // 2.18 s: in its place, the block still to come
    ;[head, block] = await colours(page, HEAD, BLOCK)
    expect(near(head, WHITE)).toBe(true)
    expect(near(block, AMBER, 40)).toBe(false)

    await pass(page, 1) // 3.18 s: all of it. The Scene's own Frame 49: both Parts on from 1 s to 2 s, 65% of the way
    expect(await chips(page)).toEqual(['scenes one.html', 'type headline', 'layout block'])
    expect(await draws(page)).toEqual(before) // made only from pictures
    expect(await apart(page, 'one.html', 49 / 30)).toBeLessThanOrEqual(4)

    await pass(page, 3.5) // 6.68 s, the end of the second Scene
    expect(near((await colours(page, BLOCK))[0], [0, 192, 96])).toBe(true)
    expect(await apart(page, 'two.html', 49 / 30)).toBeLessThanOrEqual(4)

    await pass(page, 0.8) // 7.48 s: back at the start, the first Frame of the film
    expect(await apart(page, 'one.html', 0)).toBeLessThanOrEqual(4)
    await pass(page, 0.3)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play')
    await expect(page.locator('#replay-stage .film')).toBeHidden() // the film itself
  })
})

test('what is being placed is named beside the picture, never on it: every shape of film, both windows', async () => {
  const long = `[{ lane: 'layout', label: 'a coffee machine with a long name', from: 0, to: 2, box: { x: 30, y: 50, w: 40, h: 40 } }, { lane: 'type', label: 'Our coffee shop is almost open', from: 0, to: 2, box: { x: 5, y: 5, w: 90, h: 20 } }]`
  for (const size of [{ w: 108, h: 192 }, { w: 108, h: 108 }, { w: 192, h: 108 }]) {
    const sized = (html: string) => html.replace('width="192" height="108"', `width="${size.w}" height="${size.h}"`)
    await withFilm({ 'the-first-pour.html': sized(scene({ parts: long })), 'two.html': sized(scene({ parts: long })) }, async (page) => {
      await expect(page.locator('#part-lanes button')).toHaveCount(4) // both Scenes are open
      for (const window of [{ width: 1000, height: 600 }, { width: 1280, height: 900 }]) {
        await page.setViewportSize(window)
        await start(page)
        await pass(page, 0.4)
        await expect(page.locator('#replay-now .badge')).toBeVisible() // it is called a replay from the first key on
        await pass(page, 2.8)
        const where = `${size.w} x ${size.h} in ${window.width} x ${window.height}`
        expect(await chips(page), where).toHaveLength(3)
        const seen = await page.evaluate(() => {
          const rect = (el: Element) => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left, top, right, bottom } }
          const all = [...document.querySelectorAll('#replay-now .chips span, #replay-now .badge')].filter((el) => el.checkVisibility())
          return { film: rect(document.querySelector('#stage')!), row: rect(document.querySelector('#replay-now')!.parentElement!), all: all.map(rect), badge: rect(document.querySelector('#replay-now .badge')!), last: document.querySelector('#replay-now .chips span:last-child')!.checkVisibility() }
        })
        expect(seen.last, `the newest is named, ${where}`).toBe(true)
        expect(seen.all.length, where).toBeGreaterThan(1)
        for (const [i, r] of seen.all.entries()) {
          expect(r.bottom <= seen.film.top || r.right <= seen.film.left || r.left >= seen.film.right, `${i} off the picture, ${where}`).toBe(true)
          expect([r.left >= seen.row.left, r.right <= seen.row.right, r.top >= seen.row.top - 1, r.bottom <= seen.row.bottom + 1], `${i} in the row, ${where}`).toEqual([true, true, true, true])
          expect(r.right - r.left, `${i} wide enough to read, ${where}`).toBeGreaterThan(36)
          if (i) expect(r.left, `${i} beside the one before, ${where}`).toBeGreaterThanOrEqual(seen.all[i - 1].right)
        }
        await page.keyboard.press('Escape')
        await expect(page.locator('#replay-now')).toBeHidden()
        await expect(page.locator('#note')).toBeVisible()
      }
    }, size)
  }
})

test('a Part with no box has no piece; a Scene without Parts shows its picture; a broken Scene its error', async () => {
  const noBox = `[{ lane: 'type', label: 'loose', from: 0, to: 1 }]`
  await withFilm({ 'one.html': scene({ parts: noBox }), 'two.html': scene({ parts: '' }) }, async (page) => {
    await start(page)
    await pass(page, 1.2)
    expect(near((await colours(page, HEAD))[0], WHITE)).toBe(true)
    expect(await chips(page)).toEqual(['scenes one.html'])
    await pass(page, 3.8)
    expect(near((await colours(page, BLOCK))[0], AMBER)).toBe(true)
    expect(await chips(page)).toEqual(['scenes two.html'])
  })
  await withFilm({ 'one.html': scene(), 'two.html': scene().replace('const draw = (t) => {', 'const draw = (t) => { if (t > 1) throw new Error("no ink")') }, async (page) => {
    await start(page)
    await pass(page, 2.2)
    expect(near((await colours(page, HEAD))[0], WHITE)).toBe(true)
    await expect(page.locator('#stage .error')).toHaveCount(0)
    await pass(page, 4.3)
    await expect(page.locator('#replay-stage .film')).toBeHidden()
    await expect(page.locator('#stage .error')).toContainText('no ink')
  })
})

test('the key waits for the pictures: the Stage says so, Escape leaves, and the film is as it was', async () => {
  await withFilm({ 'one.html': scene(), 'two.html': scene({ gated: true }) }, async (page) => {
    const gate = (shut: boolean) =>
      page.evaluate((shut) => {
        const w = document.querySelector<HTMLIFrameElement>('#stage iframe[data-scene="two.html"]')!.contentWindow as unknown as SceneWin
        if (shut) w.gate = new Promise<void>((r) => (w.letGo = r))
        else w.letGo!()
      }, shut)
    const time = () => page.locator('#time').textContent()
    await gate(true)
    const was = await time()
    await page.keyboard.press('r')
    await expect(page.locator('#replay-stage')).toContainText('Getting your film ready')
    await expect(page.locator('#replay-stage')).toContainText('1 of 2 Scenes')
    await expect(key(page)).toBeHidden()
    for (const press of ['Enter', 'Space', 'r']) await page.keyboard.press(press) // nothing to press yet
    await pass(page, 2)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'empty')
    await page.keyboard.press('Escape')
    await expect(page.locator('#main')).not.toHaveAttribute('data-replay')
    await expect(page.locator('#replay-stage')).toBeHidden()
    expect(await time()).toBe(was)

    // Again while the last picture is still being drawn: it takes its turn, then the key is there
    await page.keyboard.press('r')
    await expect(page.locator('#replay-stage')).toContainText('Getting your film ready')
    await expect(key(page)).toBeHidden()
    await gate(false)
    await expect(key(page)).toBeFocused()
    await expect(page.locator('#replay-stage')).not.toContainText('Getting your film ready')
    await page.keyboard.press('Enter')
    await pass(page, 2.2)
    expect(near((await colours(page, HEAD))[0], WHITE)).toBe(true)
    await page.keyboard.press('Escape')
    // The page behind is back at its own Frame, not the picture's: the red line has no length at 0 s
    await expect.poll(() => page.evaluate(() => [...(document.querySelector<HTMLIFrameElement>('#stage iframe.current')!.contentDocument!.querySelector('canvas')!).getContext('2d')!.getImageData(20, 106, 1, 1).data])).toEqual([16, 32, 64, 255])
  })
})

test('in the smallest window the Timeline says it is a replay, clear of the play buttons, for a tall film too', async () => {
  const tall = scene({ parts: '' }).replace('width="192" height="108"', 'width="108" height="192"')
  await withFilm({ 'one.html': tall }, async (page) => {
    await page.setViewportSize({ width: 1000, height: 700 })
    await start(page)
    for (const [wait, step] of [[1, 'build'], [6.2, 'back']] as const) {
      await pass(page, wait)
      await expect(page.locator('#main')).toHaveAttribute('data-replay', step)
      await expect(page.locator('#replay-state')).toBeVisible()
      const [words, back] = await page.evaluate(() => {
        return [document.querySelector('#replay-state')!.getBoundingClientRect().right, document.querySelector('#back')!.getBoundingClientRect().left]
      })
      expect(words).toBeGreaterThan(0)
      expect(words).toBeLessThan(back)
    }
  }, { w: 108, h: 192 })
})

test('a save makes new pictures', async () => {
  await withFilm({ 'one.html': scene() }, async (page, dir) => {
    await start(page)
    await pass(page, 5)
    expect(near((await colours(page, BLOCK))[0], AMBER)).toBe(true)
    writeFileSync(join(dir, 'one.html'), scene({ block: '#8000ff' }))
    await expect(page.locator('#main')).not.toHaveAttribute('data-replay')
    await expect(page.locator('#code .ln', { hasText: '#8000ff' })).toBeAttached()
    await start(page)
    await pass(page, 5)
    expect(near((await colours(page, BLOCK))[0], [128, 0, 255])).toBe(true)
  })
})

test('R while the film plays starts over, with the pictures it has', async () => {
  await withFilm({ 'one.html': scene() }, async (page) => {
    await start(page)
    const at = 3.2 // the headline is in its place, the block is not
    await pass(page, at)
    const first = await colours(page, HEAD, BLOCK)
    await pass(page, 7.7 - at)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play')
    await expect(page.locator('#replay-stage .film')).toBeHidden()
    await start(page)
    await pass(page, at)
    expect(await colours(page, HEAD, BLOCK)).toEqual(first)
    expect(near(first[0], WHITE)).toBe(true)
  })
})

test('with reduced motion a piece fades in where it belongs', async () => {
  await withFilm({ 'one.html': scene({ block: '#00ff00' }) }, async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await start(page)
    // One Scene of 2 s, so the block's 1 s is halfway: 4.22 s after the key
    await pass(page, 4.1)
    const green = async () => (await colours(page, BLOCK))[0][1]
    const seen = [await green()]
    for (let i = 0; i < 7; i++) (await pass(page, 0.05), seen.push(await green()))
    for (const [i, g] of seen.entries()) if (i) expect(g).toBeGreaterThanOrEqual(seen[i - 1] - 1)
    expect(new Set(seen).size).toBeGreaterThan(4) // little by little, in one place
    expect(seen.at(-1)! - seen[0]).toBeGreaterThan(60)
    // and the same for its edge: nothing comes from the side
    expect((await colours(page, [128, 80]))[0][1]).toBeLessThan(200)
  })
})
