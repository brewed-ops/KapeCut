import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { boxOf } from './box'
import { launch } from './launch'
import { item, open, pick } from './menu'
import { wav } from './wav'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// One selection for Strips and sounds, and the commands on it (#94).

const scene = `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>`
const CUT = { file: 'b.html', from: 0.5 }
const sound = (file: string, start: number) => ({ file, start, volume: 1 })
const START = { name: 'Select', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', CUT, 'c.html', 'd.html'], audio: [sound('x.wav', 0.5), sound('y.wav', 1.2)] }
type Film = { scenes: unknown[]; audio: { file: string; start: number }[] }
function project(more: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-select-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...START, ...more }))
  for (const s of 'abcd') writeFileSync(join(dir, `${s}.html`), scene)
  for (const s of ['x.wav', 'y.wav']) writeFileSync(join(dir, s), wav(0.4))
  return dir
}
const read = (dir: string): Film & Record<string, unknown> => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const save = (dir: string, json: unknown) => writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
const strip = (page: Page, i: number) => page.locator('#strips > div').nth(i)
const lane = (page: Page, i: number) => page.locator('#lanes .lane').nth(i)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
/** What is picked, as a screen reader hears it: the Strips' places, the sounds', and the line that says how many. */
const picked = (page: Page) =>
  page.evaluate(() => [
    [...document.querySelectorAll('#strips > div')].flatMap((el, i) => (el.getAttribute('aria-selected') === 'true' ? [i] : [])),
    [...document.querySelectorAll('#lanes .lane')].flatMap((el, i) => (el.getAttribute('aria-valuetext')!.endsWith(', selected') ? [i] : [])),
    document.querySelector('#tl-selected')!.textContent,
  ])
const isPicked = (page: Page, ...want: unknown[]) => expect.poll(() => picked(page)).toEqual(want)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
async function withFilm(run: (page: Page, dir: string, app: ElectronApplication) => Promise<void>, more?: object, ready?: (dir: string) => void) {
  const dir = project(more)
  ready?.(dir)
  const { app, page } = await launch({ project: dir })
  try {
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(2)
    await run(page, dir, app)
  } finally {
    await app.close()
  }
}

test('click, Shift, Mod, a drag around things, Select all and Escape; it is read out, and the keys do it too', () =>
  withFilm(async (page) => {
    await strip(page, 1).click()
    await isPicked(page, [1], [], '1 clip selected')
    await expect(page.locator('#scene-name')).toHaveText('b') // a click still goes there
    await strip(page, 3).click({ modifiers: ['Shift'] })
    await isPicked(page, [1, 2, 3], [], '3 clips selected')
    await strip(page, 2).click({ modifiers: ['ControlOrMeta'] })
    await lane(page, 1).click({ modifiers: ['ControlOrMeta'] })
    await isPicked(page, [1, 3], [1], '2 clips and 1 sound selected')
    await expect(page.locator('#scene-name')).toHaveText('b') // adding to it moves nothing
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('#frame-no')).not.toHaveText('F 45')
    await page.keyboard.press('Escape')
    await isPicked(page, [], [], 'Nothing selected')
    await page.keyboard.press('ControlOrMeta+a')
    await isPicked(page, [0, 1, 2, 3], [0, 1], '4 clips and 2 sounds selected')

    // From free room in the second sound's Lane up over the first: only what the box touches. The playhead stays.
    const [first, second] = [await boxOf(lane(page, 0)), await boxOf(lane(page, 1))]
    const at = await page.locator('#frame-no').textContent()
    const drag = async (to: { x: number; y: number }) => {
      await page.mouse.move(first.x + 5, second.y + second.height / 2)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 5 })
    }
    await drag({ x: first.x + 40, y: first.y + 5 })
    await expect(page.locator('#tl-around')).toBeVisible()
    await isPicked(page, [], [0], '1 sound selected')
    await page.mouse.up()
    await expect(page.locator('#tl-around')).toBeHidden()
    await isPicked(page, [], [0], '1 sound selected')
    await expect(page.locator('#frame-no')).toHaveText(at!)
    // Escape in the middle of one gives back what was picked.
    const s = await boxOf(strip(page, 0))
    await drag({ x: s.x + 5, y: s.y + 5 })
    await isPicked(page, [0], [0], '1 clip and 1 sound selected')
    await page.keyboard.press('Escape')
    await isPicked(page, [], [0], '1 sound selected')
    await page.mouse.up()
    await isPicked(page, [], [0], '1 sound selected')
    // A click on free room goes there and lets go of it.
    await page.mouse.click(first.x + 5, second.y + second.height / 2)
    await isPicked(page, [], [], 'Nothing selected')

    // No mouse: Tab stops at one Strip, the arrows go on, Enter picks.
    await strip(page, 0).focus()
    await page.keyboard.press('ArrowRight')
    await expect(strip(page, 1)).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+Enter')
    await isPicked(page, [1, 2], [], '2 clips selected')
    await lane(page, 0).focus()
    await page.keyboard.press('ControlOrMeta+Enter')
    await isPicked(page, [1, 2], [0], '2 clips and 1 sound selected')
  }))

test('sounds picked together move together, by drag, arrow and nudge, each one step; none goes before the start', () =>
  withFilm(async (page, dir) => {
    const starts = () => read(dir).audio.map((a) => a.start)
    // The file has an undo a moment before the page has read it again.
    const drawn = () => expect.poll(() => page.locator('#lanes .lane').evaluateAll((els) => els.map((el) => Number(el.getAttribute('aria-valuenow'))))).toEqual(starts())
    const drag = async (i: number, by: number) => {
      await drawn()
      await expect.poll(() => lane(page, i).evaluate((el) => el.getAnimations().length)).toBe(0)
      const b = await boxOf(lane(page, i))
      await page.mouse.move(b.x + 40, b.y + b.height / 2)
      await page.mouse.down()
      await page.mouse.move(b.x + 40 + by, b.y + b.height / 2, { steps: 6 })
    }
    await lane(page, 0).click()
    await lane(page, 1).click({ modifiers: ['Shift'] })
    const other = (await boxOf(lane(page, 0))).x
    await drag(1, 90)
    expect((await boxOf(lane(page, 0))).x).toBeGreaterThan(other + 60) // it shows while they move
    await page.mouse.up()
    await expect.poll(starts).not.toEqual([0.5, 1.2])
    const [a, b] = starts()
    expect(b).toBeGreaterThan(1.2)
    expect(b - a).toBeCloseTo(0.7, 5)
    await isPicked(page, [], [0, 1], '2 sounds selected')
    await undo(page)
    await expect.poll(starts).toEqual([0.5, 1.2])
    await drawn()

    // Far to the left: the first stops at the start, the other keeps its distance.
    await drag(1, -900)
    await page.mouse.up()
    await expect.poll(starts).toEqual([0, 0.7])
    await undo(page)
    await expect.poll(starts).toEqual([0.5, 1.2])
    await drawn()

    await page.keyboard.press('.')
    await expect.poll(starts).toEqual([expect.closeTo(0.5 + 1 / 30, 5), expect.closeTo(1.2 + 1 / 30, 5)])
    await page.keyboard.press('Shift+Comma')
    await expect.poll(starts).toEqual([expect.closeTo(0.2, 5), expect.closeTo(0.9, 5)])
    await pick(page, 'Edit', 'Nudge 10 Frames later')
    await expect.poll(starts).toEqual([expect.closeTo(0.5 + 1 / 30, 5), expect.closeTo(1.2 + 1 / 30, 5)])
    for (let i = 0; i < 3; i++) await undo(page)
    await expect.poll(starts).toEqual([0.5, 1.2])
    await drawn()
    // Held down it is one step.
    for (let i = 0; i < 4; i++) await page.keyboard.down('.')
    await page.keyboard.up('.')
    await expect.poll(starts).toEqual([expect.closeTo(0.5 + 4 / 30, 5), expect.closeTo(1.2 + 4 / 30, 5)])
    await undo(page)
    await expect.poll(starts).toEqual([0.5, 1.2])
    await drawn()

    // One of them clicked is it alone, and moves alone.
    await lane(page, 1).click()
    await isPicked(page, [], [1], '1 sound selected')
    await page.keyboard.press('ArrowLeft')
    await expect.poll(starts).toEqual([0.5, expect.closeTo(1.2 - 1 / 30, 5)])
    // A Strip has no gap to be nudged into, and that is said.
    await strip(page, 0).click()
    await page.keyboard.press('.')
    await expect(page.locator('#files-status')).toContainText('only sounds are nudged')
  }))

test('sounds dragged together catch by any end of any of them, never on one another, and keep their distance', () =>
  withFilm(async (page, dir) => {
    const starts = () => read(dir).audio.map((a) => a.start)
    await lane(page, 1).click()
    await lane(page, 0).click({ modifiers: ['Shift'] })
    const b = await boxOf(lane(page, 0))
    const pps = (await page.locator('#tl-track').boundingBox())!.width / 3.5
    const to = (by: number, px: number) => page.mouse.move(b.x + 20 + by * pps + px, b.y + b.height / 2, { steps: 5 })
    await page.mouse.move(b.x + 20, b.y + b.height / 2)
    await page.mouse.down()
    await to(0.7, 3) // the first where the second was: that one has moved on
    await expect(page.locator('#snap-at')).toBeHidden()
    await to(0.9, -5) // the second one's end at the cut at 2.5 s
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Cut')
    await page.mouse.up()
    await expect(page.locator('#snap-at')).toBeHidden()
    await expect.poll(starts).toEqual([expect.closeTo(1.4, 5), expect.closeTo(2.1, 5)])
    await undo(page)
    await expect.poll(starts).toEqual([0.5, 1.2])
  }))

test('copy, cut, paste, duplicate and remove, by key and by menu, for Strips and sounds: each is one undo step', () =>
  withFilm(async (page, dir) => {
    const states: unknown[] = [read(dir)]
    const made = async (name: string, film: Film) => {
      await expect.poll(() => { const { scenes, audio } = read(dir); return { scenes, audio } }).toEqual(film)
      await open(page, 'Edit')
      await expect(item(page, `Undo ${name}`)).toBeVisible()
      await page.keyboard.press('Escape')
      states.push(read(dir))
    }
    const { scenes, audio } = START
    const later = (list: typeof audio, by: number) => list.map((a) => ({ ...a, start: expect.closeTo(a.start + by, 5) as unknown as number }))
    await open(page, 'Edit')
    for (const name of ['Cut', 'Copy', 'Paste', 'Duplicate', 'Remove from the Timeline']) await expect(item(page, name)).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')

    // Strips: a copy goes in at the cut nearest to the playhead, whole, and is what is picked then.
    await strip(page, 1).click()
    await strip(page, 2).click({ modifiers: ['Shift'] })
    await page.keyboard.press('ControlOrMeta+c')
    await expect(page.locator('#toast-text')).toHaveText('Copied')
    await seek(page, 0.2)
    await page.keyboard.press('ControlOrMeta+v')
    await made('Paste 2 clips', { scenes: [CUT, 'c.html', ...scenes], audio })
    await expect(page.locator('#strips > div')).toHaveCount(6)
    await isPicked(page, [0, 1], [], '2 clips selected')
    await page.keyboard.press('Backspace') // a Mac's delete key
    await made('Remove 2 clips', { scenes, audio })
    await isPicked(page, [], [], 'Nothing selected')
    await strip(page, 3).click()
    await pick(page, 'Edit', 'Duplicate')
    await made('Duplicate Scene', { scenes: [...scenes, 'd.html'], audio })
    await pick(page, 'Edit', 'Cut')
    await made('Cut Scene', { scenes, audio })

    // Sounds: the first lands at the playhead, the other as far from it as before.
    await lane(page, 0).click()
    await lane(page, 1).click({ modifiers: ['ControlOrMeta'] })
    await pick(page, 'Edit', 'Copy')
    await seek(page, 2)
    await pick(page, 'Edit', 'Paste')
    await made('Paste 2 sounds', { scenes, audio: [...audio, ...later(audio, 1.5)] })
    await isPicked(page, [], [2, 3], '2 sounds selected')
    await page.keyboard.press('Delete')
    await made('Remove 2 sounds', { scenes, audio })
    await lane(page, 0).click()
    await page.keyboard.press('ControlOrMeta+d')
    await made('Duplicate sound', { scenes, audio: [...audio, ...later([audio[0]], 0.4)] }) // where the first one ends

    // Both at once: the sound keeps its distance to the Strip.
    await strip(page, 1).click()
    await lane(page, 1).click({ modifiers: ['ControlOrMeta'] })
    await page.keyboard.press('ControlOrMeta+x')
    await made('Cut 2 things', { scenes: ['a.html', 'c.html', 'd.html'], audio: [audio[0], ...later([audio[0]], 0.4)] })
    await seek(page, 2)
    await page.keyboard.press('ControlOrMeta+v')
    await made('Paste 2 things', { scenes: ['a.html', 'c.html', CUT, 'd.html'], audio: [audio[0], ...later([audio[0]], 0.4), ...later([audio[1]], 1)] })

    for (const s of states.slice(0, -1).reverse()) {
      await undo(page)
      await expect.poll(() => read(dir)).toEqual(s)
    }
    // All of the film cannot go. The page redraws after the file is back: not until then is all of it there to pick.
    await expect(page.locator('#strips > div')).toHaveCount(4)
    await expect(lane(page, 1)).toHaveAttribute('aria-valuenow', String(audio[1].start))
    await page.keyboard.press('ControlOrMeta+a')
    await isPicked(page, [0, 1, 2, 3], [0, 1], '4 clips and 2 sounds selected')
    await page.keyboard.press('Delete')
    await expect(page.locator('#files-status')).toContainText('A film needs at least one clip')
    expect(read(dir)).toEqual(states[0])
  }))

const T = '2026-12-29T10:00:00.000Z'
const note = (n: number, scene: string) => ({ n, text: `On ${scene}`, done: false, scene, sceneTime: 0.7, time: 0.7, frame: 21, point: { x: 50, y: 50 }, created: T, updated: T })
const notes = (dir: string) => writeFileSync(join(dir, 'notes.json'), JSON.stringify({ version: 1, next: 4, notes: [note(1, 'a.html'), note(2, 'b.html'), note(3, 'b.html')] }))

test('a removed Strip leaves its page: the Scenes grid has it as not in the film, from where it goes back in, or to the trash with its Notes after a question', () =>
  withFilm(async (page, dir, app) => {
    await app.evaluate(({ shell }) => {
      const { rmSync } = process.getBuiltinModule('node:fs')
      shell.trashItem = async (path) => rmSync(path)
    })
    const spares = page.locator('#spare-list > li')
    await expect(page.locator('#spare-scenes')).toBeHidden()
    await strip(page, 1).click()
    await page.keyboard.press('Delete')
    await expect(spares).toHaveCount(1)
    await expect(spares.first()).toHaveText('b')
    await expect(spares.first()).toHaveAttribute('title', /^b\.html/)
    await expect(page.locator('#scene-list > li')).toHaveCount(3)
    await expect(page.locator('#delete-scene')).toBeHidden() // nothing to ask: undo brings it back
    expect(existsSync(join(dir, 'b.html'))).toBe(true)
    await expect(page.locator('#note-list li')).toHaveCount(3)
    await expect(page.locator('#file-list li[data-file="b.html"]')).toHaveCount(1) // a file of the folder, as before

    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
    await expect(page.locator('#spare-scenes')).toBeHidden()
    await pick(page, 'Edit', 'Redo Remove clip')
    await seek(page, 0)
    await spares.getByRole('button', { name: 'Put b back in the film' }).click()
    await expect.poll(() => read(dir).scenes).toEqual(['b.html', 'a.html', 'c.html', 'd.html'])
    await isPicked(page, [0], [], '1 clip selected')
    await expect(page.locator('#spare-scenes')).toBeHidden()

    await page.keyboard.press('Delete')
    await spares.getByRole('button', { name: 'Delete clip b' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete clip' })
    await expect(confirm).toContainText('Delete b and its 2 Notes?')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    expect(existsSync(join(dir, 'b.html'))).toBe(true) // unchanged
    await spares.getByRole('button', { name: 'Delete clip b' }).click()
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(confirm).toBeHidden()
    await expect(page.locator('#spare-scenes')).toBeHidden()
    expect(existsSync(join(dir, 'b.html'))).toBe(false)
    await expect.poll(() => JSON.parse(readFileSync(join(dir, 'notes.json'), 'utf8')).notes.map((n: { n: number }) => n.n)).toEqual([1])
    await open(page, 'Edit')
    await expect(item(page, 'Cannot undo Delete clip')).toBeVisible()
  }, {}, notes))

test('deleting a Scene the film shows in another place too keeps its page and Notes, says so, and can be undone', () =>
  withFilm(async (page, dir) => {
    await page.locator('#scene-list > li').nth(1).hover()
    await page.locator('#scene-list > li').nth(1).locator('.del').click()
    await expect(page.locator('#delete-scene')).toContainText('Take b out of the film here?')
    await expect(page.locator('#delete-scene')).toContainText('Undo brings it back')
    await page.locator('#delete-scene-ok').click()
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', 'b.html'])
    await expect(page.locator('#note-list li')).toHaveCount(3)
    await undo(page)
    await expect.poll(() => read(dir).scenes).toEqual(['a.html', CUT, 'b.html'])
  }, { scenes: ['a.html', CUT, 'b.html'] }, notes))

test('copying text stays copying text, in a field and marked in the window, and no text on the clipboard is taken for a film', () =>
  withFilm(async (page, dir, app) => {
    await app.evaluate(({ BrowserWindow, clipboard }) => {
      const g = globalThis as unknown as { copies: number; reads: number }
      Object.assign(g, { copies: 0, reads: 0 })
      BrowserWindow.getAllWindows()[0].webContents.copy = () => void g.copies++
      clipboard.readText = (() => (g.reads++, JSON.stringify({ scenes: ['a.html'], audio: [] }))) as unknown as typeof clipboard.readText
    })
    const count = () => app.evaluate(() => { const { copies, reads } = globalThis as unknown as { copies: number; reads: number }; return [copies, reads] })
    await page.keyboard.press('ControlOrMeta+v') // nothing copied here yet
    await strip(page, 1).click()
    await page.locator('#files-all').click() // the folder's path stands over every file
    await page.locator('#files-path').evaluate((el) => getSelection()!.selectAllChildren(el))
    await page.keyboard.press('ControlOrMeta+c')
    await expect.poll(count).toEqual([1, 0])
    await open(page, 'Edit')
    await expect(item(page, 'Paste')).toHaveAttribute('aria-disabled', 'true')
    await expect(item(page, 'Cut')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')

    await page.keyboard.press('n')
    await page.locator('#marks').click()
    const text = page.locator('#note-pop textarea')
    await text.pressSequentially('one, two. ')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Delete')
    await expect(text).toHaveValue('')
    await isPicked(page, [1], [], '1 clip selected') // no key of the field reached the film
    await page.keyboard.press('Escape')
    await expect(page.locator('#note-pop')).toBeHidden()
    await isPicked(page, [1], [], '1 clip selected') // Escape was the Note's
    expect(read(dir)).toEqual(START)
    // A click on the Timeline: Copy is for the film again.
    await strip(page, 1).click()
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => read(dir).scenes).toHaveLength(5)
    expect(await count()).toEqual([1, 0])
  }))

test("the Agent saves another list: what is picked stays on the same thing, what is gone is let go, and a file that went is not pasted", () =>
  withFilm(async (page, dir) => {
    await strip(page, 1).click()
    await lane(page, 1).click({ modifiers: ['ControlOrMeta'] })
    await page.keyboard.press('ControlOrMeta+c')
    save(dir, { ...START, scenes: ['d.html', 'c.html', CUT, 'a.html'], audio: [sound('y.wav', 3), sound('x.wav', 0.5)] })
    await isPicked(page, [2], [0], '1 clip and 1 sound selected')
    await page.keyboard.press('Delete')
    await expect.poll(() => read(dir).scenes).toEqual(['d.html', 'c.html', 'a.html'])
    expect(read(dir).audio).toEqual([sound('x.wav', 0.5)])

    await strip(page, 0).click()
    await isPicked(page, [0], [], '1 clip selected')
    save(dir, { ...START, scenes: ['c.html', 'a.html'], audio: [] })
    await isPicked(page, [], [], 'Nothing selected')
    const { rmSync } = await import('node:fs')
    rmSync(join(dir, 'b.html'))
    await page.keyboard.press('ControlOrMeta+v')
    await expect(page.locator('#files-status')).toContainText('Not pasted: b is no longer in the Project folder')
    expect(read(dir).scenes).toEqual(['c.html', 'a.html'])
  }))

test('in a low window the Edit menu scrolls: its last item is reached, and a list beside one is whole', () =>
  withFilm(async (page) => {
    await page.setViewportSize({ width: 1000, height: 600 })
    const inside = async (el: Locator) => {
      const b = (await el.boundingBox())!
      expect(b.y).toBeGreaterThanOrEqual(0)
      expect(b.y + b.height).toBeLessThanOrEqual(600)
    }
    const menu = await open(page, 'Edit')
    await inside(menu)
    await expect(item(page, 'Snapping')).not.toBeInViewport()
    await page.keyboard.press('ArrowUp')
    await expect(item(page, 'Snapping')).toBeFocused()
    await expect(item(page, 'Snapping')).toBeInViewport({ ratio: 1 })
    await item(page, 'Go to marker').hover()
    const list = page.getByRole('menu', { name: 'Go to marker', exact: true })
    await inside(list)
    expect((await list.boundingBox())!.x).toBeGreaterThan((await item(page, 'Go to marker').boundingBox())!.x + 200)
    await list.getByText('the drop').click()
    await expect(page.locator('#frame-no')).toHaveText('F 60')
  }, { markers: [{ time: 2, name: 'the drop' }] }))

test('a sound dragged while the Agent saves the list in another order is the one that moves, not one from the same file', () =>
  withFilm(async (page, dir) => {
    const [first, second] = [{ ...sound('x.wav', 0.5), to: 0.2 }, { ...sound('x.wav', 0.7), from: 0.2 }]
    await page.locator('#snap').click()
    const b = await boxOf(lane(page, 1))
    const px = (await page.locator('#tl-track').boundingBox())!.width / 3.5
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2 + px, b.y + b.height / 2, { steps: 6 })
    save(dir, { ...START, name: 'By the Agent', audio: [second, first] })
    await expect(page).toHaveTitle('By the Agent - KapeCut')
    await page.mouse.up()
    await expect.poll(() => read(dir).audio).toEqual([{ ...second, start: expect.closeTo(1.7, 1) }, first])
    // Gone meanwhile: that is said, and nothing moves.
    await lane(page, 0).hover()
    await page.mouse.down()
    await page.mouse.move(b.x + 300, b.y, { steps: 6 })
    save(dir, { ...START, audio: [first] })
    await expect(page).toHaveTitle('Select - KapeCut')
    await page.mouse.up()
    await expect(page.locator('#files-status')).toContainText('Your AI changed x.wav while you dragged')
    expect(read(dir).audio).toEqual([first])
  }, { audio: [{ ...sound('x.wav', 0.5), to: 0.2 }, { ...sound('x.wav', 0.7), from: 0.2 }] }))

test('the Scene menu lists the Scenes that are not in the film and puts one back', () =>
  withFilm(async (page, dir) => {
    await open(page, 'Clip')
    await expect(item(page, 'Put a removed clip back')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await strip(page, 2).click()
    await page.keyboard.press('Delete')
    await expect(page.locator('#spare-list li')).toHaveCount(1)
    await seek(page, 0)
    await pick(page, 'Clip', 'Put a removed clip back', 'c.html')
    await expect.poll(() => read(dir).scenes).toEqual(['c.html', 'a.html', CUT, 'd.html'])
  }))
