import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { pick, startWithoutStyle } from './menu'
// @ts-expect-error plain JS, shared with the shot script
import { manyTemplates } from '../../scripts/many-templates.mjs'

// The style screen (#80, ADR 0011): a wall of Templates that play, and the copy of one in the Project, its Style.
const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
// Best effort: Electron's helper processes can hold a folder a moment past close on Windows.
const cleanUp = (...dirs: string[]) => {
  for (const dir of dirs)
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    } catch {
      // left in the temp folder for the OS
    }
}
const wall = (page: Page) => page.getByRole('listbox', { name: 'Templates' })
const tile = (page: Page, name: string) => wall(page).getByRole('option', { name })
const picked = (page: Page) => wall(page).locator('[aria-selected="true"] .name')
const playing = (page: Page) => page.locator('#pick video').evaluateAll((all) => all.filter((v) => !(v as HTMLVideoElement).paused && (v as HTMLVideoElement).currentTime > 0).map((v) => v.closest('[role="option"]')!.querySelector('.name')!.textContent))
const connectPrompt = async (app: ElectronApplication, page: Page) => {
  await app.evaluate(({ clipboard }) => clipboard.writeText(''))
  await page.getByRole('button', { name: 'Connect your agent' }).click()
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Project folder')
  return app.evaluate(({ clipboard }) => clipboard.readText())
}
const answerOpen = (app: ElectronApplication, dir: string) =>
  app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
  }, dir)

test('from the wall to an Agent\'s first Scene: the shipped stand-in becomes the Style, the prompt names it, the Scene draws with it', async () => {
  const dir = temp('style')
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await expect(page.getByRole('heading', { name: 'Pick how it moves.' })).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.set-up')).toBeHidden() // the editor waits behind it
    await expect(tile(page, 'Stand-in').locator('.tag')).toHaveText('Placeholder') // marked as one
    await expect.poll(() => playing(page)).toEqual(['Stand-in']) // the clip made from its examples
    await page.getByRole('button', { name: 'Use this style' }).click()

    await expect(page.locator('#pick')).toBeHidden()
    await expect(page.locator('.set-up')).toContainText('Style: Stand-in')
    expect(readFileSync(join(dir, 'style', 'style.md'), 'utf8')).toBe(readFileSync('skills/templates/stand-in/style.md', 'utf8'))
    // The Library shows it as one item, and its Scenes are not the film's.
    await expect(page.locator('#file-list > li')).toHaveCount(1)
    await expect(page.locator('#file-list > li')).toHaveAttribute('data-file', 'style')
    await expect(page.locator('#scene-list > li')).toHaveCount(0)
    expect(await connectPrompt(app, page)).toContain('This Project has a Style, "Stand-in": read `style/style.md`')

    // What SKILL.md tells the Agent to do: start from an example, its shared files now under style/.
    writeFileSync(join(dir, 'scene-1.html'), readFileSync(join(dir, 'style/examples/scene-1.html'), 'utf8').replace('../motion.js', 'style/motion.js').replaceAll('Just a stand-in', 'Fresh bread'))
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['scene-1.html'] }))
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#pick')).toBeHidden()
    await expect(page.locator('.error')).toHaveCount(0)
    await expect(page.locator('#scene-list > li')).toHaveCount(1)
    await expect(page.locator('#file-list > li')).toHaveCount(1)
    expect(await connectPrompt(app, page)).toContain('This Project has a Style, "Stand-in"')
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('Start without a style and Escape leave the folder as it was; New from template brings the wall back', async () => {
  const [dir, built] = [temp('plain'), temp('built')]
  cpSync('examples/three-scenes', built, { recursive: true })
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await startWithoutStyle(page)
    await expect(page.locator('.set-up')).toBeVisible()
    await expect(page.locator('.set-up')).not.toContainText('Style:')
    expect(existsSync(join(dir, 'style'))).toBe(false)
    expect(await connectPrompt(app, page)).not.toContain('Style')

    await pick(page, 'File', 'New from template...')
    await expect(tile(page, 'Stand-in')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('#pick')).toBeHidden()

    // A film that has its Scenes is left alone: a new one starts in another folder, asked for first.
    await answerOpen(app, built)
    await pick(page, 'File', 'Open folder...')
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#pick')).toBeHidden()
    await answerOpen(app, dir)
    await pick(page, 'File', 'New from template...')
    await expect(tile(page, 'Stand-in')).toBeVisible({ timeout: 15_000 })
    expect(existsSync(join(built, 'style'))).toBe(false)
  } finally {
    await app.close()
    cleanUp(dir, built)
  }
})

test('New from template with no Project open asks for the folder first', async () => {
  const dir = temp('fresh')
  const { app, page } = await launch({ waitForExport: false })
  try {
    await expect(page.locator('#stage .error')).toContainText('Open a Project folder', { timeout: 15_000 })
    await expect(page.locator('#pick')).toBeHidden()
    await answerOpen(app, dir)
    await pick(page, 'File', 'New from template...')
    await expect(tile(page, 'Stand-in')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('#project')).toContainText(dir.split(/[\\/]/).pop()!)
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('a folder of the user\'s called style is never written into', async () => {
  const dir = temp('mine')
  mkdirSync(join(dir, 'style'))
  writeFileSync(join(dir, 'style', 'motion.js'), 'mine')
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await page.getByRole('button', { name: 'Use this style' }).click({ timeout: 15_000 })
    await expect(page.locator('#pick-status')).toContainText('already has something called style')
    await expect(page.locator('#pick')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Use this style' })).toBeEnabled()
    expect(readFileSync(join(dir, 'style', 'motion.js'), 'utf8')).toBe('mine')
    expect(existsSync(join(dir, 'style', 'style.md'))).toBe(false)
    await startWithoutStyle(page)
    await expect(page.locator('#file-list > li[data-file="style/motion.js"]')).toBeVisible() // not a Style: listed as it is
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('sixty Templates: kinds and search from their cards, two at most play, all of it by keyboard; a broken one is named in the log', async () => {
  test.setTimeout(120_000)
  const [root, dir]: string[] = [manyTemplates(60), temp('sixty')]
  mkdirSync(join(root, 'half-done'))
  writeFileSync(join(root, 'half-done', 'template.json'), '{ "version": 1, "name": "Half" }')
  let stderr = ''
  const { app, page } = await launch({ project: dir, env: { KAPECUT_TEMPLATES: root }, waitForExport: false, onLaunch: (app) => app.process().stderr?.on('data', (d: Buffer) => (stderr += String(d))) })
  try {
    await expect(wall(page).getByRole('option')).toHaveCount(60, { timeout: 15_000 })
    await expect.poll(() => stderr).toMatch(/Template "half-done" skipped: .*style\.md is missing/)
    await expect(page.locator('#pick-count')).toHaveText('60 Templates')

    // Only the picked one plays, then the hovered one with it; the rest hold their still.
    await page.locator('#pick h2').first().hover() // the machine's own pointer may be over a tile
    await expect.poll(() => playing(page)).toEqual(['Test 01'])
    await tile(page, 'Test 03').hover()
    await expect.poll(() => playing(page)).toEqual(['Test 01', 'Test 03'])
    await tile(page, 'Test 02').hover()
    await expect.poll(() => playing(page)).toEqual(['Test 01', 'Test 02'])
    await expect(page.locator('#pick video')).toHaveCount(2)
    await page.locator('#pick h2').first().hover()
    await expect(page.locator('#pick video')).toHaveCount(1)

    // The wall scrolls with the wheel, and stills below load on the way.
    const last = tile(page, 'Test 60')
    await expect(last).not.toBeInViewport()
    const area = await boxOf(page.locator('#pick-wall'))
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
    await page.mouse.wheel(0, 100_000)
    await expect(last).toBeInViewport()
    await expect.poll(() => last.locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
    await expect.poll(() => page.locator('#pick video').count()).toBeLessThanOrEqual(2)

    // Keyboard: side by side, row by row, first and last; the picked tile comes into view.
    await tile(page, 'Test 60').click()
    await expect(picked(page)).toHaveText('Test 60')
    await page.keyboard.press('ArrowLeft')
    await expect(picked(page)).toHaveText('Test 59')
    const from = await tile(page, 'Test 59').boundingBox()
    await page.keyboard.press('ArrowUp')
    const up = wall(page).locator('[aria-selected="true"]')
    await expect(up).toBeFocused()
    await expect(up).toBeInViewport()
    await expect(picked(page)).not.toHaveText(/Test (58|59|60)/)
    const at = await up.boundingBox()
    expect(Math.abs(at!.x + at!.width / 2 - (from!.x + from!.width / 2))).toBeLessThan(from!.width * 2)

    // Kinds come from the cards; the search narrows them.
    await page.getByRole('button', { name: 'how-to', exact: true }).click()
    await expect(page.locator('#pick-count')).toHaveText('9 of 60')
    await expect(wall(page).getByRole('option')).toHaveCount(9)
    await expect(picked(page)).toHaveText(/Test/) // the picked one is always one on the wall
    await page.getByRole('searchbox', { name: 'Search Templates' }).fill('number 09')
    await expect(wall(page).getByRole('option')).toHaveCount(1)
    await expect(page.locator('#pick-name')).toHaveText('Test 09')
    await page.getByRole('searchbox').fill('nothing like it')
    await expect(page.locator('#pick-none')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Use this style' })).toBeDisabled()
    await page.keyboard.press('Escape') // clears the search first
    await expect(page.locator('#pick')).toBeVisible()
    await expect(wall(page).getByRole('option')).toHaveCount(9)
    await page.getByRole('button', { name: 'All', exact: true }).click()

    // Reduced motion: nothing plays, picked or hovered.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('#pick video')).toHaveCount(0)
    await tile(page, 'Test 02').hover()
    await tile(page, 'Test 02').click()
    await expect(page.locator('#pick-name')).toHaveText('Test 02')
    await expect(page.locator('#pick video')).toHaveCount(0)

    // From the search to a tile to the Project without the mouse.
    await page.getByRole('searchbox').focus()
    await page.keyboard.type('number 60')
    await page.keyboard.press('ArrowDown')
    await expect(tile(page, 'Test 60')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#pick')).toBeHidden()
    expect(JSON.parse(readFileSync(join(dir, 'style', 'template.json'), 'utf8')).name).toBe('Test 60')
  } finally {
    await app.close()
    cleanUp(root, dir)
  }
})
