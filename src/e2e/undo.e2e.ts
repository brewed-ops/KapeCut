import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { answerSave, launch } from './launch'
import { item, native, open, pick } from './menu'
import { wav } from './wav'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Undo and redo of the film's edits (#91): one list in main, taken by Mod+Z, the window's Edit menu and the native one.

// Each 0.5 s. While an Export runs, its page of c.html holds its Frame at 0.2 s until openGate().
const scene = `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  Object.assign(document.getElementById('c'), { width: 2 * Math.round(54 * k), height: 2 * Math.round(96 * k) })
  window.TOTAL = 0.5
  let open; const gate = new Promise((r) => (open = r)); window.openGate = () => open()
  const exporting = () => parent.document.getElementById('export-label').textContent === 'Cancel'
  window.renderAt = async (t) => { if (location.pathname.endsWith('c.html') && t === 0.2 && exporting()) { window.held = true; await gate } }
</script>`
const START = { name: 'Undo', size: { w: 108, h: 192 }, fps: 30, scenes: ['a.html', 'b.html', 'c.html'], audio: [{ file: 'tone.wav', start: 0, volume: 1 }], mine: { kept: true } }
function project() {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-undo-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify(START))
  for (const s of START.scenes) writeFileSync(join(dir, s), scene)
  for (const s of ['tone.wav', 'click.wav']) writeFileSync(join(dir, s), wav(0.4))
  return dir
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const save = (dir: string, json: unknown) => writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
const lane = (page: Page, i = 0) => page.locator('#lanes .lane').nth(i)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
const redo = (page: Page) => page.keyboard.press('Shift+ControlOrMeta+z')
/** What the first two items of Edit say, in the window and in the native menu bar. */
const says = async (app: ElectronApplication, page: Page, ...labels: string[]) => {
  await expect.poll(async () => (await native(app, 'Edit')).slice(0, 2).map((i) => i.label)).toEqual(labels)
  const box = await open(page, 'Edit')
  await expect(box.locator(':scope > [role^="menuitem"] > .label').nth(0)).toHaveText(labels[0])
  await expect(box.locator(':scope > [role^="menuitem"] > .label').nth(1)).toHaveText(labels[1])
  await page.keyboard.press('Escape')
}
const drag = async (page: Page, by: number) => {
  const box = (await lane(page).boundingBox())!
  const [x, y] = [box.x + 20, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + by, y, { steps: 6 })
}

test('every edit is one step with its name: undo gives the file back, redo makes it again', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await says(app, page, 'Undo', 'Redo')
    const states = [read(dir)]
    const made = async (name: string) => {
      await expect.poll(() => read(dir)).not.toEqual(states.at(-1))
      await says(app, page, `Undo ${name}`, 'Redo')
      states.push(read(dir))
    }
    await drag(page, 60)
    await page.mouse.up()
    await made('Move sound')
    // A held arrow key: the first press, then its repeats.
    await lane(page).focus()
    const start = () => read(dir).audio[0].start
    const from = start()
    for (let i = 0; i < 5; i++) await page.keyboard.down('ArrowRight')
    await page.keyboard.up('ArrowRight')
    await expect.poll(start).toBeCloseTo(from + 5 / 30, 5)
    await made('Move sound')
    await pick(page, 'Sound', 'Add audio at the playhead', 'click.wav')
    await made('Add sound')
    await expect(lane(page, 1)).toBeVisible()
    await lane(page).focus()
    await page.keyboard.press('Delete')
    await made('Remove sound')
    await pick(page, 'Scene', 'Move Scene later')
    await made('Move Scene')
    await pick(page, 'Scene', 'Post to', 'TikTok')
    await made('Change platforms')

    for (const s of states.slice(0, -1).reverse()) {
      await undo(page)
      await expect.poll(() => read(dir)).toEqual(s)
    }
    await expect(page.locator('#scene-list li').first()).toHaveAttribute('data-file', 'a.html') // the page shows it too
    await expect(lane(page)).toHaveAttribute('aria-valuenow', '0')
    await expect(page.locator('#toast-text')).toHaveText('Undid Move sound')
    await says(app, page, 'Undo', 'Redo Move sound')
    for (const s of states.slice(1)) {
      await redo(page)
      await expect.poll(() => read(dir)).toEqual(s)
    }
    // Two quick ones, by key and then by menu.
    await undo(page)
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(states.at(-3))
    await pick(page, 'Edit', 'Undo Remove sound')
    await expect.poll(() => read(dir)).toEqual(states.at(-4))
    await pick(page, 'Edit', 'Redo Remove sound')
    await expect.poll(() => read(dir)).toEqual(states.at(-3))
  } finally {
    await app.close()
  }
})

test('while text is typed the keys and both menus undo the typing, not the film', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await pick(page, 'Scene', 'Post to', 'TikTok')
    await says(app, page, 'Undo Change platforms', 'Redo')
    const edited = read(dir)
    await page.keyboard.press('n')
    await page.locator('#marks').click()
    const text = page.locator('#note-pop textarea')
    await text.pressSequentially('Bigger')
    await expect.poll(async () => (await native(app, 'Edit')).slice(0, 2)).toMatchObject([{ label: 'Undo', role: 'undo' }, { label: 'Redo', role: 'redo' }])
    expect((await native(app, 'Edit')).map((i) => i.role?.toLowerCase())).toEqual(expect.arrayContaining(['cut', 'copy', 'paste', 'selectall'])) // so are these the text's (#94)
    await undo(page)
    await expect(text).not.toHaveValue('Bigger')
    await redo(page)
    await expect(text).toHaveValue('Bigger')
    await pick(page, 'Edit', 'Undo')
    await expect(text).not.toHaveValue('Bigger')
    // The native menu had not heard of the field yet: its item was still the film's.
    await pick(page, 'Edit', 'Redo')
    await expect(text).toHaveValue('Bigger')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('menu:run', 'undo', undefined, true))
    await expect(text).not.toHaveValue('Bigger')
    for (let i = 0; i < 4; i++) await undo(page) // nothing typed is left
    expect(read(dir)).toEqual(edited)
    await page.locator('#note-cancel').click()
    await says(app, page, 'Undo Change platforms', 'Redo')
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
  } finally {
    await app.close()
  }
})

test("what the Agent changed since is left alone and said; its other changes stay; an undo waits for a drag's end", async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  const status = page.locator('#files-status')
  try {
    await pick(page, 'Scene', 'Post to', 'TikTok')
    await says(app, page, 'Undo Change platforms', 'Redo')
    await lane(page).focus()
    await page.keyboard.press('ArrowRight')
    await says(app, page, 'Undo Move sound', 'Redo')

    await drag(page, 60)
    await undo(page)
    await expect(status).toHaveText('Let go of what you are dragging, then undo')
    await page.mouse.move(0, 0)
    await page.mouse.up() // far left: the start of the film
    await expect.poll(() => read(dir).audio[0].start).toBe(0)
    // A pointer pressed in another window passes over: that is no drag here.
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 1 })))
    await undo(page)
    await expect.poll(() => read(dir).audio[0].start).toBeCloseTo(1 / 30, 5)
    await expect(status).toHaveText('')

    // Undone right after a save the page has not read: main takes the file as it is.
    const agent = { ...read(dir), name: 'By the Agent', scenes: ['b.html', 'a.html', 'c.html'], audio: [{ file: 'tone.wav', start: 1 }, { file: 'click.wav', start: 0.2 }] }
    save(dir, agent)
    await undo(page)
    await expect(status).toContainText('Undo Move sound changed nothing: your AI')
    expect(read(dir)).toEqual(agent)
    await says(app, page, 'Undo Change platforms', 'Redo Move sound') // the drag, undone before
    await undo(page)
    const { platforms: _, ...rest } = agent
    await expect.poll(() => read(dir)).toEqual(rest)
    await expect(page.locator('#lanes .lane')).toHaveCount(2)
    await expect(page).toHaveTitle('By the Agent - KapeCut')
  } finally {
    await app.close()
  }
})

test('the list outlives the page reloading itself, says what cannot be undone, and ends with the Project', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await lane(page).focus()
    await page.keyboard.press('ArrowRight')
    await says(app, page, 'Undo Move sound', 'Redo')
    await page.evaluate(() => ((window as any).before = true))
    save(dir, { ...read(dir), size: { w: 216, h: 384 } }) // a new Design size reloads the page
    await expect.poll(() => page.evaluate(() => (window as any).before ?? 'new').catch(() => null)).toBe('new')
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await says(app, page, 'Undo Move sound', 'Redo')
    save(dir, { ...read(dir), size: START.size })
    await expect(page.locator('#spec')).toContainText('108 x 192')
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })

    await pick(page, 'Scene', 'Delete Scene...')
    await app.evaluate(({ shell }) => void (shell.trashItem = async () => {})) // the page stays out of the real trash
    await page.locator('#delete-scene-ok').click()
    await says(app, page, 'Cannot undo Delete Scene', 'Redo')
    await undo(page)
    await expect(page.locator('#files-status')).toContainText('Delete Scene cannot be undone. Its page is in the trash')
    expect(read(dir).scenes).toEqual(['b.html', 'c.html'])
    await says(app, page, 'Undo Move sound', 'Redo')
    await undo(page)
    await expect.poll(() => read(dir)).toEqual({ ...START, scenes: ['b.html', 'c.html'] })

    await says(app, page, 'Undo', 'Redo Move sound')
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
    }, dir)
    await pick(page, 'File', 'Open folder...') // the same one, opened again
    await expect.poll(async () => (await native(app, 'Edit')).slice(0, 2).map((i) => i.label)).toEqual(['Undo', 'Redo'])
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await redo(page)
    await undo(page)
    expect(read(dir)).toEqual({ ...START, scenes: ['b.html', 'c.html'] })
  } finally {
    await app.close()
  }
})

test('not while an Export runs, and it says why', async () => {
  const dir = project()
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-undo-out-')), 'out.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await pick(page, 'Scene', 'Post to', 'TikTok')
    await says(app, page, 'Undo Change platforms', 'Redo')
    const edited = read(dir)
    await page.locator('#export').click()
    const held = () => page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => (f.contentWindow as any)?.held))
    await expect.poll(held, { timeout: 15_000 }).toBe(true)
    await says(app, page, 'Undo (once the Export is done)', 'Redo (once the Export is done)')
    await open(page, 'Edit')
    await expect(item(page, 'Undo (once the Export is done)')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await undo(page)
    await expect(page.locator('#files-status')).toHaveText('Undo once the Export is done')
    expect(read(dir)).toEqual(edited)
    await page.evaluate(() => document.querySelectorAll('iframe').forEach((f) => (f.contentWindow as any)?.openGate?.()))
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    await says(app, page, 'Undo Change platforms', 'Redo')
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(START)
  } finally {
    await app.close()
  }
})

test('an edit made right after an undo waits for it, then lands: nobody is blamed', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  // Both keys in one go: a hand on the keyboard can be faster than the file and the page's next look at it.
  const quick = (...keys: { key: string; code: string; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }[]) => page.evaluate((keys) => { for (const k of keys) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { ...k, bubbles: true, cancelable: true })) }, keys)
  const z = { key: 'z', code: 'KeyZ', ...(process.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true }) }
  const start = () => read(dir).audio[0].start
  try {
    await lane(page).focus()
    for (const n of [1, 2, 3]) {
      await page.keyboard.press('ArrowRight')
      await expect.poll(start).toBeCloseTo(n / 30, 5)
    }
    // The lane's own key: from where the undo put it.
    await quick(z, { key: 'ArrowLeft', code: 'ArrowLeft' })
    await expect.poll(start).toBeCloseTo(1 / 30, 5)
    // A command of the menus, between two undos: each in its turn. 1 -> 2 (undo of the last) -> 12 -> 2.
    await expect(lane(page)).toHaveAttribute('aria-valuenow', String(start()))
    await lane(page).press('Enter')
    await quick(z, { key: '>', code: 'Period', shiftKey: true })
    await expect.poll(start).toBeCloseTo(12 / 30, 5)
    await expect(lane(page)).toHaveAttribute('aria-valuenow', String(start()))
    await quick({ key: '.', code: 'Period' }, z, { key: '.', code: 'Period' }, z)
    await says(app, page, 'Undo Move sound', 'Redo Move sound')
    await expect.poll(start).toBeCloseTo(12 / 30, 5)
    await expect(page.locator('#files-status')).not.toContainText('your AI')
  } finally {
    await app.close()
  }
})

test('a drag let go while an undo is still on its way waits for it, then lands: nobody is blamed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-undo-drag-'))
  const START = { name: 'Drags', size: { w: 108, h: 192 }, fps: 30, scenes: ['a.html', 'b.html', { file: 'c.html', from: 0.5, to: 1.5 }], audio: [{ file: 'tone.wav', start: 0.5, volume: 1 }, { file: 'click.wav', start: 0.5, volume: 1 }] }
  save(dir, START)
  for (const s of ['a.html', 'b.html', 'c.html']) writeFileSync(join(dir, s), scene.replace('TOTAL = 0.5', 'TOTAL = 2'))
  for (const s of ['tone.wav', 'click.wav']) writeFileSync(join(dir, s), wav(1))
  const { app, page } = await launch({ project: dir })
  const strip = (i: number) => page.locator('#strips > div').nth(i)
  /** Undo and a whole drag from (x, y), while the page is slow to read the film again: the undo is not back yet when the drag lets go. */
  const undoAndDrag = async (x: number, y: number, by: number) => {
    await page.mouse.move(x, y)
    await undo(page)
    await page.mouse.down()
    await page.mouse.move(x + by, y, { steps: 3 })
    await page.mouse.up()
  }
  try {
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(2)
    await page.evaluate(() => {
      const now = window.fetch
      window.fetch = async (...a) => (String(a[0]).endsWith('project.json') && (await new Promise((r) => setTimeout(r, 600))), now(...a))
    })
    await page.locator('#snap').click()
    const px = (await page.locator('#tl-track').boundingBox())!.width / 5
    const strips = async (i: number) => (await strip(i).boundingBox())!
    const back = async () => {
      await expect(page.locator('#files-status')).not.toContainText('changed')
      await undo(page)
      await expect.poll(() => read(dir)).toEqual(START)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(700) // the page has read it too
    }
    // An end of a Scene, trimmed a Frame by key, undone and dragged at once
    const a = await strips(0)
    await page.mouse.click(a.x + a.width / 2, a.y + a.height / 2)
    await page.keyboard.press('Shift+]')
    await page.keyboard.press(',')
    await expect.poll(() => read(dir).scenes[0]).toEqual({ file: 'a.html', to: expect.closeTo(2 - 1 / 30, 5) })
    await page.waitForTimeout(700)
    const b = await strips(0)
    await undoAndDrag(b.x + b.width - 3, b.y + b.height / 2, -0.5 * px)
    await expect.poll(() => read(dir).scenes).toEqual([{ file: 'a.html', to: expect.closeTo(1.5, 1) }, 'b.html', START.scenes[2]])
    await back()

    // Two at once: the second begins while the first, let go, still waits for the undo
    await page.mouse.click(a.x + a.width / 2, a.y + a.height / 2)
    await page.keyboard.press('Shift+]')
    await page.keyboard.press(',')
    await expect.poll(() => read(dir).scenes[0]).toEqual({ file: 'a.html', to: expect.closeTo(2 - 1 / 30, 5) })
    await page.waitForTimeout(700)
    const [first, last] = [await strips(0), await strips(2)]
    await undoAndDrag(first.x + first.width - 3, first.y + first.height / 2, -0.5 * px)
    await page.mouse.move(last.x + last.width - 3, last.y + last.height / 2)
    await page.mouse.down()
    await page.mouse.move(last.x + last.width - 3 - 0.3 * px, last.y + last.height / 2, { steps: 3 })
    await page.mouse.up()
    await expect.poll(() => read(dir).scenes).toEqual([{ file: 'a.html', to: expect.closeTo(1.5, 1) }, 'b.html', { file: 'c.html', from: 0.5, to: expect.closeTo(1.2, 1) }])
    await undo(page)
    await expect.poll(() => read(dir).scenes[2]).toEqual(START.scenes[2])
    await page.waitForTimeout(700)
    await back()

    // A slip of a Scene that was just slipped
    const c = await strips(2)
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2)
    await page.keyboard.press(']')
    await expect.poll(() => read(dir).scenes[2].from).toBeCloseTo(0.5 - 1 / 30, 5)
    await page.waitForTimeout(700)
    await page.keyboard.down('y')
    await undoAndDrag(c.x + c.width / 2, c.y + c.height / 2, 0.3 * px)
    await page.keyboard.up('y')
    await expect.poll(() => read(dir).scenes[2]).toEqual({ file: 'c.html', from: expect.closeTo(0.2, 1), to: expect.closeTo(1.2, 1) })
    await back()

    // A sound that was just moved: moved again, and pulled by its end
    const step = async () => {
      await lane(page).focus()
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => read(dir).audio[0].start).toBeCloseTo(0.5 + 1 / 30, 5)
      await page.waitForTimeout(700)
    }
    await step()
    const d = (await lane(page).boundingBox())!
    await undoAndDrag(d.x + d.width / 2 + 10, d.y + d.height - 6, px)
    await expect.poll(() => read(dir).audio.map((s: { start: number }) => s.start)).toEqual([expect.closeTo(1.5, 1), 0.5])
    await back()
    await step()
    await lane(page).hover()
    const grip = (await lane(page).locator('.trim.end').boundingBox())!
    await undoAndDrag(grip.x + grip.width / 2, grip.y + grip.height / 2, -0.4 * px)
    await expect.poll(() => read(dir).audio).toEqual([{ ...START.audio[0], to: expect.closeTo(0.6, 1) }, START.audio[1]])
    await back()

    // Two at once: another sound is trimmed, or the same one moved again, while the first drag still waits
    const wide = (await lane(page).boundingBox())!
    const pull = async (x: number, y: number, by: number) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + by, y, { steps: 3 })
      await page.mouse.up()
    }
    await step()
    const under = (await lane(page, 1).boundingBox())!
    await undoAndDrag(wide.x + wide.width / 2 + 10, wide.y + wide.height - 6, px)
    await pull(under.x + under.width - 3, under.y + under.height / 2, -0.4 * px)
    await expect.poll(() => read(dir).audio).toEqual([{ ...START.audio[0], start: expect.closeTo(1.5, 1) }, { ...START.audio[1], to: expect.closeTo(0.6, 1) }])
    await undo(page)
    await expect.poll(() => read(dir).audio[1]).toEqual(START.audio[1])
    await page.waitForTimeout(700)
    await back()
    await step()
    await undoAndDrag(wide.x + wide.width / 2 + 10, wide.y + wide.height - 6, px)
    await pull(wide.x + wide.width / 2 + 10 + px, wide.y + wide.height - 6, 0.5 * px)
    await expect.poll(() => read(dir).audio.map((s: { start: number }) => s.start)).toEqual([expect.closeTo(2, 1), 0.5])
  } finally {
    await app.close()
  }
})

test('the Undo and Redo buttons of the Timeline take the same steps, name them, and are grey with nothing to take', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    const [back, forth] = [page.locator('#undo'), page.locator('#redo')]
    await expect(back).toBeVisible()
    await expect(back).toBeDisabled()
    await expect(forth).toBeDisabled()
    await drag(page, 40)
    await page.mouse.up()
    await expect.poll(() => read(dir).audio[0].start).toBeGreaterThan(0)
    await expect(back).toBeEnabled()
    await expect(back).toHaveAttribute('title', /^Undo .+Z\)$/)
    await back.click()
    await expect.poll(() => read(dir).audio[0].start).toBe(0)
    await expect(back).toBeDisabled()
    await forth.click()
    await expect.poll(() => read(dir).audio[0].start).toBeGreaterThan(0)
    await expect(forth).toBeDisabled()
  } finally {
    await app.close()
  }
})
