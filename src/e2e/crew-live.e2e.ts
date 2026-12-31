import { expect, test, type Page } from '@playwright/test'
import type { crew } from '../renderer/crew/crew-ui'
import { CURSORS, type CursorId } from '../renderer/crew/motion'
import { boxOf } from './box'
import { launch, settingsIn } from './launch'
import { crewTab, fromScratch, item, open, pick, toEditor } from './menu'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { wav } from './wav'

// The Crew live (#76): what an Agent saves in the Project folder, and nothing else, sends the cursors out. The Agent here
// only writes files: no handshake, no word of the Crew. Which save sends whom is steps.test.ts.

type Hooked = Window & { kapecutCrew: typeof crew }
const IDS = CURSORS.map((c) => c.id)
const T = '2026-12-29T10:00:00.000Z'
const note = (n: number, done = false) => ({ n, text: `Fix ${n}`, done, scene: 'one.html', sceneTime: 0, time: 0, frame: 0, point: { x: 50, y: 50 }, created: T, updated: T })
const scene = (ink: string) => `<canvas id="c" width="192" height="108"></canvas>
<script>
window.TOTAL = 1
const ink = '${ink}'
window.renderAt = () => {}
</script>`
const film = (scenes: string[]) => JSON.stringify({ name: 'Live', size: { w: 192, h: 108 }, fps: 30, scenes, audio: [{ file: 'voice.wav', start: 0 }] })

async function withApp(run: (at: { page: Page; dir: string; save: (file: string, text: string | Buffer) => void; app: Awaited<ReturnType<typeof launch>>['app'] }) => Promise<void>, notes?: object[], userData?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-live-'))
  const save = (file: string, text: string | Buffer) => writeFileSync(join(dir, file), text)
  save('project.json', film(['one.html', 'two.html']))
  save('one.html', scene('red'))
  save('two.html', scene('red'))
  save('voice.wav', wav(1))
  mkdirSync(join(dir, 'img'))
  save('img/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')
  if (notes) save('notes.json', JSON.stringify({ version: 1, next: 9, notes }))
  const { app, page } = await launch({ project: dir, userData })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#lanes .lane')).toBeVisible()
    await run({ page, dir, save, app })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const out = (page: Page) => page.evaluate((ids) => ids.filter((id) => (window as unknown as Hooked).kapecutCrew.at(id)), IDS)
/** The cursor's tip rests on that element. */
const on = async (page: Page, id: CursorId, selector: string) =>
  expect(async () => {
    const [p, b] = [await page.evaluate((id) => (window as unknown as Hooked).kapecutCrew.at(id), id), await boxOf(page.locator(selector))]
    expect(p, `${id} is out`).not.toBeNull()
    expect([p!.x > b.x - 6, p!.x < b.x + b.width + 6, p!.y > b.y - 6, p!.y < b.y + b.height + 6], `${id} on ${selector}`).toEqual([true, true, true, true])
  }).toPass({ timeout: 8000, intervals: [100] })
/** Every place a cursor is sent to from now on. */
const spy = async (page: Page) => {
  await page.evaluate(() => {
    const w = window as unknown as Hooked & { sent: string[] }
    w.sent = []
    const send = w.kapecutCrew.send
    w.kapecutCrew.send = (id, place) => (w.sent.push(id), send(id, place))
  })
  return () => page.evaluate(() => (window as unknown as { sent: string[] }).sent)
}
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const log = (page: Page) => page.locator('#crew-log li').evaluateAll((all) => all.map((li) => [li.querySelector('b')!.textContent, li.querySelector('span')!.textContent].join(' ')))
const working = (page: Page) => page.locator('#agent-status [data-face="working"]')

test('each save sends the right cursor to the right place, with a line in the log; after a quiet spell they go home', async () => {
  test.setTimeout(60_000)
  await withApp(async ({ page, save }) => {
    expect(await out(page)).toEqual([])
    await expect(working(page)).toHaveCSS('opacity', '0')
    await crewTab(page, 'Notes') // the review cursor goes to the Note in its list

    save('one.html', scene('blue')) // on screen: code goes to its tab, as Notes are in front of the lines
    await on(page, 'code', '#notes [aria-controls="code"]')
    await on(page, 'timeline-scenes', '#strips > div:nth-child(1)')
    await expect(working(page)).toHaveCSS('opacity', '1')
    expect(await out(page)).toEqual(['timeline-scenes', 'code'])

    save('two.html', scene('blue')) // not on screen: code goes to its tile, not to code that is not its own
    await on(page, 'code', '#scene-list > [data-file="two.html"]')
    await on(page, 'timeline-scenes', '#strips > div:nth-child(2)')

    save('voice.wav', wav(0.8))
    await on(page, 'timeline-sound', '#lanes .lane')
    save('img/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')
    await on(page, 'stage-layout', '#file-list > [data-file="img/logo.svg"]')
    save('notes.json', JSON.stringify({ version: 1, next: 9, notes: [note(1), note(2, true)] }))
    await on(page, 'review', '#note-list > [data-n="2"]')
    save('three.html', scene('red'))
    save('project.json', film(['one.html', 'three.html', 'two.html']))
    await on(page, 'timeline-scenes', '#strips > div:nth-child(2)') // the Scene it adds

    await crewTab(page, 'Log')
    await expect.poll(() => log(page)).toEqual(['scenes saved one.html', 'scenes saved two.html', 'sound saved voice.wav', 'layout saved img/logo.svg', 'review marked Note 2 done', 'layout saved three.html', 'scenes changed the film'])
    await expect.poll(() => out(page), { timeout: 20_000 }).toEqual([])
    await expect(working(page)).toHaveCSS('opacity', '0')
  }, [note(1), note(2)])
})

test("KapeCut's own saves move nothing: a Note, its done, a Scene moved, a file added through the app", async () => {
  await withApp(async ({ page, dir, save, app }) => {
    const from = mkdtempSync(join(tmpdir(), 'kapecut-live-src-'))
    writeFileSync(join(from, 'added.txt'), 'x')
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog
    }, join(from, 'added.txt'))
    await pick(page, 'File', 'Add files...')
    await page.locator('#files-all').click() // a text is no thing to put into a film, so it is among all the files
    await expect(page.locator('#file-list [data-file="added.txt"]')).toBeVisible()
    await page.keyboard.press('n')
    await page.locator('#marks').click()
    await page.locator('#note-pop textarea').fill('Bigger')
    await page.keyboard.press('Enter')
    await page.locator('#note-list .done').click()
    await expect(page.locator('#note-list li.done')).toBeVisible()
    await pick(page, 'Scene', 'Move Scene later')
    await expect.poll(() => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).scenes).toEqual(['two.html', 'one.html'])
    // A handshake is no work either. Saved after all of them, this one is reported after them: it is the only line.
    mkdirSync(join(dir, '.kapecut'))
    save('.kapecut/agent.json', '{"version":1}')
    save('later.txt', 'x')
    await expect.poll(() => log(page)).toEqual(['layout saved later.txt'])
    await expect.poll(() => out(page)).toEqual(['stage-layout'])
    rmSync(from, { recursive: true, force: true })
  })
})

test('the Style copied in from the wall is no save of the Agent: the log in the editor has only what came after', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-live-'))
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await fromScratch(page)
    await page.getByRole('button', { name: 'Use this look' }).click({ timeout: 15_000 })
    await expect(page.locator('#pick')).toBeHidden()
    await toEditor(page)
    await expect(page.locator('.set-up')).toContainText('Look:')
    await page.waitForTimeout(1500) // its events are in by now
    writeFileSync(join(dir, 'one.html'), scene('red'))
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 192, h: 108 }, fps: 30, scenes: ['one.html'] }))
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect.poll(() => log(page)).toContain('layout saved one.html')
    expect((await log(page)).join()).not.toContain('style')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('many saves at once are one move per member, to the newest; a temp file that is gone again is nothing', async () => {
  await withApp(async ({ page, dir, save }) => {
    const sent = await spy(page)
    for (let i = 10; i < 40; i++) save(`f${i}.txt`, 'x')
    save('one.html.tmp.1', 'x')
    rmSync(join(dir, 'one.html.tmp.1'))
    save('one.html', scene('blue'))
    save('two.html', scene('blue'))
    await expect.poll(async () => (await log(page)).length, { timeout: 10_000 }).toBe(32)
    const ids = await sent()
    for (const id of new Set(ids)) expect(ids.filter((s) => s === id).length, id).toBeLessThanOrEqual(2) // the OS may report them in two goes
    await expect.poll(async () => (await out(page)).sort()).toEqual(['code', 'stage-layout', 'timeline-scenes'])
    expect((await log(page)).join()).not.toContain('tmp')

    // A long run of saves is a flight now and then, not one for each
    const before = (await sent()).length
    for (let i = 0; i < 16; i++) {
      save(`run${i}.txt`, 'x')
      await page.waitForTimeout(150)
    }
    await expect.poll(async () => (await log(page)).length).toBe(48)
    expect((await sent()).length - before).toBeLessThanOrEqual(5)
  })
})

test('the log and Notes are tabs of one panel: N opens Notes, a Project with Notes opens on them', async () => {
  await withApp(async ({ page, save }) => {
    const [logTab, notesTab] = [tab(page, 'Log'), tab(page, 'Notes')]
    await crewTab(page, 'Log')
    await expect(logTab).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#notes')).toBeHidden()
    await page.keyboard.press('n')
    await expect(notesTab).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#crew-log')).toBeHidden()
    await page.locator('#marks').click()
    await page.locator('#note-pop textarea').fill('Bigger')
    await page.keyboard.press('Enter')
    await expect(page.locator('#note-list li')).toBeVisible()

    // The arrows move between the tabs and step no Frame
    await notesTab.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(logTab).toBeFocused()
    await expect(page.locator('#crew-log')).toBeVisible()
    await expect(page.locator('#frame-no')).toHaveText('F 0')

    // With the log open, review goes to the Notes tab. The log outlives a reload of the page, and nothing flies again.
    save('notes.json', JSON.stringify({ version: 1, next: 9, notes: [note(1, true)] }))
    await on(page, 'review', '#crew-log [aria-controls="notes"]')
    save('project.json', film(['one.html', 'two.html']).replace('"fps":30', '"fps":60'))
    await expect(page.locator('#project')).toContainText('60 fps', { timeout: 15_000 })
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await page.locator('#your-crew').click()
    await expect(notesTab).toHaveAttribute('aria-selected', 'true') // it has a Note now
    expect(await log(page)).toEqual(['review marked Note 1 done', 'scenes changed the film'])
    expect(await out(page)).toEqual([])
  })
})

test('the log stays on its newest line behind Notes and in a new window size; scrolled up to read, it stays there', async () => {
  await withApp(async ({ page, save }) => {
    const lines = page.locator('#crew-lines')
    const gap = () => lines.evaluate((el) => Math.round(el.scrollHeight - el.clientHeight - el.scrollTop))
    const rows = async (n: number) => expect.poll(async () => (await log(page)).length, { timeout: 10_000 }).toBe(n)
    await crewTab(page, 'Notes')
    for (let i = 10; i < 30; i++) save(`f${i}.txt`, 'x')
    await page.setViewportSize({ width: 1000, height: 600 })
    await rows(20)
    await crewTab(page, 'Log')
    await expect.poll(gap).toBeLessThanOrEqual(1)
    // Every line fits in the large window's column, so nothing is scrolled there; back in the small one they do not
    const over = () => lines.evaluate((el) => el.scrollHeight - el.clientHeight)
    await expect.poll(over).toBeGreaterThan(40)
    await page.setViewportSize({ width: 1440, height: 1000 })
    await expect.poll(over).toBe(0)
    await page.setViewportSize({ width: 1000, height: 600 })
    await expect.poll(over).toBeGreaterThan(40)
    await expect.poll(gap).toBeLessThanOrEqual(1)
    // The same between two Frames, as on a slow computer: the browser itself moved it, and tells that late
    await lines.evaluate((el) => {
      el.style.cssText = 'position: absolute; height: 5000px'
      if (el.scrollTop) throw new Error('all of it fits')
      el.style.cssText = ''
    })
    await expect.poll(gap).toBeLessThanOrEqual(1)

    await lines.hover()
    await page.mouse.wheel(0, -60)
    await expect.poll(gap).toBeGreaterThan(40)
    const top = () => lines.evaluate((el) => el.scrollTop)
    let read = -1
    await expect.poll(async () => read === (read = await top())).toBe(true) // the wheel's way is over
    save('more.txt', 'x')
    await rows(21)
    expect(await top()).toBe(read)
    await page.mouse.wheel(0, 5000) // back at the end it goes along again
    await expect.poll(gap).toBeLessThanOrEqual(1)
    save('last.txt', 'x')
    await rows(22)
    await expect.poll(gap).toBeLessThanOrEqual(1)
  })
})

test('with the controls in front a cursor for the code goes to Your Crew, and with Your Crew open to the tab of what is behind', async () => {
  await withApp(async ({ page, save }) => {
    save('one.html', scene('green'))
    await on(page, 'code', '#your-crew')
    await crewTab(page, 'Log')
    save('one.html', scene('blue'))
    await on(page, 'code', '#crew-log [aria-controls="code"]')
    await crewTab(page, 'Code')
    await on(page, 'code', '#code .ln[data-n="4"]')
  })
})

test('with the Templates in front of Media, a cursor for a file in it goes to the Media tab', async () => {
  await withApp(async ({ page, save }) => {
    await tab(page, 'Templates').click()
    save('img/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')
    await on(page, 'stage-layout', '#rail [data-tab="media"]')
  })
})

test('live cursors turn off in the Crew menu, the log goes on, and the next launch remembers', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'kapecut-live-user-'))
  try {
    await withApp(async ({ page, save }) => {
      save('a.txt', 'x')
      await expect.poll(() => out(page)).toEqual(['stage-layout'])
      await pick(page, 'Crew', 'Live cursors')
      await expect.poll(() => out(page)).toEqual([]) // home at once
      const sent = await spy(page)
      save('b.txt', 'x')
      await expect.poll(() => log(page)).toEqual(['layout saved a.txt', 'layout saved b.txt'])
      expect(await sent()).toEqual([])
      await expect.poll(() => settingsIn(userData).cursorsOff).toBe(true)
    }, undefined, userData)
    await withApp(async ({ page, save }) => {
      await open(page, 'Crew')
      await expect(item(page, 'Live cursors')).toHaveAttribute('aria-checked', 'false')
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      const sent = await spy(page)
      save('c.txt', 'x')
      await expect.poll(() => log(page)).toEqual(['layout saved c.txt'])
      expect(await sent()).toEqual([])
      await pick(page, 'Crew', 'Live cursors')
      save('d.txt', 'x')
      await expect.poll(() => out(page)).toEqual(['stage-layout'])
    }, undefined, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 10 })
  }
})
