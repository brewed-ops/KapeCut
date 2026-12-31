import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launch } from './launch'
import { crewTab, item, native, open, openSettings, pick, top, startWithoutStyle } from './menu'
import { wav } from './wav'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

// The File, Edit, Scene, Sound and Crew menus (#67): one list of commands behind the window's menus, the native menu bar
// and the shortcuts (src/renderer/menus/commands.ts).

const scene = `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  Object.assign(document.getElementById('c'), { width: 2 * Math.round(54 * k), height: 2 * Math.round(96 * k) })
  window.TOTAL = 0.5
  window.renderAt = () => {}
</script>`

// Three 0.5 s Scenes (cuts at Frames 15 and 30), tone.wav in the folder and off the Timeline, one open and one done Note.
function project(scenes = ['a.html', 'b.html', 'c.html']) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-menus-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Menus', size: { w: 108, h: 192 }, fps: 30, scenes }))
  for (const s of scenes) writeFileSync(join(dir, s), scene)
  writeFileSync(join(dir, 'tone.wav'), wav(1))
  const T = '2026-11-23T10:00:00.000Z'
  const note = (n: number, done: boolean) => ({ n, text: `Note ${n}`, done, scene: 'a.html', sceneTime: 0, time: 0, frame: 0, point: { x: 50, y: 50 }, created: T, updated: T })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ version: 1, next: 3, notes: [note(1, false), note(2, true)] }))
  return dir
}
const cleanUp = (...dirs: string[]) => {
  for (const d of dirs)
    try {
      rmSync(d, { recursive: true, force: true, maxRetries: 10 })
    } catch {
      // Electron's helpers can hold a profile a moment past close: left for the OS
    }
}

/** Clicks a native menu item, as the Mac menu bar does. byKey: its accelerator was pressed. */
const clickNative = (app: ElectronApplication, menu: string, label: string, byKey = false) =>
  app.evaluate(({ Menu }, [menu, label, byKey]) => {
    const i = Menu.getApplicationMenu()?.items.find((i) => i.label === menu)?.submenu?.items.find((i) => i.label === label)
    if (!i) throw new Error(`${menu} > ${label} is not in the native menu`)
    ;(i.click as (e: object) => void)({ triggeredByAccelerator: byKey })
  }, [menu, label, byKey] as const)
const stubOpen = (app: ElectronApplication, filePaths: string[]) =>
  app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = (async () => ({ canceled: !filePaths.length, filePaths })) as typeof dialog.showOpenDialog
  }, filePaths)
const frame = (page: Page) => page.locator('#frame-no')

test('every action runs from a menu', async () => {
  const dir = project()
  const [userData, other, src] = ['user', 'other', 'src'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-menus-${n}-`)))
  writeFileSync(join(userData, 'recent-projects.json'), JSON.stringify([other]))
  writeFileSync(join(src, 'logo.png'), 'png')
  const { app, page } = await launch({ project: dir, userData })
  const had = await app.evaluate(({ clipboard }) => clipboard.readText())
  const copied = () => app.evaluate(({ clipboard }) => clipboard.readText())
  try {
    // Scene
    await pick(page, 'Clip', 'Next Frame')
    await expect(frame(page)).toHaveText('F 1')
    await pick(page, 'Clip', 'Previous Frame')
    await expect(frame(page)).toHaveText('F 0')
    await pick(page, 'Clip', 'Next clip')
    await expect(page.locator('#scene-name')).toHaveText('b')
    await expect(frame(page)).toHaveText('F 15')
    await pick(page, 'Clip', 'Previous clip')
    await expect(frame(page)).toHaveText('F 0')
    await pick(page, 'Clip', 'Play')
    await expect(frame(page)).toHaveText('F 44') // to the end
    const width = () => page.locator('#tl-track').evaluate((el) => el.getBoundingClientRect().width)
    const fit = await width()
    await pick(page, 'Clip', 'Zoom in on the Timeline')
    await expect.poll(width).toBeGreaterThan(fit * 1.2) // up to its 40 px a Frame
    await pick(page, 'Clip', 'Zoom out of the Timeline')
    await expect.poll(width).toBeLessThan(fit * 1.1)
    await pick(page, 'Clip', 'Zoom in on the Timeline')
    await pick(page, 'Clip', 'Fit the Timeline')
    await expect.poll(width).toBeLessThan(fit * 1.1)
    await pick(page, 'Clip', 'Delete clip...')
    await expect(page.locator('#delete-scene-text')).toHaveText('Delete c?') // the Scene on screen
    await page.locator('#delete-scene-cancel').click()

    // Sound
    await pick(page, 'Sound', 'Add audio at the playhead', 'tone.wav')
    await expect(page.locator('#lanes > div')).toHaveCount(1)
    await pick(page, 'Sound', 'Mute audio')
    await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true')
    await open(page, 'Sound')
    await expect(item(page, 'Mute audio')).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')

    // Edit
    await pick(page, 'Edit', 'New Note')
    await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'true')
    await pick(page, 'Edit', 'Pencil Note')
    await expect(page.locator('#pen')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await pick(page, 'Edit', 'Hide done Notes')
    await expect(page.locator('#note-list li')).toHaveCount(1)
    await pick(page, 'Edit', 'Copy Fix prompt')
    await expect.poll(copied).toContain('fix-notes.md')

    // Crew
    await pick(page, 'Crew', 'Connect my AI program')
    await expect.poll(copied).not.toContain('fix-notes.md')
    expect(await copied()).toContain(basename(dir))
    await pick(page, 'Crew', 'Guide')
    await expect(page.locator('#guide-panel')).toBeVisible()
    await page.locator('#guide-close').click()

    // File
    await pick(page, 'File', 'Settings...')
    await expect(page.locator('#settings-panel')).toBeVisible()
    await page.locator('#settings-close').click()
    await pick(page, 'File', 'Export size', '720p')
    await expect(page.locator('#resolution')).toHaveValue('720p')
    await stubOpen(app, [join(src, 'logo.png')])
    await pick(page, 'File', 'Add files...')
    await expect.poll(() => existsSync(join(dir, 'logo.png'))).toBe(true)
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = (async () => ((globalThis as any).saves = ((globalThis as any).saves ?? 0) + 1, { canceled: true })) as unknown as typeof dialog.showSaveDialog
    })
    await pick(page, 'File', 'Export...')
    await expect.poll(() => app.evaluate(() => (globalThis as any).saves), { timeout: 15_000 }).toBe(1)
    await expect(page.locator('#export')).toBeEnabled()
    await pick(page, 'File', 'Remove from Recent Projects', basename(other))
    await expect(page.locator('#remove-recent-text')).toContainText(basename(other))
    await page.locator('#remove-recent-cancel').click()
    await pick(page, 'File', 'Recent Projects', basename(other))
    await startWithoutStyle(page)
    await expect(page.locator('.set-up')).toBeVisible({ timeout: 15_000 })
    await stubOpen(app, [dir])
    await pick(page, 'File', 'Open folder...')
    await expect(page.locator('#project')).toContainText('Menus', { timeout: 15_000 })
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), had).catch(() => {})
    await app.close()
    cleanUp(dir, userData, other, src)
  }
})

test('menus open by click or key, move with the arrows, follow the mouse once open, and Escape gives focus back', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1280, height: 800 }) // a small screen (macOS CI) opens a window under 1200 px, where Notes is a tab
    await expect(page.locator('#menus').getByRole('menuitem')).toHaveText(['File', 'Edit', 'Clip', 'Sound', 'Crew'])
    // Nothing opens on hover alone.
    await top(page, 'File').hover()
    await expect(page.getByRole('menu')).toHaveCount(0)
    const file = await open(page, 'File')
    await expect(file).toBeVisible()
    await expect(top(page, 'File')).toHaveAttribute('aria-expanded', 'true')
    await top(page, 'Clip').hover()
    await expect(file).toHaveCount(0)
    await expect(page.getByRole('menu', { name: 'Clip' })).toBeVisible()
    await top(page, 'Clip').click() // a second click shuts it
    await expect(page.getByRole('menu')).toHaveCount(0)
    await open(page, 'Clip')
    await page.mouse.click(5, 500) // so does a click elsewhere
    await expect(page.getByRole('menu')).toHaveCount(0)

    // From a control: Escape goes back to it, and the menu's keys never reach the editor.
    await crewTab(page, 'Notes')
    await page.locator('#hide-done').focus()
    await open(page, 'Clip')
    await page.keyboard.press('ArrowDown')
    await expect(item(page, 'Play')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(item(page, 'Previous Frame')).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp') // round to the last
    await expect(item(page, 'Fit the Timeline')).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(item(page, 'Voice...')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(item(page, 'Add audio at the playhead')).toBeFocused()
    // A list opens to the right, the left arrow shuts it.
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menuitem', { name: 'tone.wav' })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(item(page, 'Add audio at the playhead')).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(item(page, 'Play')).toBeFocused()
    await page.keyboard.press('n')
    await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.locator('#hide-done')).toBeFocused()
    await expect(frame(page)).toHaveText('F 0')

    // By keyboard alone: from the menu's own button and back to it.
    await top(page, 'File').focus()
    await page.keyboard.press('ArrowRight')
    await expect(top(page, 'Edit')).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(top(page, 'Edit')).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter') // Next Frame
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(frame(page)).toHaveText('F 1')
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('a menu opened before the first screen is there stays open; the screen has the focus after it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-menus-'))
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await expect(page.locator('#new')).toBeVisible({ timeout: 15_000 })
    // A slow computer: which Project is open is told late.
    await app.evaluate(({ ipcMain }) => {
      const all = (ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> })._invokeHandlers
      const state = all.get('project:state')!
      all.set('project:state', (...a) => new Promise((go) => Object.assign(globalThis, { tell: () => go(state(...a)) })))
    })
    await page.reload()
    await expect.poll(() => app.evaluate(() => 'tell' in globalThis)).toBe(true)
    await open(page, 'File')
    await app.evaluate(() => (globalThis as unknown as { tell: () => void }).tell())
    await expect(page.locator('#new')).toBeVisible()
    await expect(top(page, 'File')).toBeFocused()
    await expect(item(page, 'Settings...')).toHaveAttribute('aria-disabled', 'false')
    await item(page, 'Settings...').click()
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#new-title')).toBeFocused()
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('an action that cannot run now is greyed, in the window and in the native menu bar', async () => {
  const greyed = async (page: Page, menu: string, name: string, on = true) => {
    await open(page, menu)
    await expect(item(page, name), `${menu} > ${name}`).toHaveAttribute('aria-disabled', String(on))
    await page.keyboard.press('Escape')
  }
  let { app, page } = await launch({ waitForExport: false })
  const dir = project(['a.html'])
  try {
    // No Project: a folder can be opened, nothing else.
    await expect(page.locator('#stage .error')).toBeVisible({ timeout: 15_000 })
    await greyed(page, 'File', 'Open folder...', false)
    for (const [menu, name] of [['File', 'Export...'], ['File', 'Add files...'], ['Edit', 'New Note'], ['Edit', 'Undo'], ['Clip', 'Play'], ['Sound', 'Mute audio'], ['Crew', 'Connect my AI program']])
      await greyed(page, menu, name)
    await expect.poll(async () => (await native(app, 'File')).find((i) => i.label === 'Export...')?.enabled).toBe(false)
    // A greyed item does nothing and leaves its menu open.
    await open(page, 'Crew')
    await item(page, 'Connect my AI program').click({ force: true })
    await expect(page.getByRole('menu', { name: 'Crew' })).toBeVisible()
    await app.close()

    ;({ app, page } = await launch({ project: dir }))
    await greyed(page, 'Clip', 'Delete clip...') // the last Scene
    await greyed(page, 'Clip', 'Next clip')
    await greyed(page, 'Clip', 'Play', false)
    await greyed(page, 'File', 'Cancel Export')
    await greyed(page, 'Sound', 'Mute audio') // no Audio file on the Timeline
    // Undo and its like need a text field: the one being typed in gets them, and keeps its focus.
    await page.keyboard.press('n')
    await page.locator('#marks').click()
    const text = page.locator('#note-pop textarea')
    await text.pressSequentially('Bigger')
    await greyed(page, 'Edit', 'New Note') // one is being typed
    await greyed(page, 'Edit', 'Undo', false)
    await expect(text).toBeFocused()
    await pick(page, 'Edit', 'Undo')
    await expect(text).not.toHaveValue('Bigger')
    await pick(page, 'Edit', 'Redo')
    await expect(text).toHaveValue('Bigger')
    // Under a modal panel the native menu bar still shows, so it greys too.
    await page.locator('#note-cancel').click()
    const canPlay = async () => (await native(app, 'Clip')).find((i) => i.label === 'Play')?.enabled
    await expect.poll(canPlay).toBe(true)
    await openSettings(page)
    await expect.poll(canPlay).toBe(false)
    await page.keyboard.press('Escape')
    await expect.poll(canPlay).toBe(true)
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('the native menu bar holds the same items and runs the same commands', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    for (const menu of ['File', 'Edit', 'Clip', 'Sound', 'Crew']) {
      const box = await open(page, menu)
      const shown = await box.locator(':scope > [role^="menuitem"] > .label').allTextContents()
      expect(shown.length).toBeGreaterThan(1)
      // File ends with the OS's own Close or Quit, which the window has as buttons.
      await expect.poll(async () => (await native(app, menu)).filter((i) => !/^(close|quit)$/.test(i.role ?? '')).map((i) => i.label)).toEqual(shown)
      await page.keyboard.press('Escape')
    }
    expect((await native(app, 'Sound')).find((i) => i.label === 'Add audio at the playhead')?.rows).toEqual(['tone.wav'])
    await clickNative(app, 'Clip', 'Next clip')
    await expect(frame(page)).toHaveText('F 15')
    await clickNative(app, 'Edit', 'Hide done Notes')
    await expect(page.locator('#note-list li')).toHaveCount(1)
    await expect.poll(async () => (await native(app, 'Edit')).find((i) => i.label === 'Hide done Notes')?.checked).toBe(true)
    // An accelerator the native menu caught while the user types changes nothing; a click still works.
    await page.keyboard.press('n')
    await page.locator('#marks').click()
    await expect(page.locator('#note-pop textarea')).toBeFocused()
    await clickNative(app, 'File', 'Settings...', true)
    await clickNative(app, 'Clip', 'Next clip') // sent after it, so the one before has been through the page
    await expect(frame(page)).toHaveText('F 30')
    await expect(page.locator('#settings-panel')).toBeHidden()
    await clickNative(app, 'File', 'Settings...')
    await expect(page.locator('#settings-panel')).toBeVisible()
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('the shortcuts run their commands, and none fires while typing', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await stubOpen(app, [])
    await app.evaluate(({ dialog }) => {
      const was = dialog.showOpenDialog
      dialog.showOpenDialog = ((...a: Parameters<typeof was>) => ((globalThis as any).asked = ((globalThis as any).asked ?? 0) + 1, was(...a))) as typeof was
    })
    const asked = () => app.evaluate(() => (globalThis as any).asked ?? 0)
    await pick(page, 'Sound', 'Add audio at the playhead', 'tone.wav')
    await expect(page.locator('#mute')).toBeVisible()
    await page.keyboard.press('m')
    await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('ControlOrMeta+o')
    await expect.poll(asked).toBe(1)
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('#settings-panel')).toBeVisible()
    // A panel's own keys are not the editor's.
    await page.keyboard.press('m')
    await page.keyboard.press('Escape')
    await expect(page.locator('#settings-panel')).toBeHidden() // until then the closing panel has the keys
    await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true')

    await page.keyboard.press('n')
    await page.locator('#marks').click()
    const text = page.locator('#note-pop textarea')
    const width = await page.locator('#tl-track').evaluate((el) => el.getBoundingClientRect().width)
    await text.pressSequentially('no pm m+-')
    for (const key of ['ArrowRight', 'ControlOrMeta+o', 'ControlOrMeta+e', 'ControlOrMeta+,', 'Backspace']) await page.keyboard.press(key)
    await expect(text).toHaveValue('no pm m+')
    await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#pen')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('#settings-panel')).toBeHidden()
    await expect(page.locator('#delete-scene')).toBeHidden()
    await expect(page.locator('#export-status')).toHaveText('')
    await expect(frame(page)).toHaveText('F 0')
    expect(await page.locator('#tl-track').evaluate((el) => el.getBoundingClientRect().width)).toBe(width)
    expect(await asked()).toBe(1)
    expect(JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).scenes).toHaveLength(3)
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('an open menu lies over the panels and their edges: each item takes the press', async () => {
  const dir = project()
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Menus', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html'] })) // wide: the edge of the Library is under the menus
  const { app, page } = await launch({ project: dir })
  try {
    for (const [width, height] of [[1000, 600], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      for (const menu of ['File', 'Edit', 'Clip', 'Sound', 'Crew']) {
        const list = await open(page, menu)
        const under = await list.locator(':scope > button').evaluateAll((all) =>
          all.flatMap((el) => {
            const r = el.getBoundingClientRect()
            const across = Array.from({ length: Math.floor(r.width / 3) }, (_, i) => document.elementFromPoint(r.left + 1 + i * 3, r.top + r.height / 2))
            return r.bottom < innerHeight && across.some((on) => on && !el.contains(on)) ? [el.textContent] : []
          }),
        )
        expect(under, `${menu} ${width}`).toEqual([])
        await page.keyboard.press('Escape')
      }
    }
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('a long Export message shares the header with the menus: Export stays in the window, the Project name on screen', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await page.locator('#export-status').evaluate((el) => (el.textContent = `Exported /Users/someone/${'averylongfoldername'.repeat(6)}/out.mp4`))
    for (const platform of ['darwin', 'win32']) // each has its own window buttons beside the header's controls
      for (const width of [1440, 1000]) {
        await page.evaluate((p) => (document.documentElement.dataset.platform = p), platform)
        await page.setViewportSize({ width, height: 700 })
        const right = () => page.locator('#export').evaluate((el) => innerWidth - el.getBoundingClientRect().right)
        await expect.poll(right, { message: `${platform} ${width}` }).toBeGreaterThanOrEqual(0)
        expect((await page.locator('#project').boundingBox())!.width, `${platform} ${width}`).toBeGreaterThan(40)
      }
  } finally {
    await app.close()
    cleanUp(dir)
  }
})
