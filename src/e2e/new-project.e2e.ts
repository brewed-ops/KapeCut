import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { fromScratch, pick, startWithoutStyle, toEditor } from './menu'

// The first screen of a new Project (#113): where it will be posted, what size, how to start.
const cleanUp = (...dirs: string[]) => {
  for (const dir of dirs)
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    } catch {
      // left in the temp folder for the OS
    }
}
const temp = () => mkdtempSync(join(tmpdir(), 'kapecut-new-'))
const saved = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const place = (page: Page, name: string) => page.getByRole('group', { name: 'Where will you post it?' }).getByRole('button', { name, exact: true })
const size = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Size' }).getByRole('radio', { name })
const says = (page: Page) => page.locator('#new-zone')
/** Whether the preview's film covers a place of its canvas, as parts of its width and height. */
const drawn = (page: Page, x: number, y: number) =>
  page.locator('#new canvas').evaluate((c: HTMLCanvasElement, [x, y]) => c.getContext('2d')!.getImageData(c.width * x, c.height * y, 1, 1).data[3] > 0, [x, y])
const videosIn = (app: ElectronApplication, dir: string) => app.evaluate(({ app }, dir) => app.setPath('videos', dir), dir)
async function withFolder(run: (page: Page, dir: string, app: ElectronApplication) => Promise<void>) {
  const dir = temp()
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await expect(page.locator('#new')).toBeVisible({ timeout: 15_000 })
    await run(page, dir, app)
  } finally {
    await app.close()
    cleanUp(dir)
  }
}

test('tall Platforms go together, YouTube is wide, Somewhere else leaves the size; the preview follows and says about the safe zone', async () => {
  await withFolder(async (page, dir) => {
    await expect(place(page, 'TikTok')).toHaveAttribute('aria-pressed', 'true')
    await expect(size(page, /Tall/)).toBeChecked()
    await place(page, 'YouTube Shorts').click()
    for (const name of ['TikTok', 'YouTube Shorts']) await expect(place(page, name)).toHaveAttribute('aria-pressed', 'true')
    await expect(says(page)).toHaveText('Tall 9:16. The dashed line is what TikTok and YouTube Shorts leave free.')
    // A tall film reaches the top of its canvas and not the sides; a wide one the other way round.
    await expect.poll(() => drawn(page, 0.5, 0.05)).toBe(true)
    expect(await drawn(page, 0.02, 0.5)).toBe(false)

    await place(page, 'YouTube').click()
    await expect(place(page, 'YouTube')).toHaveAttribute('aria-pressed', 'true')
    for (const name of ['TikTok', 'YouTube Shorts']) await expect(place(page, name)).toHaveAttribute('aria-pressed', 'false')
    await expect(size(page, /Wide/)).toBeChecked()
    await expect(says(page)).toHaveText('Wide 16:9. No safe zone: the apps give no numbers for this shape.')
    await expect.poll(async () => [await drawn(page, 0.5, 0.05), await drawn(page, 0.02, 0.5)]).toEqual([false, true])

    await place(page, 'Somewhere else').click()
    await expect(place(page, 'YouTube')).toHaveAttribute('aria-pressed', 'false')
    await expect(size(page, /Wide/)).toBeChecked()
    await size(page, /Square/).check()
    await expect(place(page, 'Somewhere else')).toHaveAttribute('aria-pressed', 'true')
    await expect(says(page)).toContainText('Square 1:1. No safe zone')
    expect(existsSync(join(dir, 'project.json'))).toBe(false) // nothing is written before a way in is picked

    // Nothing moves for who asked for that: the shape is there at once.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await size(page, /Wide/).check()
    expect(await drawn(page, 0.5, 0.05)).toBe(false)
    await size(page, /Tall/).check()
    expect(await drawn(page, 0.5, 0.05)).toBe(true)
  })
})

test('the choice is written, the editor opens in the layout for it, Change asks again, and the Agent builds on it', async () => {
  await withFolder(async (page, dir) => {
    await place(page, 'Instagram Reels').click()
    await startWithoutStyle(page)
    expect(saved(dir)).toEqual({ size: { w: 1080, h: 1920 }, fps: 30, platforms: ['tiktok', 'instagram-reels'], scenes: [] })
    await expect(page.locator('.set-up .chosen')).toContainText('Tall 9:16, for TikTok and Instagram Reels')
    const places = async () => {
      const [view, timeline, main] = await Promise.all([boxOf(page.locator('#view')), boxOf(page.locator('#timeline')), boxOf(page.locator('#main'))])
      return { beside: view.x >= timeline.x + timeline.width, over: view.y + view.height <= timeline.y, tall: view.height > view.width, inside: view.x + view.width <= main.x + main.width + 1 }
    }
    expect(await places()).toEqual({ beside: true, over: false, tall: true, inside: true }) // the tall window: the Stage at the right, full height

    await page.getByRole('button', { name: 'Change where you post it and the size' }).click()
    await expect(place(page, 'Instagram Reels')).toHaveAttribute('aria-pressed', 'true') // as it was left
    await place(page, 'YouTube').click()
    await startWithoutStyle(page)
    expect(saved(dir)).toEqual({ size: { w: 1920, h: 1080 }, fps: 30, platforms: ['youtube'], scenes: [] })
    expect(await places()).toMatchObject({ beside: false, over: true, tall: false })

    // The Agent keeps what it finds there and adds its Scene.
    writeFileSync(join(dir, 'a.html'), '<canvas id="c" width="1920" height="1080"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>')
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...saved(dir), scenes: ['a.html'] }))
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#new')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Where it will be posted: YouTube' })).toBeVisible()
    await expect(page.locator('#zone')).toBeHidden()
    await page.keyboard.press('s')
    await expect(page.locator('#zone-pop')).toContainText('This film is 16:9. Safe zones are for 9:16 films')
  })
})

test('all of it by keyboard, each thing with its name, role and state', async () => {
  await withFolder(async (page, dir) => {
    await expect(page.getByRole('heading', { name: 'Where will you post it?' })).toBeFocused() // read out first
    await page.keyboard.press('Tab')
    await expect(place(page, 'TikTok')).toBeFocused()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab')
    await expect(place(page, 'YouTube')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(place(page, 'YouTube')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('status').filter({ has: page.locator('xpath=self::*[@id="new-zone"]') })).toContainText('Wide 16:9.') // announced
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(size(page, /Wide/)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(size(page, /Square/)).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: /^Follow a video/ })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: /^From scratch/ })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: /^Edit it myself/ })).toBeFocused()
    // The way in for who runs an Agent of their own: past the wall, on to the prompt it is given.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Use my own AI program' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#new')).toBeHidden()
    await expect(page.locator('#pick')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Connect my AI program' })).toBeFocused()
    expect(saved(dir)).toMatchObject({ size: { w: 1080, h: 1080 }, platforms: ['youtube'] })
  })
})

test('it fits every window the app allows, and Follow a video opens the screen for it', async () => {
  await withFolder(async (page) => {
    for (const [width, height] of [[1000, 600], [1199, 700], [1280, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height })
      expect(await page.locator('#new').evaluate((el) => [el.scrollHeight <= el.clientHeight, el.scrollWidth <= el.clientWidth]), `${width}x${height}`).toEqual([true, true])
    }
    await page.getByRole('button', { name: /^Follow a video/ }).click()
    await expect(page.getByRole('heading', { name: 'Drop in a video and your files.' })).toBeFocused()
  })
})

test('an existing Project never shows it, started or finished; one with a broken file says so', async () => {
  const [started, older] = [temp(), temp()]
  writeFileSync(join(started, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, platforms: [], scenes: [] }))
  mkdirSync(join(older, 'style'))
  for (const f of ['style.md', 'template.json', 'motion.js']) writeFileSync(join(older, 'style', f), readFileSync(join('src/e2e/fixtures/templates/stand-in', f)))
  const seen = (page: Page) => page.evaluate(() => (window as unknown as { asked?: boolean }).asked)
  const watch = (page: Page) =>
    page.addInitScript(() => {
      new MutationObserver(() => document.querySelector('#new:not([hidden])') && Object.assign(window, { asked: true })).observe(document, { subtree: true, childList: true, attributes: true })
    })
  try {
    for (const [dir, ready] of [[started, '#follow'], [older, '.set-up'], ['examples/three-scenes', '#strips > *'], [broken(), '.error']]) {
      const { app, page } = await launch({ project: dir, waitForExport: false })
      try {
        await watch(page)
        await page.reload()
        await expect(page.locator(ready).first()).toBeVisible({ timeout: 15_000 })
        await expect(page.locator('#new')).toBeHidden()
        expect(await seen(page), dir).toBeUndefined()
      } finally {
        await app.close()
      }
    }
  } finally {
    cleanUp(started, older, ...made)
  }
})
const made: string[] = []
const broken = () => {
  const dir = temp()
  made.push(dir)
  writeFileSync(join(dir, 'project.json'), '{ not json')
  return dir
}

test('New project needs no folder of the user: it makes one, from the first launch and from the File menu', async () => {
  const videos = temp()
  const { app, page } = await launch({ waitForExport: false })
  try {
    await videosIn(app, videos)
    await page.getByRole('button', { name: 'New project' }).click({ timeout: 15_000 })
    await expect(page.locator('#new')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('#project')).toContainText('New video')
    await place(page, 'YouTube').click()
    await fromScratch(page)
    expect(saved(join(videos, 'KapeCut', 'New video')).platforms).toEqual(['youtube'])
    await toEditor(page)
    await pick(page, 'File', 'New project')
    await expect(page.locator('#project')).toContainText('New video 2', { timeout: 15_000 })
    await expect(page.locator('#new')).toBeVisible()
  } finally {
    await app.close()
    cleanUp(videos)
  }
})
