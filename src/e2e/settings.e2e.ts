import { expect, test, type Page } from '@playwright/test'
import { launch, settingsIn } from './launch'
import { openSettings } from './menu'
import { pngPixel } from './scene-pixel'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { HANDSHAKE } from '../renderer/agent/status'
import { BACKGROUND, blurs } from '../main/settings'

// Best effort: Electron's helper processes can hold the profile a moment past close on Windows.
const cleanUp = (root: string) => {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  } catch {
    // left in %TEMP% for the OS to clear
  }
}

// A one-Scene Project with the Agent's handshake (connected, starts idle).
function project(root: string, name: string) {
  const dir = join(root, name)
  mkdirSync(dirname(join(dir, HANDSHAKE)), { recursive: true })
  writeFileSync(join(dir, HANDSHAKE), JSON.stringify({ version: 1, connected: new Date().toISOString() }))
  writeFileSync(join(dir, 'a.html'), '<canvas id="c" width="200" height="200"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name, size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'] }))
  return dir
}

const panel = (page: Page) => page.getByRole('dialog', { name: 'Settings' })
const section = (page: Page, name: string) => panel(page).getByRole('navigation').getByRole('button', { name })

test('Settings opens as a modal panel: a section nav, a header naming the section, and Escape, outside click and Close shut it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const { app, page } = await launch({ project: project(root, 'Alpha'), userData: join(root, 'user') })
    await expect(page.locator('footer')).toHaveCount(0)
    const had = page.locator('#zoom-in') // what has the focus when File > Settings opens the panel
    await had.focus()
    await openSettings(page)
    await expect(panel(page)).toBeVisible()
    // Modal: the editor behind it takes no clicks while it is open.
    expect(await page.locator('#settings-panel').evaluate((el: HTMLDialogElement) => el.matches(':modal'))).toBe(true)

    // General first; each nav button shows its section alone and names it in the header.
    const title = panel(page).locator('#settings-title')
    await expect(title).toHaveText('General')
    await expect(section(page, 'General')).toHaveAttribute('aria-current', 'true')
    await expect(page.getByLabel('Idle minutes')).toBeVisible()
    for (const [name, visible] of [['Appearance', 'Theme'], ['Setup', 'Video tools'], ['General', 'Idle minutes']]) {
      await section(page, name).click()
      await expect(title).toHaveText(name)
      await expect(section(page, name)).toHaveAttribute('aria-current', 'true')
      await expect(panel(page).locator('section:not([hidden])')).toHaveCount(1)
      await expect(panel(page).locator('section:not([hidden])')).toContainText(visible)
    }

    // Setup: the tool checks.
    await section(page, 'Setup').click()
    for (const label of ['H.264 hardware', 'H.264 software', 'Video tools', 'Your AI', 'KapeCut skill', 'Chrome or Edge'])
      await expect(panel(page).locator('#encoder > span', { hasText: label })).toHaveText(new RegExp(`^${label.replace(/[.+]/g, '\\$&')} (yes|no|not needed|fetched when you need it)$`, 'i'))
    // The Setup window let the editor open, so its checks all passed (scripts/ready-env.mjs).
    for (const label of ['Your AI', 'KapeCut skill', 'Chrome or Edge'])
      await expect(panel(page).locator('#encoder > span', { hasText: label })).toHaveText(`${label} yes`)
    // The same fact the app finds: ffmpeg on the PATH it inherits from this process.
    const ffmpeg = (() => {
      try {
        return execFileSync('ffmpeg', ['-version'], { windowsHide: true, timeout: 5000, stdio: 'ignore' }), true
      } catch {
        return false
      }
    })()
    await expect(panel(page).locator('#encoder > span', { hasText: /^Video tools/ })).toHaveText(`Video tools ${ffmpeg ? 'yes' : 'Fetched when you need it'}`)

    // Every way out returns focus to what had it.
    await page.keyboard.press('Escape')
    await expect(panel(page)).toBeHidden()
    await expect(had).toBeFocused()
    // Escape also after a click on the panel's text.
    await openSettings(page)
    await panel(page).locator('#settings-title').click()
    await page.keyboard.press('Escape')
    await expect(panel(page)).toBeHidden()
    await expect(had).toBeFocused()
    await openSettings(page)
    await panel(page).getByRole('button', { name: 'Close Settings' }).click()
    await expect(panel(page)).toBeHidden()
    await expect(had).toBeFocused()
    await openSettings(page)
    await page.mouse.click(5, 5) // the backdrop, outside the panel
    await expect(panel(page)).toBeHidden()
    await expect(had).toBeFocused()

    // Keys inside the panel are not the editor's: Space does not play, and Escape only closes Settings (a Note being added stays).
    await page.keyboard.press('n')
    await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'true')
    await openSettings(page)
    await panel(page).locator('#settings-title').click()
    await page.keyboard.press('Space')
    await expect(page.locator('#play')).toHaveAttribute('aria-label', /^Play/)
    await page.keyboard.press('Escape')
    await expect(panel(page)).toBeHidden()
    await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'true')

    // The Project state cannot be read: Settings still opens and still checks the encoder.
    await app.evaluate(({ ipcMain }) => ipcMain.removeHandler('project:state'))
    await page.reload()
    await expect(page.locator('.error')).toBeVisible()
    await openSettings(page)
    await section(page, 'Setup').click()
    await expect(panel(page).locator('#encoder > span', { hasText: /^Video tools/ })).toHaveText(/^Video tools (yes|no)$/)
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('clicking a recent Project in Settings opens it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const alpha = project(root, 'Alpha')
    const beta = project(root, 'Beta')
    const userData = join(root, 'user')
    mkdirSync(userData)
    writeFileSync(join(userData, 'recent-projects.json'), JSON.stringify([alpha, beta]))
    const { app, page } = await launch({ userData })
    await expect(page).toHaveTitle('Alpha - KapeCut')
    await openSettings(page)
    const recent = panel(page).getByRole('group', { name: 'Recent Projects' }).getByRole('button')
    await expect(recent).toHaveText(['Alpha', 'Beta'])
    await recent.filter({ hasText: 'Beta' }).click()
    await expect(page).toHaveTitle('Beta - KapeCut')
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('idle minutes change the pill live and survive a restart', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const dir = project(root, 'Alpha')
    const userData = join(root, 'user')
    let { app, page } = await launch({ project: dir, userData })
    const pill = page.locator('#agent-status')
    await expect(pill).toHaveAttribute('data-s', 'idle')
    await page.clock.install()
    await openSettings(page)
    const input = page.getByLabel('Idle minutes')
    await expect(input).toHaveValue('15')
    await input.fill('2')
    await input.press('Enter') // a key in the app is activity: the pill turns active
    const saved = join(userData, 'settings.json')
    const file = () => existsSync(saved) && JSON.parse(readFileSync(saved, 'utf8'))
    await expect.poll(file).toEqual({ version: 2, idleMinutes: 2, theme: 'dark', guideSeen: false })
    await expect(pill).toHaveAttribute('data-s', 'active')
    await page.clock.fastForward(60_000)
    await expect(pill).toHaveAttribute('data-s', 'active') // not yet: 2 minutes, not 1
    await page.clock.fastForward(61_000)
    await expect(pill).toHaveAttribute('data-s', 'idle') // long before the default 15
    // Out of range: main refuses it (the page does not check), the input and the file keep 2.
    await input.fill('500')
    await input.press('Enter')
    await expect(page.locator('#settings-status')).toHaveText('Idle minutes must be a whole number, 1 to 120')
    await expect(input).toHaveValue('2')
    // Escape drops what was typed and the old refusal: nothing is saved, the reopened panel is clean.
    await input.fill('9')
    await page.keyboard.press('Escape')
    await openSettings(page)
    await expect(input).toHaveValue('2')
    await expect(page.locator('#settings-status')).toBeHidden()
    expect(file()).toEqual({ version: 2, idleMinutes: 2, theme: 'dark', guideSeen: false })
    // A click outside keeps what was typed, like any field losing focus; a theme picked straight after keeps it too.
    await input.fill('3')
    await panel(page).getByRole('navigation').getByRole('button', { name: 'Appearance' }).click()
    await panel(page).getByRole('radio', { name: 'Light' }).check()
    await expect.poll(file).toEqual({ version: 2, idleMinutes: 3, theme: 'light', guideSeen: false })
    await panel(page).getByRole('radio', { name: 'Dark' }).check()
    await expect.poll(file).toEqual({ version: 2, idleMinutes: 3, theme: 'dark', guideSeen: false })
    await section(page, 'General').click()
    await input.fill('2')
    await page.mouse.click(5, 5)
    await expect(panel(page)).toBeHidden()
    await expect.poll(file).toEqual({ version: 2, idleMinutes: 2, theme: 'dark', guideSeen: false })
    await app.close()

    ;({ app, page } = await launch({ project: dir, userData }))
    await expect(page.locator('#agent-status')).toHaveAttribute('data-s', 'idle')
    await page.clock.install()
    await openSettings(page)
    await expect(page.getByLabel('Idle minutes')).toHaveValue('2')
    await expect(page.locator('#agent-status')).toHaveAttribute('data-s', 'active') // the click
    await page.clock.fastForward(121_000)
    await expect(page.locator('#agent-status')).toHaveAttribute('data-s', 'idle')
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('the theme repaints the app at once, survives a restart, and System follows the OS live', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const dir = project(root, 'Alpha')
    const userData = join(root, 'user')
    let { app, page } = await launch({ project: dir, userData })
    const look = () => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor }))
    const saved = () => settingsIn(userData).theme
    const ground = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase())
    const dark = await look()
    expect(dark.theme).toBe('dark')
    await openSettings(page)
    await section(page, 'Appearance').click()
    const radio = (name: string) => panel(page).getByRole('radio', { name })
    await expect(radio('Dark')).toBeChecked()
    // Each option repaints the page and the window's own ground, so a reload never flashes the other one. Glass clears the
    // ground where the OS blurs the desktop behind it (Windows, Mac), and Coffee after it makes it solid again.
    // getBackgroundColor drops the alpha: a clear ground reads #000000. The blur itself is read off main's calls.
    // Main's own condition: an OS that blurs, and no reduce transparency (which also makes the tint solid).
    const reduced = await app.evaluate(({ nativeTheme }) => nativeTheme.prefersReducedTransparency)
    const blurring = blurs() && !reduced
    const glassGround = blurring ? '#000000' : BACKGROUND.glass
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      const calls: unknown[] = ((globalThis as { blurCalls?: unknown[] }).blurCalls = [])
      for (const k of ['setBackgroundMaterial', 'setVibrancy'] as const) {
        const real = win[k].bind(win) as (v: unknown) => void
        ;(win as unknown as Record<string, unknown>)[k] = (v: unknown) => (calls.push(v), real(v))
      }
    })
    for (const [name, bg, hex] of [['Light', 'rgb(238, 241, 246)', '#eef1f6'], ['Glass', reduced ? 'rgb(13, 11, 10)' : 'rgba(13, 11, 10, 0.8)', glassGround], ['Coffee', 'rgb(244, 239, 230)', '#f4efe6']]) {
      await radio(name).check()
      await expect.poll(look).toEqual({ theme: name.toLowerCase(), bg })
      await expect.poll(saved).toBe(name.toLowerCase())
      expect(await ground()).toBe(hex)
      // On a Mac, any backdrop-filter on the page paints the whole window opaque over the vibrancy, which already blurs
      // the desktop (#15): Glass frosts nothing there.
      if (name === 'Glass' && process.platform === 'darwin')
        expect(await page.evaluate(() => [...document.querySelectorAll('*')].filter((el) => getComputedStyle(el).backdropFilter !== 'none').map((el) => el.id || el.className))).toEqual([])
    }
    // Windows acrylic, Mac vibrancy, on for Glass and off after it; nothing where the OS cannot blur (Linux, Windows before 11 22H2).
    const blur = blurring ? { win32: ['acrylic', 'none'], darwin: ['under-window', null] }[process.platform as string] : []
    expect(await app.evaluate(() => (globalThis as { blurCalls?: unknown[] }).blurCalls)).toEqual(blur)
    await app.close()

    ;({ app, page } = await launch({ project: dir, userData }))
    expect((await look()).theme).toBe('coffee')
    await openSettings(page)
    await section(page, 'Appearance').click()
    await expect(radio('Coffee')).toBeChecked()
    // System is Dark or Light, never Coffee.
    await page.emulateMedia({ colorScheme: 'dark' })
    await radio('System').check()
    await expect.poll(async () => (await look()).theme).toBe('dark')
    expect((await look()).bg).toBe(dark.bg)
    await page.emulateMedia({ colorScheme: 'light' })
    await expect.poll(look).toEqual({ theme: 'light', bg: 'rgb(238, 241, 246)' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect.poll(async () => (await look()).theme).toBe('dark')
    expect(saved()).toBe('system')
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('a 0.0.1 settings file keeps its look (its light opens as Coffee, its glass as Light), and a saved Glass opens clear', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const dir = project(root, 'Alpha')
    const userData = join(root, 'user')
    mkdirSync(userData)
    for (const [version, old, now] of [[1, 'light', 'Coffee'], [1, 'glass', 'Light'], [2, 'glass', 'Glass']] as const) {
      writeFileSync(join(userData, 'settings.json'), JSON.stringify({ version, idleMinutes: 15, theme: old }))
      const { app, page } = await launch({ project: dir, userData })
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(now.toLowerCase())
      // Glass blurs from the first frame: a clear ground (getBackgroundColor drops the alpha) where the OS blurs.
      const clear = now === 'Glass' && blurs() && !(await app.evaluate(({ nativeTheme }) => nativeTheme.prefersReducedTransparency))
      expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor()) === '#000000').toBe(clear)
      await openSettings(page)
      await section(page, 'Appearance').click()
      await expect(panel(page).getByRole('radio', { name: now })).toBeChecked()
      await app.close()
    }
  } finally {
    cleanUp(root)
  }
})

test('a theme that cannot be saved is not kept: the picker, the page and the next reload stay on the old one', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const userData = join(root, 'user')
    mkdirSync(join(userData, 'settings.json'), { recursive: true }) // a folder where the file goes: every write fails
    const { app, page } = await launch({ project: project(root, 'Alpha'), userData })
    await openSettings(page)
    await section(page, 'Appearance').click()
    // click, not check: check() fails when the failed save puts Dark back before it looks (macOS CI).
    await panel(page).getByRole('radio', { name: 'Light' }).click()
    await expect(page.locator('#settings-status')).not.toBeEmpty({ timeout: 10_000 })
    await expect(panel(page).getByRole('radio', { name: 'Dark' })).toBeChecked()
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('Settings grows in and fades out on the motion tokens; reduced motion only fades', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const { app, page } = await launch({ project: project(root, 'Alpha'), userData: join(root, 'user') })
    // A long --dur-m (a value no rule hard-codes) holds the motion still enough to read mid-way.
    const hold = (on: boolean) =>
      page.evaluate((on) => (on ? document.documentElement.style.setProperty('--dur-m', '4s') : document.documentElement.style.removeProperty('--dur-m')), on)
    await hold(true)
    const read = () =>
      page.locator('#settings-panel').evaluate((el: HTMLElement) => {
        const s = getComputedStyle(el)
        return { scale: s.scale === 'none' ? 1 : Number(s.scale), opacity: Number(s.opacity), display: s.display, hits: s.pointerEvents }
      })

    await openSettings(page)
    let mid = await read()
    expect(mid.scale).toBeLessThan(1)
    expect(mid.opacity).toBeLessThan(1)
    // A running transition keeps the 4 s it started with, past expect's 5 s default on a slow runner.
    await hold(false)
    await expect.poll(async () => (await read()).scale, { timeout: 15_000 }).toBe(1)

    // Closing fades it out before it leaves layout, and the leaving panel takes no clicks.
    await hold(true)
    await page.keyboard.press('Escape')
    mid = await read()
    expect(mid.display).not.toBe('none')
    expect(mid.hits).toBe('none')
    expect(mid.opacity).toBeGreaterThan(0)
    await hold(false)
    await expect.poll(async () => (await read()).display, { timeout: 15_000 }).toBe('none')

    // Reduced motion: it only fades, both ways, and never scales.
    // The long --dur-m again: at the real one a slow runner reads the fade after it ended.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await hold(true)
    await openSettings(page)
    mid = await read()
    expect(mid.opacity).toBeLessThan(1)
    expect(mid.scale).toBe(1)
    await hold(false)
    await expect.poll(async () => (await read()).opacity, { timeout: 15_000 }).toBe(1)
    await hold(true)
    await page.keyboard.press('Escape')
    mid = await read()
    expect(mid.display).not.toBe('none') // fading out, not cut
    expect(mid.opacity).toBeGreaterThan(0)
    expect(mid.scale).toBe(1)
    await hold(false)
    await expect.poll(async () => (await read()).display, { timeout: 15_000 }).toBe('none')
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('a theme switch, from Settings or System following the OS, recolours the Note marks and the next Note picture at once (#125)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  try {
    const dir = project(root, 'Alpha') // a 200 x 200 Frame
    const when = '2026-11-24T10:00:00.000Z'
    const at = { done: false, scene: 'a.html', sceneTime: 0, time: 0, frame: 0, created: when, updated: when }
    writeFileSync(join(dir, 'notes.json'), JSON.stringify({ version: 1, next: 4, notes: [
      { n: 1, text: 'Point', ...at, point: { x: 50, y: 50 } },
      { n: 2, text: 'Box', ...at, box: { x: 100, y: 100, w: 40, h: 40 } },
      { n: 3, text: 'Stroke', ...at, stroke: [{ x: 10, y: 150 }, { x: 60, y: 180 }] },
    ] }))
    const { app, page } = await launch({ project: dir, userData: join(root, 'user') })
    await expect(page.locator('#marks .pin')).toHaveCount(3)
    // Every Note colour, read in the same task as the theme flag, so a repaint that lags a frame still fails.
    const colours = () =>
      page.evaluate(() => {
        const css = (sel: string, prop: string) => [...document.querySelectorAll(sel)].map((el) => getComputedStyle(el).getPropertyValue(prop))
        const probe = Object.assign(document.createElement('i'), { style: 'color: var(--accent)' })
        document.body.append(probe)
        const accent = getComputedStyle(probe).color
        probe.remove()
        return {
          theme: document.documentElement.dataset.theme,
          accent,
          marks: [...css('#marks .pin', 'background-color'), ...css('#marks .box', 'border-top-color'), ...css('#marks polyline', 'stroke'), ...css('.note-lane .marker', 'background-color')],
        }
      })
    // Checked on the read that first sees the new theme.
    const turnsTo = async (theme: string) => {
      let now = await colours()
      await expect.poll(async () => ((now = await colours()), now.theme)).toBe(theme)
      expect(now.marks).toHaveLength(8) // 3 pins, a box, a stroke, 3 Timeline markers
      expect(new Set(now.marks)).toEqual(new Set([now.accent]))
      return now.accent
    }
    const dark = await turnsTo('dark')
    await openSettings(page)
    await section(page, 'Appearance').click()
    const radio = (name: string) => panel(page).getByRole('radio', { name })
    await radio('Light').check()
    const light = await turnsTo('light')
    expect(light).not.toBe(dark)
    await radio('Coffee').check()
    expect(new Set([dark, light, await turnsTo('coffee')]).size).toBe(3)

    // System, both ways.
    await page.emulateMedia({ colorScheme: 'dark' })
    await radio('System').check()
    expect(await turnsTo('dark')).toBe(dark)
    await page.emulateMedia({ colorScheme: 'light' })
    expect(await turnsTo('light')).toBe(light)

    // A Note picture drawn after the switch takes the new accent too.
    await panel(page).getByRole('button', { name: 'Close' }).click()
    await page.keyboard.press('n')
    const frame = (await page.locator('#marks').boundingBox())!
    await page.mouse.click(frame.x + (150 / 200) * frame.width, frame.y + (50 / 200) * frame.height)
    await page.locator('#note-pop textarea').fill('Lighter')
    await page.keyboard.press('Enter')
    await expect.poll(() => JSON.parse(readFileSync(join(dir, 'notes.json'), 'utf8')).notes.length).toBe(4)
    const [, , ...rgb] = await pngPixel(page, 'notes/note-4.png', 150, 42) // inside the pin, above its number
    expect(`rgb(${rgb.join(', ')})`).toBe(light)
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('Build the film live turned off: the AI is not asked for steps, and it is still off after a restart', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [dir, bin]) mkdirSync(d)
  const stand = resolve('src/main/stand-in-agent.mjs')
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${stand}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${stand}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  const open = () => launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'hang' } })
  const live = (page: Page) => panel(page).getByRole('switch', { name: 'Build the film live' })
  const got = () => (existsSync(join(dir, 'got.json')) ? JSON.parse(readFileSync(join(dir, 'got.json'), 'utf8')).text : '')
  try {
    let { app, page } = await open()
    await openSettings(page)
    await expect(live(page)).toBeChecked() // as it is at first
    await expect(live(page)).toHaveAccessibleDescription(/usually finishes sooner/)
    await live(page).focus()
    await page.keyboard.press('Space')
    await expect(live(page)).not.toBeChecked()
    await expect.poll(() => settingsIn(userData).liveBuildOff).toBe(true)
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('bread')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect.poll(got, { timeout: 15_000 }).toContain('Write each Scene whole, with all its drawing, and save it once')
    expect(got()).not.toMatch(/\bsteps?\b/)

    // While it works, a change counts from the next time, and says so
    await expect(page.locator('body')).toHaveAttribute('data-running', '')
    await openSettings(page)
    await live(page).click()
    await expect(page.locator('#settings-status')).toHaveText('Your AI is at work. This counts the next time you start it.')
    await live(page).click()
    await expect.poll(() => settingsIn(userData).liveBuildOff).toBe(true)
    await app.close()

    ;({ app, page } = await open())
    await openSettings(page)
    await expect(live(page)).not.toBeChecked()
    await live(page).click()
    await expect(live(page)).toBeChecked()
    await expect.poll(() => settingsIn(userData).liveBuildOff).toBeUndefined()
    await app.close()
  } finally {
    cleanUp(root)
  }
})
