import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { connectRow, fromScratch, item, open, pick, startWithoutStyle, toEditor } from './menu'
// @ts-expect-error plain JS, shared with the shot script
import { manyTemplates } from '../../scripts/many-templates.mjs'

// The style screen (#80, ADR 0011): a wall of Templates that play, and the copy of one in the Project, its Style.
/** A collection of one placeholder: the shipped Templates come and go, and each is megabytes. */
const KAPECUT_TEMPLATES = 'src/e2e/fixtures/templates'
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
/** From the large button before the first Scene, and from the list of AIs in the ask box after it. */
const connectPrompt = async (app: ElectronApplication, page: Page) => {
  await app.evaluate(({ clipboard }) => clipboard.writeText(''))
  await ((await page.locator('.set-up').isVisible()) ? page.getByRole('button', { name: 'Connect my AI program' }) : await connectRow(page)).click()
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Project folder')
  return app.evaluate(({ clipboard }) => clipboard.readText())
}
const answerOpen = (app: ElectronApplication, dir: string) =>
  app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
  }, dir)

test('from the wall to an Agent\'s first Scene: the picked Template becomes the Style, the prompt names it, the Scene draws with it', async () => {
  const dir = temp('style')
  const { app, page } = await launch({ project: dir, env: { KAPECUT_TEMPLATES }, waitForExport: false })
  try {
    await fromScratch(page)
    await expect(page.getByRole('heading', { name: 'Pick how it moves.' })).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.set-up')).toBeHidden() // the editor waits behind it
    await expect(tile(page, 'Stand-in').locator('.tag')).toHaveText('Placeholder') // marked as one
    await tile(page, 'Stand-in').click()
    await expect.poll(() => playing(page)).toEqual(['Stand-in']) // the clip made from its examples
    await page.getByRole('button', { name: 'Use this look' }).click()

    await expect(page.locator('#pick')).toBeHidden()
    await toEditor(page) // back on the From scratch screen (#119), and on
    await expect(page.locator('.set-up')).toContainText('Look: Stand-in')
    expect(readFileSync(join(dir, 'style', 'style.md'), 'utf8')).toBe(readFileSync('src/e2e/fixtures/templates/stand-in/style.md', 'utf8'))
    // The Library shows it as one item, and its Scenes are not the film's.
    await expect(page.locator('#file-list > li')).toHaveCount(1)
    await expect(page.locator('#file-list > li')).toHaveAttribute('data-file', 'style')
    await expect(page.locator('#scene-list > li')).toHaveCount(0)
    expect(await connectPrompt(app, page)).toContain('This Project has a Style, "Stand-in": read `style/style.md`')

    // What SKILL.md tells the Agent to do: start from an example, its shared files now under style/.
    writeFileSync(join(dir, 'scene-1.html'), readFileSync(join(dir, 'style/examples/scene-1.html'), 'utf8').replaceAll('src="../', 'src="style/').replaceAll('Just a stand-in', 'Fresh bread'))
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
  const { app, page } = await launch({ project: dir, env: { KAPECUT_TEMPLATES }, waitForExport: false })
  try {
    await startWithoutStyle(page)
    await expect(page.locator('.set-up')).toBeVisible()
    await expect(page.locator('.set-up')).not.toContainText('Style:')
    expect(existsSync(join(dir, 'style'))).toBe(false)
    expect(await connectPrompt(app, page)).not.toContain('Style')

    await pick(page, 'File', 'New from template...')
    await expect(wall(page).getByRole('option').first()).toBeFocused()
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
  const { app, page } = await launch({ env: { KAPECUT_TEMPLATES }, waitForExport: false })
  try {
    await expect(page.locator('#stage .error')).toContainText('Open a Project folder', { timeout: 15_000 })
    await expect(page.locator('#pick')).toBeHidden()
    await answerOpen(app, dir)
    await pick(page, 'File', 'New from template...')
    await fromScratch(page)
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
    await fromScratch(page)
    await page.getByRole('button', { name: 'Use this look' }).click({ timeout: 15_000 })
    await expect(page.locator('#pick-status')).toContainText('already has something called style')
    await expect(page.locator('#pick')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Use this look' })).toBeEnabled()
    expect(readFileSync(join(dir, 'style', 'motion.js'), 'utf8')).toBe('mine')
    expect(existsSync(join(dir, 'style', 'style.md'))).toBe(false)
    await startWithoutStyle(page)
    await page.locator('#files-all').click() // no clip, picture or sound, so it is among all the files
    await expect(page.locator('#file-list > li[data-file="style/motion.js"]')).toBeVisible() // not a Style: listed as it is
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

// The Templates tab (#83).
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const inUse = (page: Page) => page.locator('#templates .tile:has(.now) .name')
const clip = (app: ElectronApplication) => app.evaluate(({ clipboard }) => clipboard.readText())
/** Moves what main trashes into bin instead of the machine's own trash. */
const trashInto = (app: ElectronApplication, bin: string) =>
  app.evaluate(({ shell }, bin) => {
    const { renameSync } = process.getBuiltinModule('node:fs')
    const { basename, join } = process.getBuiltinModule('node:path')
    shell.trashItem = async (path) => renameSync(path, join(bin, basename(path)))
  }, bin)
/** A film of two Scenes drawn with the stand-in, one of them loading its motion helper. */
function film(style = true) {
  const dir = temp('film')
  if (style) cpSync('src/e2e/fixtures/templates/stand-in', join(dir, 'style'), { recursive: true })
  const scene = readFileSync('src/e2e/fixtures/templates/stand-in/examples/scene-1.html', 'utf8')
  writeFileSync(join(dir, 'a.html'), scene.replaceAll('src="../', 'src="style/'))
  writeFileSync(join(dir, 'b.html'), '<canvas id="c" width="1080" height="1920"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Film', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html', 'b.html'] }))
  if (!style) writeFileSync(join(dir, 'a.html'), readFileSync(join(dir, 'b.html')))
  return dir
}
/** The stand-in and one more Template, whose motion helper has none of the stand-in's functions. */
function twoTemplates() {
  const root = temp('two')
  for (const id of ['stand-in', 'neon']) cpSync('src/e2e/fixtures/templates/stand-in', join(root, id), { recursive: true })
  const card = JSON.parse(readFileSync(join(root, 'neon', 'template.json'), 'utf8'))
  writeFileSync(join(root, 'neon', 'template.json'), JSON.stringify({ ...card, name: 'Neon', standIn: false, credit: 'Somebody, MIT' }))
  writeFileSync(join(root, 'neon', 'motion.js'), 'const neon = {}')
  return root
}
const filesOf = (dir: string) => Object.fromEntries(['a.html', 'b.html', 'project.json'].map((f) => [f, readFileSync(join(dir, f), 'utf8')]))

test('the Templates tab marks the Style, changes it, leaves the Scenes alone and copies the prompt that redraws them', async () => {
  const [root, dir, bin] = [twoTemplates(), film(), temp('bin')]
  const { app, page } = await launch({ project: dir, env: { KAPECUT_TEMPLATES: root }, onLaunch: (app) => trashInto(app, bin) })
  try {
    await expect(page.locator('#file-list')).toBeVisible() // Media is in front
    await expect(page.locator('#templates')).not.toBeVisible()
    const row = await boxOf(page.locator('#files .titlebar'))
    await tab(page, 'Templates').click()
    expect(await boxOf(page.locator('#templates .titlebar'))).toEqual(row) // in the place of Media, not under it
    await expect(page.locator('#file-list')).not.toBeVisible()
    await expect(page.locator('#templates-now')).toHaveText('Look: Stand-in')
    await expect(inUse(page)).toHaveText('Stand-in')
    await expect(page.locator('#templates .tile[aria-selected="true"] .name')).toHaveText('Stand-in') // starts on it
    await expect(page.locator('#templates-use')).toBeHidden() // nothing to change to
    await expect.poll(() => page.locator('#templates video.on').count()).toBe(1)
    // The check is painted over the clip, which joins the picture after it.
    expect(await page.locator('#templates .now').evaluate((el) => Number(getComputedStyle(el).zIndex))).toBeGreaterThan(0)

    const before = filesOf(dir)
    await expect(page.locator('#templates-credit')).toBeHidden() // ours
    await page.locator('#templates').getByRole('option', { name: 'Neon' }).click()
    await expect(page.locator('#templates-credit')).toHaveText('Look by: Somebody, MIT')
    await expect(page.locator('#templates-credit')).toBeVisible()
    await page.getByRole('button', { name: 'Change to this look' }).click()
    await expect(inUse(page)).toHaveText('Neon')
    await expect(page.locator('#templates-now')).toHaveText('Look: Neon')
    await expect(page.locator('#replace-style')).toBeHidden() // untouched: nothing to ask
    await expect(page.locator('#templates-status')).toContainText('still in the old look')
    expect(JSON.parse(readFileSync(join(dir, 'style', 'template.json'), 'utf8')).name).toBe('Neon')
    expect(readFileSync(join(bin, 'style-old', 'motion.js'), 'utf8')).toBe(readFileSync('src/e2e/fixtures/templates/stand-in/motion.js', 'utf8'))
    expect(filesOf(dir)).toEqual(before) // KapeCut redraws nothing
    // The Scene that used the old helper is loaded again, so its clip says the truth about it.
    await expect(page.locator('#strips > div').first().locator('.badge')).toHaveText('Error')
    await expect(page.locator('#strips > div').first().locator('.badge')).toBeVisible()

    await page.getByRole('button', { name: 'Restyle prompt' }).click()
    await expect.poll(() => clip(app)).toContain('new Style, "Neon", in `style/style.md`. Redraw these Scenes in it: a.html, b.html.')
    await app.evaluate(({ clipboard }) => clipboard.writeText(''))
    await tab(page, 'Media').click()
    await expect(page.locator('#scene-list > li').first().locator('.badge')).toBeVisible()
    await pick(page, 'Clip', 'Copy Restyle prompt')
    await expect.poll(() => clip(app)).toContain('"Neon"')
    await expect(page.locator('#templates video')).toHaveCount(0) // unseen, nothing plays
  } finally {
    await app.close()
    cleanUp(root, dir, bin)
  }
})

test('an edited Style is replaced only after the question; a trash that refuses keeps it', async () => {
  const [root, dir, bin] = [twoTemplates(), film(), temp('bin')]
  writeFileSync(join(dir, 'style', 'style.md'), 'My own rules')
  const { app, page } = await launch({ project: dir, env: { KAPECUT_TEMPLATES: root }, onLaunch: (app) => app.evaluate(({ shell }) => void (shell.trashItem = () => Promise.reject(new Error('No trash here')))) })
  try {
    await tab(page, 'Templates').click()
    await page.locator('#templates').getByRole('option', { name: 'Neon' }).click()
    const ask = page.locator('#replace-style')
    const change = page.getByRole('button', { name: 'Change to this look' })
    const guide = () => readFileSync(join(dir, 'style', 'style.md'), 'utf8')
    await change.click()
    await expect(ask).toBeVisible()
    await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(ask).toBeHidden()
    expect(guide()).toBe('My own rules')
    await expect(inUse(page)).toHaveText('Stand-in')

    await change.click()
    await ask.getByRole('button', { name: 'Replace' }).click()
    await expect(page.locator('#replace-style-status')).toContainText('No trash here')
    expect(guide()).toBe('My own rules')
    await trashInto(app, bin)
    await ask.getByRole('button', { name: 'Replace' }).click()
    await expect(ask).toBeHidden()
    await expect(inUse(page)).toHaveText('Neon')
    expect(readFileSync(join(bin, 'style-old', 'style.md'), 'utf8')).toBe('My own rules')
  } finally {
    await app.close()
    cleanUp(root, dir, bin)
  }
})

test('a film without a Style picks one in the tab by keyboard; a style folder that is no Style stays', async () => {
  const [root, dir] = [twoTemplates(), film(false)]
  mkdirSync(join(dir, 'style'))
  writeFileSync(join(dir, 'style', 'mine.css'), 'mine')
  const { app, page } = await launch({ project: dir, env: { KAPECUT_TEMPLATES: root } })
  try {
    await open(page, 'Clip')
    await expect(item(page, 'Copy Restyle prompt')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await tab(page, 'Colour').focus()
    await page.keyboard.press('ArrowDown')
    await expect(tab(page, 'Templates')).toBeFocused()
    await expect(page.locator('#templates-now')).toHaveText('No look yet')
    await expect(inUse(page)).toHaveCount(0)
    await page.locator('#templates .tile[aria-selected="true"]').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('#templates-name')).toHaveText('Stand-in')
    await expect(page.locator('#frame-no')).toHaveText('F 0') // the arrow was the wall's, not the transport's
    await page.keyboard.press('Enter')
    await expect(page.locator('#templates-status')).toContainText('already has something called style')
    expect(readFileSync(join(dir, 'style', 'mine.css'), 'utf8')).toBe('mine')

    rmSync(join(dir, 'style'), { recursive: true })
    await page.getByRole('button', { name: 'Use this look' }).click()
    await expect(inUse(page)).toHaveText('Stand-in')
    await expect(page.getByRole('button', { name: 'Restyle prompt' })).toBeVisible()
    expect(existsSync(join(dir, 'style', 'style.md'))).toBe(true)
  } finally {
    await app.close()
    cleanUp(root, dir)
  }
})

test('sixty Templates in the tab: all reachable in the smallest window, nothing wider than the column', async () => {
  test.setTimeout(120_000)
  const [root, dir]: string[] = [manyTemplates(60), film(false)]
  const { app, page } = await launch({ project: dir, env: { KAPECUT_TEMPLATES: root } })
  try {
    await page.setViewportSize({ width: 1000, height: 600 })
    await tab(page, 'Templates').click()
    const options = page.locator('#templates').getByRole('option')
    await expect(options).toHaveCount(60)
    const column = await boxOf(page.locator('#templates'))
    const wide = await page.locator('#templates').evaluate((el) => [...el.querySelectorAll('*')].filter((c) => !c.closest('.now') && !c.closest('.kinds button') && /* its row scrolls */ c.getBoundingClientRect().right > el.getBoundingClientRect().right + 0.5).map((c) => c.className))
    expect(wide).toEqual([])
    const use = await boxOf(page.getByRole('button', { name: 'Use this look' }))
    expect(use.y + use.height).toBeLessThanOrEqual(column.y + column.height)
    const area = await boxOf(page.locator('#templates-scroll'))
    const first = await boxOf(options.first().locator('.pic'))
    expect(area.y + area.height - first.y).toBeGreaterThan(60) // more than half a tile shows before any scroll
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
    await page.mouse.wheel(0, 100_000)
    await expect(options.last()).toBeInViewport()
    await options.last().click()
    await expect(page.locator('#templates-name')).toHaveText('Test 60')
    await page.locator('#templates-search').fill('number 09')
    await expect(options).toHaveCount(1)
    await expect(page.locator('#templates-name')).toHaveText('Test 09')
    // What a file that comes in has to say is seen from here: the tab stays.
    await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog), join(process.cwd(), 'LICENSE'))
    await pick(page, 'File', 'Add files...')
    await expect(page.locator('#files-status')).toBeVisible()
    await expect(page.locator('#files-status')).toContainText('Added LICENSE')
    await expect(page.locator('#templates')).toBeVisible()
  } finally {
    await app.close()
    cleanUp(root, dir)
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
    await fromScratch(page)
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
    await expect(page.getByRole('button', { name: 'Use this look' })).toBeDisabled()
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
