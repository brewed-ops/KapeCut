import { expect, test, type ElectronApplication } from '@playwright/test'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch'
import { native, pick, startWithoutStyle } from './menu'

// Best effort: Electron's helper processes can hold the profile a moment past close on Windows (connect.e2e.ts).
const cleanUp = (root: string) => {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  } catch {
    // left in %TEMP% for the OS to clear
  }
}

const seenOnDisk = (userData: string) => {
  try {
    return JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')).guideSeen
  } catch {
    return null // not written yet
  }
}

// ready-env marks the Guide seen for every other launch (KAPECUT_GUIDE_SEEN=1); '' gives a real first launch.
const guideReady = (app: ElectronApplication) => async () => (await native(app, 'Crew')).find((i) => i.label === 'Guide')?.enabled ?? false

const firstLaunch = { KAPECUT_GUIDE_SEEN: '' }

test('the Guide opens by itself on the first launch only; the Crew menu opens it again', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-guide-'))
  const userData = join(root, 'user')
  try {
    let { app, page } = await launch({ userData, env: firstLaunch, waitForExport: false })
    const guide = () => page.locator('#guide-panel') // the page of the launch running now
    await expect(guide()).toBeVisible({ timeout: 15_000 })
    // The whole way, each step naming the real button or menu item it points at.
    const steps = guide().locator('ol > li')
    await expect(steps).toHaveCount(9)
    for (const [i, labels] of [['New project'], ['Follow a video', 'From scratch'], ['No sound', 'Yes'], [], ['Start'], ['Note', 'Ask your AI'], ['Undo'], ['Safe zone'], ['Export']].entries())
      await expect(steps.nth(i).locator('.button-name')).toHaveText(labels)
    // Kept in settings.json before the app closes, so the relaunch below reads it.
    await expect.poll(() => seenOnDisk(userData), { timeout: 15_000 }).toBe(true)
    await page.locator('#guide-close').click()
    await expect(guide()).toBeHidden()
    await app.close()

    ;({ app, page } = await launch({ userData, env: firstLaunch, waitForExport: false }))
    // The Guide item is enabled once the launch has decided whether to open it.
    await expect.poll(guideReady(app), { timeout: 15_000 }).toBe(true)
    await expect(guide()).toBeHidden()
    await pick(page, 'Crew', 'Guide')
    await expect(guide()).toBeVisible()
    // Wide, and all of it at once in a window most people have; two tabs, by click and by keyboard.
    await page.setViewportSize({ width: 1280, height: 900 })
    const size = await guide().evaluate((p) => [(p as HTMLElement).offsetWidth, p.querySelector('.body')!.scrollHeight - p.querySelector('.body')!.clientHeight])
    expect(size).toEqual([1040, 0])
    await guide().getByRole('tab', { name: 'Steps' }).press('ArrowRight')
    await expect(guide().getByRole('tab', { name: 'Keys' })).toBeFocused()
    await expect(guide().getByRole('tabpanel', { name: 'Keys' })).toBeVisible()
    await expect(guide().locator('ol > li').first()).toBeHidden()
    await guide().getByRole('tab', { name: 'Steps' }).click()
    await expect(guide().locator('ol > li').first()).toBeVisible()
    await page.setViewportSize({ width: 800, height: 600 })
    expect(await guide().evaluate((p) => [p.getBoundingClientRect().width <= innerWidth, p.querySelector('.body')!.scrollWidth <= p.querySelector('.body')!.clientWidth])).toEqual([true, true])
    // A short window: the steps scroll inside the panel, so the last one is reachable.
    await page.setViewportSize({ width: 1000, height: 420 })
    // The wheel, not scrollIntoView: script scrolls even an overflow: hidden box, a user cannot.
    await page.locator('#guide-panel ol').hover({ position: { x: 20, y: 20 } })
    await page.mouse.wheel(0, 2000)
    // Inside the panel, not cut off by its rounded frame (a flex body without min-height 0 never scrolls).
    const bottoms = () => page.locator('#guide-panel').evaluate((p) => [p.querySelector('li:last-child')!.getBoundingClientRect().bottom, p.getBoundingClientRect().bottom])
    await expect.poll(async () => { const [li, panel] = await bottoms(); return li <= panel }).toBe(true)
    // Step 1's drop on the window: the Guide steps aside so its result shows.
    await page.evaluate(() => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File(['x'], 'brief.txt'))
      document.body.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
    })
    await expect(guide()).toBeHidden()
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('on a first launch the Guide waits for the Setup window to close, not opening over it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-guide-'))
  try {
    // An outdated skill lets the app in while the Setup window stays to say so, until Go on (setup.e2e.ts).
    const home = join(root, 'home')
    cpSync(resolve('skills/kapecut'), join(home, '.claude', 'skills', 'kapecut'), { recursive: true })
    writeFileSync(join(home, '.claude', 'skills', 'kapecut', 'SKILL.md'), 'my own edit')
    const { app, page } = await launch({ userData: join(root, 'user'), env: { ...firstLaunch, USERPROFILE: home, HOME: home }, waitForExport: false })
    try {
      const setup = page.getByRole('dialog', { name: 'An update for your AI.' })
      await expect(setup.locator('#setup-about')).toContainText('Nothing is missing.')
      // Enabled once the launch has decided about the Guide: it stays shut while Setup shows.
      await expect.poll(guideReady(app), { timeout: 15_000 }).toBe(true)
      await expect(page.locator('#guide-panel')).toBeHidden()
      await setup.getByRole('button', { name: 'Go on' }).click()
      await expect(setup).toBeHidden()
      await expect(page.locator('#guide-panel')).toBeVisible()
    } finally {
      await app.close().catch(() => {})
    }
  } finally {
    cleanUp(root)
  }
})

test('the model warning sits on the empty editor and beside Connect my AI program', async () => {
  const warning = 'Results depend on the AI model you use'
  let { app, page } = await launch({ waitForExport: false })
  await expect(page.locator('#stage .error .model-warning')).toHaveText(warning, { timeout: 15_000 })
  await expect(page.locator('#stage .error .model-warning')).toBeVisible()
  await app.close()

  const root = mkdtempSync(join(tmpdir(), 'kapecut-guide-'))
  try {
    const folder = join(root, 'Lumen')
    mkdirSync(folder)
    ;({ app, page } = await launch({ project: folder, waitForExport: false }))
    await startWithoutStyle(page)
    await expect(page.locator('#connect')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('#connect + #connect-warning')).toBeVisible()
    await expect(page.locator('#connect-warning')).toHaveText(warning)
    await expect(page.locator('#connect')).toHaveCSS('height', '32px') // --control-h-export
    await app.close()
  } finally {
    cleanUp(root)
  }
})

test('Crew > Keys opens the Guide at its list of keys: those of the menus, and those held or pressed on a picked thing', async () => {
  const { app, page } = await launch({ waitForExport: false })
  try {
    await pick(page, 'Crew', 'Keys')
    const keys = page.locator('#guide-keys')
    await expect(keys.getByRole('heading', { name: 'Keys', exact: true })).toBeInViewport()
    const row = (says: string) => keys.locator('li', { hasText: says }).locator('kbd')
    await expect(row('Split at the playhead')).toHaveText([process.platform === 'darwin' ? '\u2318B' : 'Ctrl+B'])
    await expect(row('Slip sound a Frame earlier')).toHaveText(['['])
    await expect(row('Add or remove a point of the Part here')).toHaveCount(1)
    await expect(row('its speed')).toHaveText(['F'])
    await expect(row('no snapping')).toHaveCount(1)
    await expect(keys).toContainText('grip at the foot of a sound')
    // All of it is reached by the wheel.
    await keys.hover()
    await page.mouse.wheel(0, 9000)
    await expect(keys.locator('li').last()).toBeInViewport({ ratio: 1 })
  } finally {
    await app.close()
  }
})
