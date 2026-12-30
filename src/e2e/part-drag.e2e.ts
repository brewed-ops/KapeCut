import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { item, native, open, pick } from './menu'
import { wav } from './wav'

// Parts moved and trimmed on the Timeline (#102, ADR 0015). 30 fps, 192 x 108. In a Scene made with kcParts the card is red
// from 1 to 2 s, at the left; the bar is blue from 0.5 to 1.5 s, at the right. window.same: it is still the page it was.
const RED = [255, 0, 0]
const BLUE = [0, 0, 255]
const INK = [0, 0, 0]
const scene = (more = '') => `<canvas id="c" width="192" height="108"></canvas><script src="kc-parts.js"></script><script>
  const c = document.getElementById('c')
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  Object.assign(c, { width: 2 * Math.round(96 * k), height: 2 * Math.round(54 * k) })
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k)
  window.TOTAL = 4
  window.renderAt = kcParts([
    { id: 'card', lane: 'layout', label: 'card', from: 1, to: 2 },
    { id: 'bar', lane: 'layout', label: 'bar', from: 0.5, to: 1.5 },
    { id: 'words', lane: 'type', label: 'words', from: 2.5, to: 3 }, ${more}
  ], (t, { card, bar }) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 192, 108)
    if (card.on) { g.fillStyle = '#f00'; g.fillRect(0, 0, 96, 108) }
    if (bar.on) { g.fillStyle = '#00f'; g.fillRect(96, 0, 96, 108) }
  })
</script>`
const OLD = `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 2; window.renderAt = () => {}; window.PARTS = [{ lane: 'type', label: 'old', from: 0.5, to: 1.5 }]</script>`

type Run = (page: Page, dir: string, app: ElectronApplication) => Promise<void>
async function withFilm(run: Run, { scenes = ['a.html'], audio = [], more = {}, onLaunch, page: html = scene() }: { scenes?: unknown[]; audio?: unknown[]; more?: object; onLaunch?: (app: ElectronApplication) => unknown; page?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-drag-'))
  writeFileSync(join(dir, 'a.html'), html)
  writeFileSync(join(dir, 'old.html'), OLD)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'tone.wav'), wav(0.5))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Drag', size: { w: 192, h: 108 }, fps: 30, scenes, audio, ...more }))
  const { app, page } = await launch({ project: dir, onLaunch })
  try {
    await run(page, dir, app)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const edits = (dir: string) => (existsSync(join(dir, 'edits.json')) ? JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8')).scenes['a.html'] : undefined)
const clip = (page: Page, label: string, n = 0) => page.locator('#part-lanes button', { hasText: label }).nth(n)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const frame = (page: Page) => page.locator('#frame-no')
/** The colours at the left and the right of the Stage. */
const stage = (page: Page) =>
  page.evaluate(() => {
    const g = document.querySelector<HTMLIFrameElement>('iframe.current')!.contentDocument!.querySelector('canvas')!.getContext('2d')!
    return [48, 144].map((x) => Array.from(g.getImageData(x, 54, 1, 1).data.slice(0, 3)))
  })
const pps = (page: Page) => page.locator('#tl-track').evaluate((el) => el.getBoundingClientRect().width / Number(document.querySelector('#total')!.textContent!.match(/[\d.]+/)![0]))
/** Presses on a clip (its middle, or an end) and moves by seconds of film; the button stays down. */
async function hold(page: Page, label: string, by: number, { end, n = 0, px = 0 }: { end?: 'from' | 'to'; n?: number; px?: number } = {}) {
  const box = await boxOf(clip(page, label, n))
  const x = end === 'from' ? box.x + 3 : end === 'to' ? box.x + box.width - 3 : box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + by * (await pps(page)) + px, y, { steps: 6 })
}
/** Where a clip is drawn, in seconds of film. */
const span = async (page: Page, label: string, n = 0) => {
  const [c, t, k] = [await boxOf(clip(page, label, n)), await boxOf(page.locator('#tl-track')), await pps(page)]
  return [(c.x - t.x) / k, (c.x + c.width - t.x) / k].map((s) => Math.round(s * 10) / 10)
}
const snapOff = (page: Page) => page.locator('#snap').click()
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
const undoName = async (app: ElectronApplication) => (await native(app, 'Edit'))[0].label

test('the Stage and the clip follow a drag on the Frame shown, letting go saves one step, Escape leaves all as it was', () =>
  withFilm(async (page, dir, app) => {
    await snapOff(page)
    await seek(page, 2.5) // after the card
    await page.evaluate(() => void ((document.querySelector<HTMLIFrameElement>('iframe.current')!.contentWindow as any).same = true))
    expect(await stage(page)).toEqual([INK, INK])
    await hold(page, 'card', 1)
    expect(await stage(page)).toEqual([RED, INK])
    expect(await span(page, 'card')).toEqual([2, 3])
    await expect(frame(page)).toHaveText('F 75')
    expect(edits(dir)).toBeUndefined() // nothing is saved yet
    await page.keyboard.press('Escape')
    expect(await stage(page)).toEqual([INK, INK])
    expect(await span(page, 'card')).toEqual([1, 2])
    await page.mouse.up()
    expect(edits(dir)).toBeUndefined() // unchanged

    await hold(page, 'card', 1)
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2, to: 3 } })
    expect(await stage(page)).toEqual([RED, INK])
    await expect.poll(() => undoName(app)).toBe('Undo Move Part')
    await hold(page, 'card', -0.7, { end: 'to' })
    expect(await stage(page)).toEqual([INK, INK])
    await page.mouse.up()
    await expect.poll(() => edits(dir).card.to).toBeCloseTo(2.3, 4)
    await hold(page, 'card', -0.5, { end: 'from' })
    await page.mouse.up()
    await expect.poll(() => edits(dir).card.from).toBeCloseTo(1.5, 4)
    await expect.poll(() => undoName(app)).toBe('Undo Trim Part')
    await expect(frame(page)).toHaveText('F 75')

    await undo(page)
    await expect.poll(() => edits(dir).card.from).toBe(2)
    await expect.poll(() => span(page, 'card')).toEqual([2, 2.3])
    await undo(page)
    await undo(page)
    await expect.poll(() => edits(dir)).toBeUndefined() // the first one is taken back whole
    await expect.poll(() => stage(page)).toEqual([INK, INK])
    await page.keyboard.press('Shift+ControlOrMeta+z')
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2, to: 3 } })
    await expect.poll(() => stage(page)).toEqual([RED, INK])
    expect(await page.evaluate(() => (document.querySelector<HTMLIFrameElement>('iframe.current')!.contentWindow as any).same)).toBe(true)
    await expect(page.locator('#agent-status, #files-status').filter({ hasText: 'edits.json' })).toHaveCount(0)

    // Dragged back to where the Scene has it, it is no change any more.
    await hold(page, 'card', -1)
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toBeUndefined()
    await expect(clip(page, 'card')).not.toHaveClass(/edited/)
    // A click goes to its start and picks it.
    await clip(page, 'card').click()
    await expect(frame(page)).toHaveText('F 30')
    await expect(page.locator('#tl-selected')).toHaveText('1 Part selected')
  }))

test('in a cut and sped up Strip it moves at that speed, every Strip of the Scene follows, and the app says so', () =>
  withFilm(async (page, dir) => {
    await snapOff(page)
    await expect(clip(page, 'card', 1)).toBeVisible()
    expect(await span(page, 'card', 1)).toEqual([4.3, 4.8]) // 4 + (1 - 0.4) / 2
    await seek(page, 4.9) // Scene time 2.2
    expect(await stage(page)).toEqual([INK, INK])
    await hold(page, 'card', 0.3, { n: 1 })
    expect(await stage(page)).toEqual([RED, INK])
    expect(await span(page, 'card', 1)).toEqual([4.6, 5.1])
    expect(await span(page, 'card')).toEqual([1.6, 2.6])
    await expect(page.locator('#part-note')).toBeVisible()
    await expect(page.locator('#part-note')).toHaveText(/a\.html is in the film 2 times\. This changes all of them/)
    await expect(page.locator('#part-note-prompt')).toBeHidden()
    await page.mouse.up()
    await expect.poll(() => edits(dir)?.card.from).toBeCloseTo(1.6, 4)
    expect(edits(dir).card.to).toBeCloseTo(2.6, 4)
    await hold(page, 'card', 0.2, { n: 1, end: 'to' })
    await page.mouse.up()
    await expect.poll(() => edits(dir).card.to).toBeCloseTo(3, 4)
    await expect.poll(() => span(page, 'card')).toEqual([1.6, 3])
  }, { scenes: ['a.html', { file: 'a.html', from: 0.4, to: 3.6, speed: 2 }] }))

test('a Part keeps its row while it is dragged over another, and gets its new one when it is let go', () =>
  withFilm(async (page, dir) => {
    await snapOff(page)
    const y = async (label: string) => (await boxOf(clip(page, label))).y
    const [card, bar] = [await y('card'), await y('bar')]
    expect(card).toBeGreaterThan(bar) // both are on from 1 to 1.5 s
    await hold(page, 'card', 1.5)
    expect([await y('card'), await y('bar')]).toEqual([card, bar])
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2.5, to: 3.5 } })
    await expect.poll(async () => (await y('card')) - (await y('bar'))).toBe(0) // no more together: one row
  }))

test('Parts picked together move together; a nudge takes picked sounds along as one step; a drag catches', () =>
  withFilm(async (page, dir, app) => {
    const start = () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio[0].start
    await clip(page, 'card').click()
    await clip(page, 'bar').click({ modifiers: ['Shift'] })
    await expect(page.locator('#tl-selected')).toHaveText('2 Parts selected')
    await seek(page, 3.5)
    await hold(page, 'card', 1.5, { px: 5 }) // its end is at 3.5 s, 5 px on: the playhead
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Playhead')
    await page.mouse.up()
    await expect(page.locator('#snap-at')).toBeHidden()
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2.5, to: 3.5 }, bar: { from: 2, to: 3 } })
    await expect.poll(() => undoName(app)).toBe('Undo Move 2 Parts')
    await expect(page.locator('#tl-selected')).toHaveText('2 Parts selected')

    await page.locator('#lanes .lane').click({ modifiers: ['ControlOrMeta'] })
    await expect(page.locator('#tl-selected')).toHaveText('1 sound and 2 Parts selected')
    await page.keyboard.down('.')
    await page.keyboard.down('.')
    await page.keyboard.up('.')
    await expect.poll(() => edits(dir).bar.from).toBeCloseTo(2 + 2 / 30, 4)
    await expect.poll(start).toBeCloseTo(0.5 + 2 / 30, 4)
    expect(edits(dir).card.to).toBeCloseTo(3.5 + 2 / 30, 4)
    await expect.poll(() => undoName(app)).toBe('Undo Move 3 things')
    await undo(page)
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2.5, to: 3.5 }, bar: { from: 2, to: 3 } })
    await expect.poll(start).toBe(0.5)

    // Delete says why not, and asks nothing about the Scene. A box around clips picks them; Escape lets go.
    await page.keyboard.press('Escape')
    await clip(page, 'words').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#tl-selected')).toHaveText('1 Part selected')
    await expect(frame(page)).toHaveText('F 75')
    await page.keyboard.press('Delete')
    await expect(page.locator('#files-status')).toHaveText(/A Part belongs to its Scene/)
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.locator('#files-status')).toHaveText(/A Part is cut together with its Scene/)
    await page.keyboard.press(',')
    await expect.poll(() => edits(dir).words?.from).toBeCloseTo(2.5 - 1 / 30, 4)
    await expect(clip(page, 'words')).toBeFocused()
  }, { audio: [{ file: 'tone.wav', start: 0.5, volume: 1 }] }))

test('a drag says the time and the change, and scrolls the view when it is pulled past its side', () =>
  withFilm(async (page, dir) => {
    await snapOff(page)
    const says = page.locator('#edge-at')
    await hold(page, 'card', 1)
    await expect(says).toBeVisible()
    await expect(says).toHaveText('2.00s  +1.00s') // where it starts
    await page.keyboard.press('Escape')
    await expect(says).toBeHidden()
    await page.mouse.up()
    await hold(page, 'card', 0.5, { end: 'to' })
    await expect(says).toBeVisible()
    await expect(says).toHaveText('1.50s  +0.50s') // how long it is
    await page.keyboard.press('Escape')
    await page.mouse.up()

    await seek(page, 0)
    await page.locator('#zoom-in').click()
    await page.locator('#tl-scroll').evaluate((el) => (el.scrollLeft = 0))
    const view = await boxOf(page.locator('#tl-scroll'))
    const box = await boxOf(clip(page, 'card'))
    await page.mouse.move(box.x + 20, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(view.x + view.width - 4, box.y + box.height / 2, { steps: 4 })
    await page.mouse.move(view.x + view.width + 200, box.y + box.height / 2, { steps: 8 })
    expect(await page.locator('#tl-scroll').evaluate((el) => el.scrollLeft)).toBeGreaterThan(150)
    await expect(says).toBeVisible()
    await page.mouse.up()
    await expect.poll(() => edits(dir)?.card.from).toBeGreaterThan(2)
  }))

test('the trim keys and menu cut the picked Parts at the playhead, as one step; elsewhere they say why not', () =>
  withFilm(async (page, dir, app) => {
    await clip(page, 'card').click()
    await page.keyboard.down('Shift')
    await clip(page, 'bar').click()
    await page.keyboard.up('Shift')
    await seek(page, 1.2)
    await page.keyboard.press('Alt+BracketLeft')
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 1.2 }, bar: { from: 1.2 } })
    await expect.poll(() => undoName(app)).toBe('Undo Trim 2 Parts') // the menu hears of it after the file
    await undo(page)
    await expect.poll(() => edits(dir) ?? {}).toEqual({})
    await clip(page, 'card').click()
    await seek(page, 1.6)
    await pick(page, 'Edit', 'Trim end to the playhead')
    await expect.poll(() => edits(dir)).toEqual({ card: { to: 1.6 } })
    // Later than it ends: it stays until there. Before it starts: there is nothing to keep.
    await seek(page, 3)
    await page.keyboard.press('Alt+BracketRight')
    await expect.poll(() => edits(dir)).toEqual({ card: { to: 3 } })
    await seek(page, 0.5)
    await page.keyboard.press('Alt+BracketRight')
    await expect(page.locator('#files-status')).toHaveText(/That Part cannot end at the playhead/)
    expect(edits(dir)).toEqual({ card: { to: 3 } })
  }))

test('a changed Part has a mark, and goes back to the values of its Scene', () =>
  withFilm(async (page, dir) => {
    await snapOff(page)
    await expect(clip(page, 'card')).not.toHaveClass(/edited/)
    await open(page, 'Edit')
    await expect(item(page, "Put Part back to the Scene's values")).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    // A value KapeCut does not know, from a newer one, stays through all of it.
    writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { card: { from: 1.5, glow: 3 }, lost: { x: 1 } } } }))
    await expect(clip(page, 'card')).toHaveClass(/edited/)
    await expect(clip(page, 'card')).toHaveAttribute('aria-description', 'changed by hand')
    await hold(page, 'card', 1)
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2.5, to: 3, glow: 3 }, lost: { x: 1 } })
    await pick(page, 'Edit', "Put Part back to the Scene's values")
    await expect.poll(() => edits(dir)).toEqual({ card: { glow: 3 }, lost: { x: 1 } })
    await expect.poll(() => span(page, 'card')).toEqual([1, 2])
    await expect(clip(page, 'card')).not.toHaveClass(/edited/)
    await undo(page)
    await expect(clip(page, 'card')).toHaveClass(/edited/)
    expect(edits(dir).card).toEqual({ from: 2.5, to: 3, glow: 3 })
  }))

test('a Part that cannot be edited says so when it is dragged, and offers the prompt', () =>
  withFilm(async (page, dir, app) => {
    const had = await app.evaluate(({ clipboard }) => clipboard.readText())
    try {
      const note = page.locator('#part-note')
      await clip(page, 'old').click()
      await expect(note).toBeHidden() // a click still goes to its start, and says nothing
      await hold(page, 'old', 0.5)
      await expect(note).toContainText('"old" cannot be moved by hand yet')
      await page.mouse.up()
      await page.locator('#part-note-prompt').click()
      await expect(page.locator('#toast')).toHaveText('Prompt copied')
      expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toContain('old.html')
      await expect(note).toBeHidden()
      expect(existsSync(join(dir, 'edits.json'))).toBe(false)
    } finally {
      await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), had)
    }
  }, { scenes: ['a.html', 'old.html'] }))

test('a file it cannot read is never written over: the Part goes back and the app says why; an Agent save mid-drag is no end to it', () =>
  withFilm(async (page, dir) => {
    await snapOff(page)
    const newer = JSON.stringify({ version: 2, scenes: { mine: true } })
    writeFileSync(join(dir, 'edits.json'), newer)
    await expect(page.locator('#files-status')).toContainText('newer KapeCut')
    await hold(page, 'card', 1)
    await page.mouse.up()
    await expect(page.locator('#files-status')).toContainText('Your change was not saved')
    await expect.poll(() => span(page, 'card')).toEqual([1, 2])
    expect(readFileSync(join(dir, 'edits.json'), 'utf8')).toBe(newer)

    rmSync(join(dir, 'edits.json'))
    await seek(page, 2.5)
    await hold(page, 'card', 1)
    writeFileSync(join(dir, 'a.html'), scene(`{ id: 'extra', lane: 'light', label: 'extra', from: 0, to: 1 },`))
    // The new page is there, and has the drag; the new clip waits for its end, so nothing jumps under the pointer.
    await expect.poll(() => page.evaluate(() => (document.querySelector<HTMLIFrameElement>('iframe.current')!.contentWindow as any).PARTS?.length)).toBe(4)
    await expect.poll(() => stage(page)).toEqual([RED, INK])
    expect(await span(page, 'card')).toEqual([2, 3])
    await page.mouse.up()
    await expect(clip(page, 'extra')).toHaveCount(1)
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2, to: 3 } })
    await expect.poll(() => stage(page)).toEqual([RED, INK])
    await expect(page.locator('#files-status')).toHaveText('') // what was wrong is over
  }))

test('a Part on a Scene that holds one moment says that no time passes there', () =>
  withFilm(async (page, dir) => {
    await hold(page, 'card', 0.3)
    await page.mouse.up()
    await expect(page.locator('#files-status')).toContainText('no time passes')
    expect(edits(dir)).toBeUndefined()
  }, { scenes: [{ file: 'a.html', hold: 1.2, length: 2 }, 'old.html'] }))

test('Parts stay as they are while an Export runs, and the film that comes out has the hand edit', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-drag-out-')), 'out.mp4')
  const slow = scene().replace('g.fillStyle = \'#000\'', `if (parent.document.getElementById('export-label')?.textContent === 'Cancel') { const until = performance.now() + 20; while (performance.now() < until); } g.fillStyle = '#000'`)
  await withFilm(async (page, dir) => {
    await snapOff(page)
    await hold(page, 'card', 1)
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2, to: 3 } })
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exporting/, { timeout: 15_000 })
    await hold(page, 'card', -1)
    await page.mouse.up()
    await expect(page.locator('#files-status')).toHaveText('Change the Parts once the Export is done')
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    expect(edits(dir)).toEqual({ card: { from: 2, to: 3 } })
  }, { page: slow, onLaunch: answerSave(out) })
  const at = (t: number) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', out, '-frames:v', '1', '-vf', 'crop=2:2:480:540', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { timeout: 30_000 }).subarray(0, 3)]
  expect(at(2.5)[0]).toBeGreaterThan(200) // red at its new time
  expect(at(1.7)[0]).toBeLessThan(50)
  rmSync(out, { force: true })
})

test('a second finger during a drag of a Part changes nothing about it, and the Timeline is free after', () =>
  withFilm(async (page, dir) => {
    await snapOff(page)
    const other = await boxOf(clip(page, 'words'))
    await hold(page, 'card', 0.5)
    const touch = await page.context().newCDPSession(page)
    const at = { x: other.x + other.width / 2, y: other.y + other.height / 2 }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.mouse.up()
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 1.5, to: 2.5 } })
    const { width } = await boxOf(page.locator('#tl-track'))
    await page.locator('#zoom-in').click()
    await expect.poll(async () => (await boxOf(page.locator('#tl-track'))).width).toBeGreaterThan(width * 1.5)
  }))

test('a Part and a sound picked together move together, whichever is dragged, as one step; a locked sound stays', () => {
  const sound = (start: number, more = {}) => ({ file: 'tone.wav', start, volume: 1, ...more })
  const AUDIO = [sound(0.8), sound(3), sound(2, { locked: true })]
  return withFilm(async (page, dir, app) => {
    const starts = () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio.map((a: { start: number }) => a.start)
    const lane = (i: number) => page.locator('#lanes .lane').nth(i)
    const x = async (at: ReturnType<typeof lane>) => (await boxOf(at)).x
    const px = await pps(page)
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(3)
    await snapOff(page)
    const back = async () => {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(starts).toEqual([0.8, 3, 2])
      await expect.poll(() => edits(dir)).toBeUndefined()
      await expect.poll(() => span(page, 'card')).toEqual([1, 2])
      await expect.poll(async () => (await x(lane(0))) - (await x(page.locator('#tl-track')))).toBeCloseTo(0.8 * px, -0.5)
    }
    await clip(page, 'card').click()
    for (const i of [0, 2]) await lane(i).click({ modifiers: ['ControlOrMeta'] })
    await expect(page.locator('#tl-selected')).toHaveText('2 sounds and 1 Part selected')

    // By the Part: both follow the pointer
    const [part, first, last] = [await x(clip(page, 'card')), await x(lane(0)), await x(lane(2))]
    await hold(page, 'card', 0.5)
    expect((await x(clip(page, 'card'))) - part).toBeCloseTo(0.5 * px, -0.5)
    expect((await x(lane(0))) - first).toBeCloseTo(0.5 * px, -0.5)
    expect(await x(lane(2))).toBeCloseTo(last, 0)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect.poll(() => x(lane(0))).toBeCloseTo(first, 0)
    expect(starts()).toEqual([0.8, 3, 2])
    await hold(page, 'card', 0.5)
    await page.mouse.up()
    await expect.poll(starts).toEqual([expect.closeTo(1.3, 1), 3, 2])
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 1.5, to: 2.5 } })
    await expect(page.locator('#files-status')).toContainText('The locked sound stayed as it was')
    await expect.poll(async () => (await native(app, 'Edit'))[0].label).toBe('Undo Move 2 things')
    await back()

    // By the sound: as far as the first of them goes, here the sound
    const b = await boxOf(lane(0))
    const pull = async (by: number) => {
      await page.mouse.move(b.x + 12, b.y + b.height - 5)
      await page.mouse.down()
      await page.mouse.move(b.x + 12 + by * px, b.y + b.height - 5, { steps: 6 })
    }
    await pull(1)
    await expect.poll(() => span(page, 'card')).toEqual([2, 3])
    await page.mouse.up()
    await expect.poll(starts).toEqual([expect.closeTo(1.8, 1), 3, 2])
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 2, to: 3 } })
    await back()
    await pull(-1)
    await page.mouse.up()
    await expect.poll(starts).toEqual([0, 3, 2])
    await expect.poll(() => edits(dir)?.card.from).toBeCloseTo(0.2, 2)
    await back()
    await pull(1)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect.poll(() => span(page, 'card')).toEqual([1, 2])
    expect([starts(), edits(dir)]).toEqual([[0.8, 3, 2], undefined])
  }, { audio: AUDIO })
})

test('only the times of a Part go back to the Scene, from the Motion panel, and what else was changed stays', () =>
  withFilm(async (page, dir) => {
    const back = page.getByRole('button', { name: 'Put back: Times' })
    await clip(page, 'bar').click()
    await expect(page.locator('#part-controls')).toBeVisible()
    await expect(back).toBeHidden() // its times are the Scene's
    writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { card: { from: 1.5, to: 2.5, x: 20 } } } }))
    await expect.poll(() => span(page, 'card')).toEqual([1.5, 2.5])
    await clip(page, 'card').click()
    await expect(page.locator('#part-controls')).toContainText('1.50s to 2.50s')
    await back.click()
    await expect.poll(() => edits(dir)).toEqual({ card: { x: 20 } })
    await expect.poll(() => span(page, 'card')).toEqual([1, 2])
    await expect(back).toBeHidden()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => edits(dir)).toEqual({ card: { from: 1.5, to: 2.5, x: 20 } })
  }, { page: scene().replace("from: 1, to: 2 }", "from: 1, to: 2, x: 0, y: 0, w: 96, h: 108 }") }))
