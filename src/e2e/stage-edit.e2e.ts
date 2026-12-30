import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { item, native, open, pick as pickItem } from './menu'
import { pngPixel } from './scene-pixel'

// A Part changed on the Stage and in the Motion panel (#103). The card holds the words; the dot is apart from both and gives no
// easing. Boxes are in Design pixels of a 1600 x 900 film, or of a 1080 x 1920 one.
const page = (w: number, h: number) => `<canvas id="c" width="${w}" height="${h}"></canvas><script src="kc-parts.js"></script><script>
  const c = document.getElementById('c')
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  Object.assign(c, { width: 2 * Math.round(${w / 2} * k), height: 2 * Math.round(${h / 2} * k) })
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k)
  window.TOTAL = 3
  window.renderAt = kcParts([
    { id: 'ground', lane: 'light', label: 'ground', from: 0, color: '#203040' },
    { id: 'card', lane: 'layout', label: 'card', from: 0, x: 100, y: 200, w: 700, h: 500, color: '#cc0000', ease: 'calm' },
    { id: 'words', lane: 'type', text: 'Hello', from: 0, to: 2, x: 200, y: 300, w: 400, h: 120, size: 100, color: '#ffffff', ease: 'pop' },
    { id: 'dot', lane: 'layout', label: 'dot', from: 0, x: 850, y: 100, w: 100, h: 100, color: '#00cc00' },
  ], (t, { ground, card, words, dot }) => {
    g.fillStyle = ground.color; g.fillRect(0, 0, ${w}, ${h})
    for (const p of [card, dot]) if (p.on) { g.fillStyle = p.color; g.fillRect(p.x, p.y, p.w, p.h) }
    if (!words.on) return
    g.fillStyle = words.color; g.font = words.size + 'px sans-serif'; g.textBaseline = 'middle'
    g.fillText(words.text, words.x, words.y + words.h / 2)
  })
</script>`
const PAGE = page(1600, 900)
const OLD = `<canvas id="c" width="1600" height="900"></canvas><script>window.TOTAL = 2; window.renderAt = () => {}; window.PARTS = [{ lane: 'type', label: 'old', from: 0, to: 2, box: { x: 100, y: 100, w: 600, h: 300 } }]</script>`

type Run = (page: Page, dir: string, app: ElectronApplication) => Promise<void>
async function withFilm(run: Run, { w = 1600, h = 900, scenes = ['a.html'], more = {}, onLaunch }: { w?: number; h?: number; scenes?: unknown[]; more?: object; onLaunch?: (app: ElectronApplication) => unknown } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-stage-'))
  writeFileSync(join(dir, 'a.html'), page(w, h))
  writeFileSync(join(dir, 'old.html'), OLD)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Stage', size: { w, h }, fps: 30, scenes, ...more }))
  const { app, page: p } = await launch({ project: dir, onLaunch })
  try {
    await run(p, dir, app)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const edits = (dir: string) => (existsSync(join(dir, 'edits.json')) ? JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8')).scenes['a.html'] : undefined)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const clip = (page: Page, label: string) => page.locator('#part-lanes button', { hasText: label }).first()
const tag = (page: Page) => page.locator('#part-stage .tag .name')
const frames = (page: Page) => page.locator('#part-stage .frame')
const guides = (page: Page) => page.locator('#part-stage .guide:visible')
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
const undoName = async (app: ElectronApplication) => (await native(app, 'Edit'))[0].label
/** Where a Design pixel of the film is in the window. */
async function at(page: Page, x: number, y: number, w = 1600) {
  const s = await boxOf(page.locator('#stage'))
  return [s.x + (x * s.width) / w, s.y + (y * s.width) / w] as const
}
const click = async (page: Page, x: number, y: number, w?: number) => page.mouse.click(...(await at(page, x, y, w)))
/** Presses at a Design pixel and moves to another; the button stays down. */
async function drag(page: Page, from: [number, number], to: [number, number], w?: number) {
  await page.mouse.move(...(await at(page, ...from, w)))
  await page.mouse.down()
  await page.mouse.move(...(await at(page, ...to, w)), { steps: 6 })
}
/** The picture's colour at a Design pixel. */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => Array.from(document.querySelector<HTMLIFrameElement>('iframe.current')?.contentDocument?.querySelector('canvas')?.getContext('2d')?.getImageData(x, y, 1, 1).data.slice(0, 3) ?? []), [x, y]) // none while a saved page opens
const [RED, GREEN, GROUND] = [[204, 0, 0], [0, 204, 0], [32, 48, 64]]
const control = (page: Page, name: string) => page.locator('#part-controls').getByLabel(name, { exact: true })

test('a click on the Stage picks the Part, the same as on the Timeline; a second click takes the one under it', () =>
  withFilm(async (page) => {
    await page.mouse.move(...(await at(page, 250, 350)))
    await expect(page.locator('#part-stage .over')).toBeVisible() // what a click would take
    await click(page, 250, 350)
    await expect(tag(page)).toHaveText('Hello')
    await expect(clip(page, 'Hello')).toHaveClass(/picked/)
    await expect(page.locator('#tl-selected')).toHaveText('1 Part selected')
    await expect(page.locator('#motion-part')).toHaveText('Hello')
    await expect(page.locator('#part-stage .handle:visible')).toHaveCount(4)
    // It lies on the card, and says so.
    await expect(page.locator('#part-stage .next')).toHaveText('1 of 2')
    await page.waitForTimeout(450) // not a double click
    await click(page, 250, 350)
    await expect(tag(page)).toHaveText('card')
    await expect(page.locator('#part-stage .next')).toHaveText('2 of 2')
    await page.locator('#part-stage .next').click()
    await expect(tag(page)).toHaveText('Hello')

    await clip(page, 'dot').click()
    await expect(tag(page)).toHaveText('dot')
    await expect(page.locator('#part-stage .next')).toBeHidden()
    await click(page, 1300, 800) // nothing is there
    await expect(frames(page)).toHaveCount(0)
    await expect(page.locator('#tl-selected')).toHaveText('Nothing selected')
    await seek(page, 2.5) // the words are gone
    await click(page, 250, 350)
    await expect(tag(page)).toHaveText('card')
  }))

test('a drag moves it with the picture, on the Frame shown; Escape leaves it; letting go is one step', () =>
  withFilm(async (page, dir, app) => {
    await page.locator('#snap').click()
    await seek(page, 1)
    await drag(page, [900, 150], [1200, 550])
    await expect(tag(page)).toHaveText('1150, 500')
    expect(await pixel(page, 1200, 550)).toEqual(GREEN)
    expect(await pixel(page, 900, 150)).toEqual(GROUND)
    expect(edits(dir)).toBeUndefined()
    await page.keyboard.press('Escape')
    expect(await pixel(page, 900, 150)).toEqual(GREEN)
    await page.mouse.up()
    expect(edits(dir)).toBeUndefined() // unchanged

    await drag(page, [900, 150], [1200, 550])
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 1150, y: 500 } })
    await expect.poll(() => undoName(app)).toBe('Undo Move Part')
    await expect(page.locator('#frame-no')).toHaveText('F 30')
    // Past the edge it stays to be got hold of.
    await drag(page, [1200, 550], [1590, 550])
    await page.mouse.move(...(await at(page, 3000, 550)))
    await page.mouse.up()
    await expect.poll(() => edits(dir).dot.x).toBeGreaterThan(1500)
    expect(edits(dir).dot.x).toBeLessThan(1600)
    await undo(page)
    await undo(page)
    await expect.poll(() => edits(dir)).toBeUndefined()
    await expect.poll(() => pixel(page, 900, 150)).toEqual(GREEN)
  }))

test('it catches on the middle, the edges and the safe zone, with a line that says which; Alt skips it', async () => {
  await withFilm(async (page, dir) => {
    await drag(page, [900, 150], [803, 453]) // its middle, 3 px off the film's
    await expect(guides(page)).toHaveText(['Middle', 'Middle'])
    await page.keyboard.down('Alt')
    await page.mouse.move(...(await at(page, 804, 454)))
    await expect(guides(page)).toHaveCount(0)
    await page.keyboard.up('Alt')
    await page.mouse.move(...(await at(page, 803, 453)))
    await page.mouse.up()
    await expect(guides(page)).toHaveCount(0)
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 750, y: 400 } })
    await drag(page, [800, 450], [54, 846])
    await expect(guides(page)).toHaveText(['Edge', 'Edge'])
    // The lines and their names are whole, at the very edge too.
    const s = await boxOf(page.locator('#stage'))
    for (const b of await page.locator('#part-stage .guide:visible, #part-stage .guide:visible span').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(b.left >= s.x && b.top >= s.y && b.right <= s.x + s.width + 0.5 && b.bottom <= s.y + s.height + 0.5).toBe(true)
    }
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 0, y: 800 } })
  })
  await withFilm(async (page, dir) => {
    await page.keyboard.press('s') // off until the user turns it on
    await expect(page.locator('#zone')).toBeVisible()
    await drag(page, [900, 150], [905, 1204], 1080) // its foot by TikTok's 1260, clear of the wider right side it cannot reach
    await expect(guides(page).filter({ hasText: 'Safe zone' })).toHaveCount(1)
    await page.mouse.up()
    await expect.poll(() => edits(dir)?.dot.y).toBe(1160)
    await page.keyboard.press('s') // a zone that does not show is not caught on
    await drag(page, [900, 1210], [900, 1206], 1080)
    await expect(guides(page).filter({ hasText: 'Safe zone' })).toHaveCount(0)
    await page.mouse.up()
  }, { w: 1080, h: 1920, more: { platforms: ['tiktok'] } })
})

test('a corner sizes it: a card freely, words with their letters, Shift the other way', () =>
  withFilm(async (page, dir, app) => {
    await page.locator('#snap').click()
    const corner = (name: string) => boxOf(page.locator(`#part-stage .handle.${name}`)).then((b) => [b.x + b.width / 2, b.y + b.height / 2] as const)
    const pull = async (name: string, dx: number, dy: number, shift = false) => {
      const [[x, y], [x0, y0], [x1, y1]] = [await corner(name), await at(page, 0, 0), await at(page, dx, dy)]
      await page.mouse.move(x, y)
      await page.mouse.down()
      if (shift) await page.keyboard.down('Shift')
      await page.mouse.move(x + x1 - x0, y + y1 - y0, { steps: 5 })
      await page.mouse.up()
      if (shift) await page.keyboard.up('Shift')
    }
    const near = async (part: string, want: Record<string, number>) => {
      for (const [key, v] of Object.entries(want)) await expect.poll(() => Math.abs((edits(dir)?.[part]?.[key] ?? NaN) - v), `${part}.${key} near ${v}`).toBeLessThanOrEqual(2)
    }
    await click(page, 900, 150)
    await pull('se', 100, 50)
    await near('dot', { w: 200, h: 150 })
    expect(edits(dir).dot).not.toHaveProperty('x')
    await expect.poll(() => undoName(app)).toBe('Undo Size Part')
    await pull('nw', -50, -50)
    await near('dot', { x: 800, y: 50, w: 250, h: 200 })

    await click(page, 250, 350)
    await pull('se', 200, 60)
    await near('words', { w: 600, h: 180, size: 150 })
    await undo(page)
    await expect.poll(() => edits(dir).words).toBeUndefined()
    await expect(control(page, 'Width')).toHaveValue('400') // the page has it too, so the corner is where it was
    await pull('se', 200, 0, true)
    await near('words', { w: 600 })
    expect(edits(dir).words).not.toHaveProperty('size')
  }))

test('the arrow keys move it by a pixel, with Shift by ten, and step Frames again once the Stage is left', () =>
  withFilm(async (page, dir, app) => {
    await click(page, 900, 150)
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 851 } })
    await page.keyboard.press('Shift+ArrowDown')
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 851, y: 110 } })
    await page.keyboard.down('ArrowLeft')
    for (let i = 0; i < 4; i++) await page.keyboard.down('ArrowLeft')
    await page.keyboard.up('ArrowLeft')
    await expect.poll(() => edits(dir).dot.x).toBe(846)
    await expect(page.locator('#frame-no')).toHaveText('F 0')
    await undo(page) // the held key is one step
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 851, y: 110 } })
    await expect.poll(() => undoName(app)).toBe('Undo Move Part')
    // One pressed right after an undo, before the page has it, goes on from where that puts it.
    await page.evaluate((mac) => {
      const press = (key: string, code: string, more = {}) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...more }))
      press('z', 'KeyZ', mac ? { metaKey: true } : { ctrlKey: true })
      press('ArrowRight', 'ArrowRight')
    }, process.platform === 'darwin')
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 852 } })
    await undo(page)
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 851 } })
    await page.keyboard.press('Shift+ArrowDown')
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 851, y: 110 } })
    await page.keyboard.press('Delete')
    await expect(page.locator('#files-status')).toHaveText(/A Part belongs to its Scene/)
    await page.keyboard.press('Escape')
    await expect(frames(page)).toHaveCount(0)
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('#frame-no')).toHaveText('F 1')
    expect(edits(dir)).toEqual({ dot: { x: 851, y: 110 } })
  }))

test('a key pressed while edits.json is read again is not lost', () =>
  withFilm(async (page, dir) => {
    await click(page, 900, 150)
    await page.evaluate(() => {
      const text = Response.prototype.text
      const w = window as unknown as { reads: number }
      w.reads = 0
      Response.prototype.text = async function () {
        const said = await text.call(this)
        if (this.url.endsWith('/edits.json')) (w.reads++, await new Promise((done) => setTimeout(done, 500)))
        return said
      }
    })
    const reads = (n: number) => page.waitForFunction((n) => (window as unknown as { reads: number }).reads === n, n)
    for (const n of [1, 2]) {
      await page.keyboard.press('ArrowRight')
      await reads(n) // the file is read, and the page has not taken it yet
    }
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 853 } })
  }))

test('its name stands clear of the corners, on a thin box and on one as large as the picture', () =>
  withFilm(async (page, dir) => {
    for (const card of [{ x: 100, y: 700, w: 700, h: 4 }, { x: 0, y: 0, w: 1600, h: 900 }]) {
      writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { card } } }))
      await clip(page, 'card').click()
      await expect(control(page, 'Height')).toHaveValue(String(card.h))
      const t = await boxOf(page.locator('#part-stage .tag'))
      for (const corner of await page.locator('#part-stage .handle:visible').all()) {
        const c = await boxOf(corner)
        const [x, y] = [c.x + c.width / 2, c.y + c.height / 2]
        expect(x + 6 <= t.x || x - 6 >= t.x + t.width || y + 6 <= t.y || y - 6 >= t.y + t.height, `${card.h} high: ${x}, ${y} and ${JSON.stringify(t)}`).toBe(true)
      }
    }
  }))

test('an Agent save while it is dragged is no end to it; during an Export nothing of it changes', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-stage-out-')), 'out.mp4')
  await withFilm(async (page, dir) => {
    await page.locator('#snap').click()
    await drag(page, [900, 150], [1200, 550])
    // Slow during the Export only, so that there is time to press something.
    const slow = `if (parent.document.getElementById('export-label')?.textContent === 'Cancel') { const until = performance.now() + 20; while (performance.now() < until); }`
    writeFileSync(join(dir, 'a.html'), PAGE.replace('#203040', '#000040').replace('g.fillStyle = ground.color', `${slow} g.fillStyle = ground.color`))
    await expect.poll(() => pixel(page, 1500, 850)).toEqual([0, 0, 64])
    await expect(tag(page)).toHaveText('1150, 500')
    expect(await pixel(page, 1200, 550)).toEqual(GREEN)
    await page.mouse.move(...(await at(page, 1210, 550)))
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 1160, y: 500 } })

    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exporting/, { timeout: 15_000 })
    await page.getByRole('group', { name: 'Colours of the film' }).getByRole('button').first().click()
    await expect(page.locator('#files-status')).toHaveText('Change the Parts once the Export is done')
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    expect(edits(dir)).toEqual({ dot: { x: 1160, y: 500 } })
  }, { onLaunch: answerSave(out) })
  rmSync(out, { force: true })
})

test('two picked move together; one picked on the Timeline is dragged from under another', () =>
  withFilm(async (page, dir) => {
    await page.locator('#snap').click()
    await click(page, 700, 650)
    await page.keyboard.down('Shift')
    await click(page, 250, 350)
    await page.keyboard.up('Shift')
    await expect(frames(page)).toHaveCount(2)
    await expect(tag(page)).toHaveText('2 Parts')
    await expect(page.locator('#part-stage .handle:visible')).toHaveCount(0)
    await expect(page.locator('#part-controls')).toContainText('2 Parts are picked')
    await drag(page, [250, 350], [350, 400])
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ card: { x: 200, y: 250 }, words: { x: 300, y: 350 } })
    await undo(page)
    await expect.poll(() => edits(dir)).toBeUndefined()

    await clip(page, 'card').click()
    await drag(page, [250, 350], [350, 400])
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ card: { x: 200, y: 250 } })
  }))

test('words are typed on the Stage and in the panel, and ones that do not fit are seen at once', () =>
  withFilm(async (page, dir, app) => {
    const pop = page.locator('#words-pop')
    await page.mouse.dblclick(...(await at(page, 250, 350)))
    await expect(pop.locator('textarea')).toBeFocused()
    await page.keyboard.type('Now a much longer line')
    await expect(clip(page, 'Now a much')).toBeVisible() // the film has it as it is typed
    await expect(page.locator('#words-past')).toBeVisible()
    expect(edits(dir)).toBeUndefined()
    await page.keyboard.press('Escape')
    await expect(pop).toBeHidden()
    await expect(clip(page, 'Hello')).toBeVisible()
    expect(edits(dir)).toBeUndefined()

    await page.keyboard.press('Enter') // the Stage has the focus
    await page.keyboard.type('Hi all')
    await expect(page.locator('#words-past')).toBeHidden()
    await page.keyboard.press('Enter')
    await expect.poll(() => edits(dir)).toEqual({ words: { text: 'Hi all' } })
    await expect.poll(() => undoName(app)).toBe('Undo Change words')

    await control(page, 'Words').fill('Hi all of you out there')
    await expect(page.locator('#part-controls .past')).toBeVisible()
    await expect(tag(page)).toHaveText('Words go past their box')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.press('Enter')
    await expect.poll(() => edits(dir).words.text).toBe('Hi all of you out there\n')
    await expect(page.locator('#play-state')).toHaveText('Paused')
    // Smaller letters fit.
    await control(page, 'Text').fill('30')
    await page.keyboard.press('Enter')
    await expect(page.locator('#part-controls .past')).toBeHidden()
    await expect(tag(page)).toHaveText('Hi all of you out there')
    await page.getByRole('button', { name: 'Put back: Words' }).click()
    await expect.poll(() => edits(dir)).toEqual({ words: { size: 30 } })
    await expect(control(page, 'Words')).toHaveValue('Hello')
    await expect(page.getByRole('button', { name: 'Put back: Words' })).toBeHidden()
    await undo(page)
    await expect.poll(() => edits(dir).words.text).toBe('Hi all of you out there\n')
  }))

test('the panel has only what the Part gives; colour and easing change with one click', () =>
  withFilm(async (page, dir, app) => {
    await click(page, 700, 650)
    const [film, eases] = [page.getByRole('group', { name: 'Colours of the film' }).getByRole('button'), page.getByRole('group', { name: 'Easing' }).getByRole('button')]
    await expect(page.locator('#part-controls .row .head > span')).toHaveText(['Place', 'Colour', 'Easing', 'Points'])
    await expect(page.locator('#part-controls label')).toHaveText(['Left', 'Top', 'Width', 'Height'])
    await expect(film).toHaveCount(4)
    await film.nth(3).click()
    await expect.poll(() => edits(dir)).toEqual({ card: { color: '#00cc00' } })
    expect(await pixel(page, 700, 650)).toEqual(GREEN)
    await expect(film.filter({ has: page.locator(':scope[aria-pressed="true"]') }).or(page.locator('#part-controls .film [aria-pressed="true"]'))).toHaveCount(1)
    await control(page, 'Colour as a hex code').fill('123')
    await page.keyboard.press('Enter')
    await expect.poll(() => edits(dir).card.color).toBe('#112233')
    await control(page, 'Any other colour').evaluate((el: HTMLInputElement) => ((el.value = '#445566'), el.dispatchEvent(new Event('input')), el.dispatchEvent(new Event('change'))))
    await expect.poll(() => edits(dir).card.color).toBe('#445566')
    await control(page, 'Colour as a hex code').fill('red')
    await page.keyboard.press('Enter')
    await expect(page.locator('#files-status')).toContainText('That is no colour code')
    expect(edits(dir).card.color).toBe('#445566')

    await expect(eases).toHaveText(['spring', 'pop', 'settle', 'calm'])
    await expect(eases.nth(3)).toHaveAttribute('aria-pressed', 'true')
    const dot = () => eases.nth(1).locator('i').evaluate((el) => getComputedStyle(el).translate)
    await expect.poll(dot).toMatch(/^96%/) // they ran once as the panel came
    const rest = await dot()
    await eases.nth(1).hover()
    await expect.poll(dot).not.toBe(rest) // it runs along its curve
    await expect.poll(dot).toBe(rest)
    await eases.nth(1).click()
    await expect.poll(() => edits(dir).card.ease).toBe('pop')
    await expect.poll(() => undoName(app)).toBe('Undo Change easing')

    await click(page, 900, 150)
    await expect(page.locator('#part-controls .row .head > span')).toHaveText(['Place', 'Colour', 'Points'])
    await control(page, 'Left').fill('99999')
    await page.keyboard.press('Enter')
    await expect(page.locator('#files-status')).toContainText('Left was not changed')
    await expect(control(page, 'Left')).toHaveValue('850')
    await clip(page, 'ground').click()
    await expect(page.locator('#part-controls .row .head > span')).toHaveText(['Colour'])
    await clip(page, 'Hello').click()
    await seek(page, 2.5)
    await expect(page.locator('#part-controls')).toContainText('Not on screen now')
    await page.getByRole('button', { name: 'Go to it' }).click()
    await expect(page.locator('#frame-no')).toHaveText('F 30')
    await expect(frames(page)).toHaveCount(1)
  }))

test('a click for a Note stays one, and no frame is in a Note picture, a thumbnail or the exported film', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-stage-out-')), 'out.mp4')
  await withFilm(async (page, dir) => {
    await click(page, 900, 150)
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 851 } })
    await page.keyboard.press('n')
    await expect(frames(page)).toHaveCount(0)
    await click(page, 700, 650)
    await page.locator('#note-pop textarea').fill('Here')
    await page.keyboard.press('Enter')
    await expect(page.locator('#note-list li')).toHaveCount(1)
    await expect(clip(page, 'dot')).toHaveClass(/picked/) // the Note's click picked nothing
    await expect(frames(page)).toHaveCount(1)
    const isRed = (px: number[]) => px.every((v, i) => Math.abs(v - RED[i]) < 12)
    expect((await pngPixel(page, 'notes/note-1.png', 851, 101)).slice(-3).every((v, i) => Math.abs(v - GREEN[i]) < 12)).toBe(true)
    await click(page, 700, 650)
    await expect(tag(page)).toHaveText('card')
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const frame = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-frames:v', '1', '-vf', 'scale=1600:900', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24, timeout: 30_000 })
    for (const [x, y] of [[104, 450], [450, 204], [796, 450], [104, 204]]) expect(isRed([...frame.subarray((y * 1600 + x) * 3, (y * 1600 + x) * 3 + 3)]), `${x},${y}`).toBe(true)
  }, { onLaunch: answerSave(out) })
  rmSync(out, { force: true })
})

test('a Part that cannot be edited says so and offers the prompt; a Replay build has the Stage to itself', () =>
  withFilm(async (page, dir) => {
    await click(page, 900, 150)
    await expect(frames(page)).toHaveCount(1)
    await page.keyboard.press('r')
    await expect(page.locator('#main')).toHaveAttribute('data-replay', /./)
    await expect(page.locator('#part-stage')).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(page.locator('#main')).not.toHaveAttribute('data-replay', /./)
    await expect(frames(page)).toHaveCount(1)

    await seek(page, 3.5)
    await click(page, 300, 200)
    await expect(page.locator('#part-note')).toBeVisible()
    await expect(page.locator('#part-note')).toContainText('"old" cannot be moved by hand yet')
    await expect(page.locator('#part-note-prompt')).toBeVisible()
    await expect(page.locator('#motion-locked')).toBeVisible()
    expect(edits(dir)).toBeUndefined()
  }, { scenes: ['a.html', 'old.html'] }))

for (const [w, h] of [[1600, 900], [1080, 1920]] as const)
  test(`${w} x ${h}: at every window size the handles and the panel are whole, and the Stage brings the controls forward`, () =>
    withFilm(async (page, dir) => {
      writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { words: { x: -200, y: -20, text: 'A line much too long for the box it is in' }, card: { x: 0, y: 0, w, h } } } }))
      await expect(clip(page, 'A line much')).toBeVisible()
      for (const [width, height] of [[1440, 900], [1000, 600]]) {
        await page.setViewportSize({ width, height })
        // The Stage is laid out a moment after the window: until then a click lands where it was.
        await page.waitForFunction((width) => innerWidth === width, width)
        let was = ''
        await expect.poll(async () => was === (was = JSON.stringify(await boxOf(page.locator('#stage')))), { intervals: [100] }).toBe(true)
        for (const [label, x, y] of [['A line', 150, 80], ['card', w - 60, h - 60]] as const) {
          await click(page, w / 2, h - 30, w)
          await click(page, x, y, w)
          await expect(page.locator('#motion-part')).toContainText(label)
          await expect(page.locator('#part-controls')).toBeVisible()
          const s = await boxOf(page.locator('#stage'))
          const parts = await page.locator('#part-stage .handle:visible, #part-stage .tag').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))
          expect(parts).toHaveLength(5)
          for (const b of parts) {
            const inset = b.width === 22 ? 5 : 0 // of a corner, what is drawn
            expect(b.left + inset >= s.x - 0.5 && b.top + inset >= s.y - 0.5 && b.right - inset <= s.x + s.width + 0.5 && b.bottom - inset <= s.y + s.height + 0.5, `${width} ${label} ${JSON.stringify(b)}`).toBe(true)
          }
          const cut = await page.locator('#part-controls, #part-controls :is(.row, label, .eases button, .eases .name, .head)').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className || el.textContent))
          expect(cut).toEqual([])
          if (width === 1440) expect(await page.locator('#part-controls').evaluate((el) => el.scrollHeight - el.clientHeight - (el.querySelector<HTMLElement>('.past:not([hidden])')?.offsetHeight ?? 0)), 'all of it shows').toBeLessThanOrEqual(4)
          expect(await page.locator('#motion > .titlebar').first().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        }
      }
    }, { w, h }))

for (const way of ['the menu', 'the key, in a drag'] as const)
  test(`an Export asked for by ${way} while a value is not kept yet has what is saved, and the Stage shows that`, async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'kapecut-stage-out-')), 'out.mp4')
    await withFilm(async (page, dir, app) => {
      await click(page, 150, 250)
      await expect(control(page, 'Left')).toHaveValue('100')
      if (way === 'the menu') {
        await control(page, 'Left').fill('300') // typed, not left
        await expect.poll(() => pixel(page, 950, 650)).toEqual(RED)
        await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find((i) => i.label === 'File')!.submenu!.items.find((i) => i.label === 'Export...')!.click())
      } else {
        await drag(page, [150, 250], [350, 250])
        await expect.poll(() => pixel(page, 950, 650)).toEqual(RED)
        await page.keyboard.press('ControlOrMeta+e')
        await page.mouse.up()
      }
      await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
      const x = edits(dir)?.card?.x ?? 100
      if (way === 'the menu') expect(x).toBe(300) // typed words are kept, as when the field is left
      await expect(control(page, 'Left')).toHaveValue(String(x))
      const has = x > 200 ? RED : GROUND
      await expect.poll(() => pixel(page, 950, 650)).toEqual(has)
      const film = [...execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-frames:v', '1', '-vf', 'scale=1600:900,crop=2:2:950:650', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { timeout: 30_000 }).subarray(0, 3)]
      expect(film.map((v, i) => Math.abs(v - has[i]) < 30)).toEqual([true, true, true])
    }, { onLaunch: answerSave(out) })
    rmSync(out, { force: true })
  })

test('Edit the Part, in the Edit menu, opens the Motion panel at the first field of the picked Part', () =>
  withFilm(async (page, dir) => {
    await open(page, 'Edit')
    await expect(item(page, 'Edit the Part')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await clip(page, 'dot').click()
    await page.setViewportSize({ width: 1000, height: 600 }) // the side panels share one column as tabs
    await page.getByRole('tab', { name: 'Notes' }).click()
    await expect(page.locator('#motion')).toBeHidden()
    await pickItem(page, 'Edit', 'Edit the Part')
    await expect(control(page, 'Left')).toBeFocused()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('900')
    await page.keyboard.press('Enter')
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: 900 } })
    await clip(page, 'Hello').click()
    await pickItem(page, 'Edit', 'Edit the Part')
    await expect(control(page, 'Words')).toBeFocused()
  }))

test('a second finger on the Stage during a drag is no end to it', () =>
  withFilm(async (page, dir) => {
    await drag(page, [900, 150], [1000, 250])
    const touch = await page.context().newCDPSession(page)
    const [x, y] = await at(page, 300, 600)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.mouse.move(...(await at(page, 1100, 350)), { steps: 3 })
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ dot: { x: expect.closeTo(1050, -1), y: expect.closeTo(300, -1) } })
  }))
