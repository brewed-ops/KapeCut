import { expect, test, type Locator, type Page } from '@playwright/test'
import { boxOf } from './box'
import { launch } from './launch'
import { native, open, pick } from './menu'
import { wav } from './wav'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The Library's picture tiles and the Scenes grid (#69).

const sceneHtml = (color: string, wide = 192) => `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = document.getElementById('c')
  c.width = 2 * Math.round((${wide} * k) / 2)
  c.height = 2 * Math.round((108 * k) / 2)
  const g = c.getContext('2d')
  window.TOTAL = 0.5
  window.renderAt = () => { g.fillStyle = '${color}'; g.fillRect(0, 0, c.width, c.height) }
</script>`
const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff']
// 16:9 Scenes of 0.5 s (15 Frames) each: a.html, b.html...
function project(count = 5, more: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-library-'))
  const scenes = Array.from({ length: count }, (_, i) => `${'abcde'[i % 5]}${i < 5 ? '' : Math.floor(i / 5)}.html`)
  scenes.forEach((f, i) => writeFileSync(join(dir, f), sceneHtml(COLORS[i % 5])))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Library', size: { w: 192, h: 108 }, fps: 30, scenes, ...more }))
  return dir
}
async function withApp(dir: string, run: (page: Page, app: Awaited<ReturnType<typeof launch>>['app']) => Promise<void>) {
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1280, height: 720 })
    await run(page, app)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const readJson = (dir: string, file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const order = (dir: string) => (readJson(dir).scenes as string[]).map((f) => f.replace('.html', '')).join('')
const shown = async (page: Page) => (await page.locator('#scene-list .name').allTextContents()).map((n) => n.replace(/^\d+\s+|\.html$/g, '')).join('')
const tile = (page: Page, file: string) => page.locator(`#file-list li[data-file="${file}"]`)
const scene = (page: Page, i: number) => page.locator('#scene-list > li').nth(i)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', ...args], { timeout: 60_000 })
/** The colour in the middle of a tile's picture; null while there is none. */
const colour = (at: Locator) =>
  at.locator('.pic :is(img, canvas)').evaluateAll(([el]) => {
    const size = el instanceof HTMLImageElement ? el.naturalWidth : (el as HTMLCanvasElement | undefined)?.width
    if (!size) return null
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    const g = c.getContext('2d')!
    g.drawImage(el as HTMLCanvasElement, 0, 0, 1, 1)
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => Math.round(v / 255)).join('')
  })
/** Drags with the real mouse, so what the browser picks up under it is what a user drags. x: how far across the target. */
async function drag(page: Page, from: Locator, to: Locator, x = 0.5) {
  const [a, b] = [await boxOf(from), await boxOf(to)]
  await page.mouse.move(a.x + a.width * 0.3, a.y + a.height * 0.7)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width * 0.3 + 8, a.y + a.height * 0.7, { steps: 3 })
  await page.mouse.move(b.x + b.width * x, b.y + b.height / 2, { steps: 5 })
  await page.mouse.up()
}

test('the Library shows a picture of images and videos, the wave of audio, an icon and the name of the rest', async () => {
  const dir = project(1)
  ffmpeg('-i', 'color=c=red:s=64x64', '-frames:v', '1', join(dir, 'red.png'))
  ffmpeg('-i', 'color=c=blue:s=64x64:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'film.mp4'))
  writeFileSync(join(dir, 'tone.wav'), wav(1))
  writeFileSync(join(dir, 'brief.pdf'), 'pdf')
  for (const n of [10, 11]) writeFileSync(join(dir, `long-lines-${n}.json`), '{}')
  writeFileSync(join(dir, 'broken.png'), 'png')
  await withApp(dir, async (page) => {
    await page.locator('#files-all').click()
    await expect.poll(() => colour(tile(page, 'red.png'))).toBe('100')
    await expect.poll(() => colour(tile(page, 'film.mp4'))).toBe('001')
    await expect(tile(page, 'red.png')).toHaveAttribute('title', /red\.png/)
    await expect(tile(page, 'tone.wav').locator('.pic path')).toHaveAttribute('d', /L/)
    await tile(page, 'tone.wav').scrollIntoViewIfNeeded()
    await expect(tile(page, 'tone.wav').locator('.name')).toBeInViewport()
    // A picture that cannot be drawn says what it is, as any other file does.
    for (const f of ['brief.pdf', 'broken.png']) {
      await expect(tile(page, f).locator('.pic .kind-icon')).toBeVisible()
      const name = await boxOf(tile(page, f).locator('.name'))
      expect(name.width, f).toBeGreaterThan(30)
      expect(name.height, f).toBeGreaterThan(8)
    }
    // A name too long for its tile gives way in its middle: the end tells two files apart.
    const end = tile(page, 'long-lines-11.json').locator('.part').last()
    await expect(end).toHaveText('1.json')
    expect(await end.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= el.closest('li')!.getBoundingClientRect().right)).toBe(true)
    // Saved again, a tile shows the new picture.
    ffmpeg('-i', 'color=c=lime:s=64x64', '-frames:v', '1', join(dir, 'red.png'))
    await tile(page, 'red.png').scrollIntoViewIfNeeded()
    await expect.poll(() => colour(tile(page, 'red.png'))).toBe('010')
    ffmpeg('-i', 'color=c=blue:s=64x64', '-frames:v', '1', join(dir, 'broken.png'))
    await expect.poll(() => colour(tile(page, 'broken.png'))).toBe('001')
  })
})

test('an audio tile drags onto the Timeline with the mouse', async () => {
  const dir = project(3)
  writeFileSync(join(dir, 'tone.wav'), wav(1))
  await withApp(dir, async (page) => {
    await expect(tile(page, 'tone.wav').locator('.pic path')).toHaveAttribute('d', /L/)
    await drag(page, tile(page, 'tone.wav'), page.locator('#strips'))
    await expect.poll(() => readJson(dir).audio?.map((a: { file: string }) => a.file)).toEqual(['tone.wav'])
    await expect(page.locator('#files-status')).toBeEmpty() // the picture in it was not dropped as a file
  })
})

test('Scenes reorder by drag: project.json has the order, Notes stay with their Scenes and so does the picture on screen', async () => {
  const dir = project(5, { mine: 'kept' })
  const T = '2026-12-29T10:00:00.000Z'
  const note = { n: 1, text: 'Bigger', done: false, scene: 'a.html', sceneTime: 0.2, time: 0.2, frame: 6, point: { x: 50, y: 50 }, created: T, updated: T }
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ version: 1, next: 2, notes: [note] }))
  await withApp(dir, async (page) => {
    await seek(page, 6 / 30) // on a.html
    await drag(page, scene(page, 0), scene(page, 2), 0.9) // after c
    await expect.poll(() => order(dir)).toBe('bcade')
    await expect.poll(() => shown(page)).toBe('bcade')
    expect(readJson(dir).mine).toBe('kept')
    await expect(page.locator('#frame-no')).toHaveText('F 36')
    await expect(page.locator('#scene-name')).toHaveText('a')
    await expect(scene(page, 2).locator('button').first()).toHaveAttribute('aria-current', 'true')
    // The Note's marker is over a.html's new place; its file is as it was.
    const [marker, strip] = [await boxOf(page.locator('#note-lane .marker')), await boxOf(page.locator('#strips > div').nth(2))]
    expect(marker.x + marker.width / 2).toBeGreaterThan(strip.x)
    expect(marker.x + marker.width / 2).toBeLessThan(strip.x + strip.width)
    expect(readJson(dir, 'notes.json').notes).toEqual([note])

    await drag(page, scene(page, 4), scene(page, 0), 0.1) // the last to the front, past the Scene on screen
    await expect.poll(() => order(dir)).toBe('ebcad')
    await expect(page.locator('#frame-no')).toHaveText('F 51')
    await expect(page.locator('#scene-name')).toHaveText('a')
    // While it is held a bar marks the gap it would land in, and none where nothing would change.
    const [held, over] = [await boxOf(scene(page, 0)), await boxOf(scene(page, 3))]
    await page.mouse.move(held.x + 10, held.y + 18)
    await page.mouse.down()
    await page.mouse.move(held.x + 18, held.y + 18, { steps: 3 })
    await page.mouse.move(over.x + 5, over.y + 10, { steps: 3 })
    await page.mouse.move(over.x + 6, over.y + 10) // a dragover arrives with the move after it; a real drag repeats them
    await expect(scene(page, 3)).toHaveClass('drop-before')
    await page.mouse.move(held.x + 38, held.y + 18, { steps: 3 })
    await page.mouse.move(held.x + 37, held.y + 18)
    await expect(page.locator('#scene-list :is(.drop-before, .drop-after)')).toHaveCount(0)
    await page.mouse.up()
    // Dropped where it already is, or outside the grid: nothing moves.
    const before = readFileSync(join(dir, 'project.json'), 'utf8')
    await drag(page, scene(page, 1), scene(page, 0), 0.9)
    await drag(page, scene(page, 1), page.locator('#strips'))
    await expect(page.locator('#scene-list :is(.drop-before, .drop-after)')).toHaveCount(0)
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
  })
})

test('the keyboard and the Scene menu move a Scene: every press counts, the focus stays on it, the ends hold', async () => {
  const dir = project()
  await withApp(dir, async (page, app) => {
    await scene(page, 1).locator('button').first().focus()
    for (let i = 0; i < 2; i++) await page.keyboard.press('Alt+ArrowRight')
    await expect.poll(() => order(dir)).toBe('acdbe')
    await expect.poll(() => shown(page)).toBe('acdbe')
    await expect(scene(page, 3).locator('button').first()).toBeFocused()
    for (let i = 0; i < 6; i++) await page.keyboard.press('Alt+ArrowLeft') // three are past the start
    await expect.poll(() => order(dir)).toBe('bacde')
    await expect(scene(page, 0).locator('button').first()).toBeFocused()

    // The Scene on screen is second now, so its own item is not greyed; the last tile's key does nothing, and back works.
    await scene(page, 4).locator('button').first().focus()
    await page.keyboard.press('Alt+ArrowRight')
    await page.keyboard.press('Alt+ArrowLeft')
    await expect.poll(() => order(dir)).toBe('baced')
    await page.keyboard.press('Alt+ArrowRight')
    await expect.poll(() => shown(page)).toBe('bacde')

    // The menu moves the Scene on screen: a.html, still at its first Frame.
    await expect(page.locator('#scene-name')).toHaveText('a')
    await pick(page, 'Clip', 'Move clip later')
    await expect.poll(() => shown(page)).toBe('bcade')
    await expect(page.locator('#scene-name')).toHaveText('a')
    for (const want of ['bacde', 'abcde']) {
      await pick(page, 'Clip', 'Move clip earlier')
      await expect.poll(() => shown(page)).toBe(want)
    }
    await expect(page.locator('#scene-name')).toHaveText('a')
    // Greyed for the Scene on screen, the key still moves another one that has the focus.
    await scene(page, 1).locator('button').first().focus()
    await page.keyboard.press('Alt+ArrowLeft')
    await expect.poll(() => shown(page)).toBe('bacde')
    await page.keyboard.press('Alt+ArrowRight')
    await expect.poll(() => shown(page)).toBe('abcde')
    const greyed = await open(page, 'Clip')
    await expect(greyed.getByRole('menuitem', { name: 'Move clip earlier' })).toHaveAttribute('aria-disabled', 'true')
    await expect(greyed.getByRole('menuitem', { name: 'Move clip later' })).toHaveAttribute('aria-disabled', 'false')
    await expect.poll(async () => (await native(app, 'Clip')).find((i) => i.label === 'Move clip earlier')?.enabled).toBe(false)
  })
})

test("a move that cannot be written says why: a project.json with an error, an Agent's edit at the same moment, an Export", async () => {
  const dir = project()
  await withApp(dir, async (page, app) => {
    const status = page.locator('#scenes-status')
    await expect(status).toBeHidden()
    // The Agent's edit reaches the disk before the page has heard of it: main refuses, then the page shows the new order.
    await app.evaluate(({ BrowserWindow }) => {
      const wc = BrowserWindow.getAllWindows()[0].webContents
      const send = wc.send.bind(wc)
      wc.send = (channel: string, ...args: unknown[]) => void (channel === 'fileSaved' || send(channel, ...args))
    })
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...readJson(dir), scenes: ['e.html', 'a.html', 'b.html'] }))
    await drag(page, scene(page, 0), scene(page, 1), 0.9)
    await expect(status).toHaveText('The clip order changed meanwhile. Try again')
    await expect.poll(() => shown(page)).toBe('eab')
    expect(order(dir)).toBe('eab')
    await drag(page, scene(page, 0), scene(page, 1), 0.9)
    await expect.poll(() => order(dir)).toBe('aeb')
    await expect(status).toBeHidden()

    writeFileSync(join(dir, 'project.json'), '{ nope')
    await drag(page, scene(page, 0), scene(page, 1), 0.9)
    await expect(status).toHaveText('project.json has an error. Fix it, save, then try again')
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe('{ nope')
  })
})

test('a page saved in two writes is offered under the Scenes, also when a newer save overtakes the second', async () => {
  const dir = project(2)
  await withApp(dir, async (page, app) => {
    const rows = page.locator('#spare-list li')
    writeFileSync(join(dir, 'new.html'), '<canvas id="c"></canvas>') // half of it: no Scene yet
    await page.locator('#files-all').click()
    await expect(tile(page, 'new.html')).toBeVisible()
    await expect(rows).toHaveCount(0)
    // Every list asked for since the second write comes only once a newer save has asked for its own.
    await app.evaluate(({ ipcMain }) => {
      const all = (ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> })._invokeHandlers
      const list = all.get('files:list')!
      const waiting: (() => void)[] = []
      let held = true
      all.set('files:list', async (...a) => {
        const files = (await list(...a)) as string[]
        if (files.includes('words.txt')) held = false
        if (held) await new Promise<void>((go) => waiting.push(go))
        for (const go of waiting.splice(0)) go()
        return files
      })
      ;(globalThis as { waits?: () => number }).waits = () => waiting.length
    })
    writeFileSync(join(dir, 'new.html'), sceneHtml('#ff00ff'))
    await expect.poll(() => app.evaluate(() => (globalThis as { waits?: () => number }).waits!())).toBeGreaterThan(0)
    writeFileSync(join(dir, 'words.txt'), 'something else')
    await expect(tile(page, 'words.txt')).toBeVisible()
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('new')
  })
})

test('a page that could not be read when it was saved is looked at again with the next save', async () => {
  const dir = project(2)
  await withApp(dir, async (page) => {
    await page.evaluate(() => {
      const w = window as any
      const fetch = w.fetch
      w.fetch = (url: string, init?: RequestInit) => (String(url).endsWith('new.html') && !w.readable ? Promise.resolve(new Response('Cannot read', { status: 500 })) : fetch(url, init))
    })
    writeFileSync(join(dir, 'new.html'), sceneHtml('#ff00ff'))
    await page.locator('#files-all').click()
    await expect(tile(page, 'new.html')).toBeVisible()
    await page.evaluate(() => ((window as any).readable = true))
    writeFileSync(join(dir, 'words.txt'), 'something else')
    await expect(page.locator('#spare-list li')).toContainText('new')
  })
})

test('while an Export runs no Scene moves', async () => {
  const dir = project(2)
  await withApp(dir, async (page, app) => {
    await expect(scene(page, 0)).toHaveAttribute('draggable', 'true')
    // Held at its save dialog.
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = (() => new Promise((r) => ((globalThis as any).answer = () => r({ canceled: true, filePath: '' })))) as unknown as typeof dialog.showSaveDialog
    })
    await page.locator('#export').click()
    await expect(scene(page, 0)).toHaveAttribute('draggable', 'false')
    await expect.poll(() => app.evaluate(() => typeof (globalThis as any).answer), { timeout: 15_000 }).toBe('function')
    await scene(page, 0).locator('button').first().focus()
    await page.keyboard.press('Alt+ArrowRight')
    const menu = await open(page, 'Clip')
    await expect(menu.getByRole('menuitem', { name: 'Move clip later' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await app.evaluate(() => (globalThis as any).answer())
    await expect(scene(page, 0)).toHaveAttribute('draggable', 'true')
    expect(order(dir)).toBe('ab')
    await scene(page, 0).locator('button').first().focus()
    await page.keyboard.press('Alt+ArrowRight')
    await expect.poll(() => order(dir)).toBe('ba')
  })
})

test('the current Scene is outlined; a broken one stands out and its error is readable', async () => {
  const dir = project()
  writeFileSync(join(dir, 'c.html'), sceneHtml('#0000ff', 300))
  await withApp(dir, async (page) => {
    const list = page.locator('#scene-list')
    const outline = () =>
      list.evaluate((el) => {
        const css = getComputedStyle(el, '::before')
        return { style: css.outlineStyle, at: css.translate, size: `${css.width} ${css.height}` }
      })
    const place = (i: number) => scene(page, i).evaluate((el: HTMLElement) => ({ style: 'solid', at: `${el.offsetLeft}px ${el.offsetTop}px`, size: `${el.offsetWidth}px ${el.offsetHeight}px` }))
    await expect(async () => expect(await outline()).toEqual(await place(0))).toPass({ timeout: 5000 })
    await seek(page, 2.1) // d.html, on the second row: the broken c.html before it holds 1 s
    await expect(async () => expect(await outline()).toEqual(await place(3))).toPass({ timeout: 5000 })

    const [good, bad] = [scene(page, 1), scene(page, 2)]
    await expect(bad.locator('.badge .ico')).toBeVisible()
    await expect(good.locator('.badge')).toBeHidden()
    await expect(bad.locator('button').first()).toHaveAttribute('title', /Scene canvas is 300x108/)
    await bad.locator('button').first().click()
    await expect(page.locator('#stage .error')).toContainText('Scene canvas is 300x108, Project Design size is 192x108')
    const [a, b] = [await boxOf(good), await boxOf(bad)]
    expect([b.width, b.height].map(Math.round)).toEqual([a.width, a.height].map(Math.round))
  })
})

for (const [w, h] of [[1280, 720], [1000, 600]])
  test(`both grids scroll to their last tile at ${w} x ${h}`, async () => {
    const dir = project(60)
    for (let i = 0; i < 40; i++) writeFileSync(join(dir, `sound-${String(i).padStart(2, '0')}.txt`), 'x')
    await withApp(dir, async (page) => {
      await page.setViewportSize({ width: w, height: h })
      await page.locator('#files-all').click()
      await expect(scene(page, 59)).toBeAttached()
      for (const [list, last] of [['#file-list', page.locator('#file-list > li').last()], ['#scene-list', scene(page, 59)]] as const) {
        const box = await boxOf(page.locator(list))
        expect(box.height, list).toBeGreaterThan(40)
        const bottom = async () => ((await boxOf(last)).y + (await boxOf(last)).height)
        expect(await bottom(), list).toBeGreaterThan(box.y + box.height)
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await page.mouse.wheel(0, 5000)
        await expect.poll(bottom, { message: list }).toBeLessThanOrEqual(box.y + box.height)
      }
      const [side, timeline] = [await boxOf(page.locator('.side')), await boxOf(page.locator('#timeline'))]
      expect(side.y + side.height).toBeLessThanOrEqual(timeline.y)
    })
  })
