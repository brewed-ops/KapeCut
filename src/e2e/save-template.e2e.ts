import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { fromScratch, item, open, pick, toEditor } from './menu'

// Save as Template (#85, ADR 0011): a film's look as the user's own Template, in app data, on the wall and in the tab.
const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const cleanUp = (...dirs: string[]) => {
  for (const dir of dirs)
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    } catch {
      // Electron's helper processes can hold a folder a moment past close on Windows: left for the OS
    }
}
/** The collection on the wall, in place of the shipped one, and its names. */
const KAPECUT_TEMPLATES = 'src/e2e/fixtures/templates'
const NAMES: string[] = readdirSync(KAPECUT_TEMPLATES).map((d) => JSON.parse(readFileSync(`${KAPECUT_TEMPLATES}/${d}/template.json`, 'utf8')).name)
const SHIPPED = NAMES.length
const STAND_IN = `${KAPECUT_TEMPLATES}/stand-in`
const inStyle = (n: number) => readFileSync(`${STAND_IN}/examples/scene-${n}.html`, 'utf8').replaceAll('src="../', 'src="style/')
/** A Scene that cannot draw without its picture. */
const PHOTO = `<canvas id="c" width="1080" height="1920"></canvas><script src="style/motion.js"></script><script>
  const { g, W, H } = motion.page()
  const photo = new Image()
  photo.src = 'photo.jpg'
  window.TOTAL = 1
  window.ready = photo.decode()
  window.renderAt = () => g.drawImage(photo, 0, 0, W, H)
</script>`
/** One that draws footage through KapeCut's own helper. */
const TALK = `<canvas id="c" width="1080" height="1920"></canvas><script src="/kc-video.js"></script><script>
  const g = document.getElementById('c').getContext('2d')
  const talk = kcVideo('talk.mp4')
  window.TOTAL = 0.5
  window.ready = talk.ready
  window.renderAt = async (t) => g.drawImage(await talk.frameAt(t), 0, 0, 1080, 1920)
</script>`
/** A film in the stand-in's Style: two of its Scenes, one with a photo and one with footage, and a sound and a Note. */
function film(style = true) {
  const dir = temp('film')
  if (style) cpSync(STAND_IN, join(dir, 'style'), { recursive: true })
  if (style) for (const n of [1, 2]) writeFileSync(join(dir, `scene-${n}.html`), inStyle(n))
  else for (const n of [1, 2]) writeFileSync(join(dir, `scene-${n}.html`), '<canvas id="c" width="1080" height="1920"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>')
  if (style) writeFileSync(join(dir, 'photo.html'), PHOTO)
  if (style) writeFileSync(join(dir, 'talk.html'), TALK)
  if (style) execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=lime:s=180x320:r=30:d=0.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'talk.mp4')], { timeout: 30_000 })
  writeFileSync(join(dir, 'notes.json'), '{ "version": 1, "notes": [] }')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=200x300', '-frames:v', '1', join(dir, 'photo.jpg')], { timeout: 30_000 })
  cpSync('examples/three-scenes/click.wav', join(dir, 'click.wav'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Bakery', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['scene-1.html', 'scene-2.html', ...(style ? ['photo.html', 'talk.html'] : [])], audio: [{ file: 'click.wav', start: 0 }] }))
  return dir
}
const tree = (dir: string) =>
  Object.fromEntries(readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort().filter((f) => statSync(join(dir, f)).isFile()).map((f) => [f.replaceAll('\\', '/'), readFileSync(join(dir, f)).toString('base64')]))
const dialog = (page: Page) => page.locator('#save-template')
const status = (page: Page) => page.locator('#save-template-status')
const saveButton = (page: Page) => dialog(page).getByRole('button', { name: 'Save', exact: true })
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const trashInto = (app: ElectronApplication, bin: string) =>
  app.evaluate(({ shell }, bin) => {
    const { renameSync } = process.getBuiltinModule('node:fs')
    const { basename, join } = process.getBuiltinModule('node:path')
    shell.trashItem = async (path) => renameSync(path, join(bin, basename(path)))
  }, bin)
const probe = (file: string) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'csv=p=0', file], { encoding: 'utf8', timeout: 30_000 }).trim()
/** The Stage's picture of a Scene, as one colour somewhere in its middle. */
const drawn = (page: Page, scene: string) =>
  page.locator(`iframe[data-scene="${scene}"]`).evaluate((f: HTMLIFrameElement) => [...(f.contentDocument!.getElementById('c') as HTMLCanvasElement).getContext('2d')!.getImageData(540, 300, 1, 1).data])

test('a film\'s look is saved, stands on the wall, and its examples draw in another Project; the film is not touched', async () => {
  test.setTimeout(180_000)
  const [dir, second, copied, user, bin] = [film(), temp('second'), temp('copied'), temp('user'), temp('bin')]
  const own = join(user, 'templates')
  const before = tree(dir)
  const first = await launch({ project: dir, userData: user, env: { KAPECUT_TEMPLATES }, onLaunch: (app) => trashInto(app, bin) })
  try {
    const { page } = first
    await tab(page, 'Templates').click()
    await expect(page.locator('#templates').getByRole('option')).toHaveCount(SHIPPED)
    await expect(page.locator('#templates .tpl-own')).toBeHidden() // a shipped one has no Rename or Delete
    await pick(page, 'File', 'Save as Template...')
    await expect(dialog(page)).toBeVisible()
    await expect(page.locator('#save-template-name')).toBeFocused()
    await expect(dialog(page)).toContainText('The words in these Scenes go with them')
    const photo = dialog(page).getByRole('checkbox', { name: /photo\.jpg/ })
    await expect(photo).not.toBeChecked() // only after the user says so
    await expect(dialog(page)).not.toContainText('click.wav')

    // A name in use is refused: the tab knows a Style by its name.
    await page.locator('#save-template-name').fill('stand-in')
    await saveButton(page).click()
    await expect(status(page)).toContainText('There is a Template called Stand-in already')

    // Without its photo the Scene is broken, and that is said, not saved.
    await page.locator('#save-template-name').fill('Bakery look')
    await page.keyboard.press('Enter')
    await expect(status(page)).toContainText('photo.html does not draw without photo.jpg', { timeout: 60_000 })
    expect(readdirSync(own)).toEqual([])
    await photo.check()
    await dialog(page).getByRole('checkbox', { name: /talk\.mp4/ }).check()
    await saveButton(page).click()
    await expect(dialog(page)).toBeHidden({ timeout: 60_000 })
    await expect(page.locator('iframe.export')).toHaveCount(0)
    await expect(page.locator('#export')).toBeEnabled()

    const files = tree(join(own, 'bakery-look'))
    expect(Object.keys(files).filter((f) => /note|wav/.test(f))).toEqual([])
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['clip.mp4', 'still.jpg', 'style.md', 'motion.js', 'template.json', 'examples/photo.jpg', 'examples/photo.html', 'examples/talk.mp4']))
    expect(probe(join(own, 'bakery-look', 'clip.mp4'))).toBe('video,540,960') // small, and no sound
    expect(probe(join(own, 'bakery-look', 'still.jpg'))).toBe('video,540,960')
    expect(tree(dir)).toEqual(before)

    // In the tab at once, told apart by a word.
    const tile = page.locator('#templates').getByRole('option', { name: 'Bakery look' })
    await expect(tile.locator('.tag')).toHaveText('Yours')
    await tile.click()
    await expect(page.locator('#templates .tpl-own')).toBeVisible()
    await expect.poll(() => page.locator('#templates video.on').count()).toBe(1) // its clip plays
  } finally {
    await first.app.close()
  }

  // The next Project: the wall has it first, and the film it makes keeps working when it is renamed or gone.
  const next = await launch({ project: second, userData: user, env: { KAPECUT_TEMPLATES }, waitForExport: false, onLaunch: (app) => trashInto(app, bin) })
  try {
    const { page } = next
    await fromScratch(page)
    const mine = page.locator('#pick').getByRole('option', { name: 'Bakery look' })
    await expect(mine).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('#pick [role="option"] .name')).toHaveText(['Bakery look', ...NAMES].sort((a, b) => a.localeCompare(b)))
    await mine.click()
    await page.getByRole('button', { name: 'Use this look' }).click()
    await expect(page.locator('#pick')).toBeHidden()
    await toEditor(page)
    await expect(page.locator('.set-up')).toContainText('Look: Bakery look')
    // As SKILL.md has an Agent start: an example, its shared file now under style/, its picture beside it.
    writeFileSync(join(second, 'one.html'), readFileSync(join(second, 'style/examples/scene-1.html'), 'utf8').replaceAll('src="../', 'src="style/'))
    writeFileSync(join(second, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['one.html'] }))
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('.error')).toHaveCount(0)
    expect(await drawn(page, 'one.html')).toEqual([233, 230, 223, 255]) // the stand-in's paper

    await tab(page, 'Templates').click()
    await expect(page.locator('#templates .tile:has(.now) .name')).toHaveText('Bakery look')
    await page.locator('#templates').getByRole('button', { name: 'Rename' }).click()
    await page.locator('#rename-template-name').fill('Stand-in')
    await page.keyboard.press('Enter')
    await expect(page.locator('#rename-template-status')).toContainText('already')
    await page.locator('#rename-template-name').fill('Slow bread')
    await page.keyboard.press('Enter')
    await expect(page.locator('#rename-template')).toBeHidden()
    await expect(page.locator('#templates .tile[aria-selected="true"] .name')).toHaveText('Slow bread') // still the picked one
    await expect(page.locator('#templates-now')).toHaveText('Look: Bakery look') // the film keeps its own copy
    expect(existsSync(join(second, 'style', 'style.md'))).toBe(true)

    await page.locator('#templates').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator('#delete-template')).toContainText('Delete Slow bread?')
    await expect(page.locator('#delete-template-cancel')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('#templates').getByRole('option')).toHaveCount(SHIPPED + 1)
    await page.locator('#templates').getByRole('button', { name: 'Delete' }).click()
    await page.locator('#delete-template-ok').click()
    await expect(page.locator('#templates').getByRole('option')).toHaveCount(SHIPPED)
    expect(readdirSync(own)).toEqual([])
    expect(readdirSync(bin)).toEqual(['bakery-look'])
    await expect(page.locator('#templates-now')).toHaveText('Look: Bakery look')
    await expect(page.locator('.error')).toHaveCount(0)
  } finally {
    await next.app.close()
  }

  // The examples themselves, all of them, opened from the second Project's Style with the first film gone.
  rmSync(dir, { recursive: true, force: true })
  cpSync(join(second, 'style'), copied, { recursive: true })
  const examples = await launch({ project: copied })
  try {
    const { page } = examples
    await expect(page.locator('#scene-list > li')).toHaveCount(4)
    await expect(page.locator('#scene-list .badge:visible')).toHaveCount(0)
    await expect(page.locator('.error')).toHaveCount(0)
    const [r, g, b] = await drawn(page, 'examples/photo.html')
    expect(r).toBeGreaterThan(200)
    expect(g + b).toBeLessThan(60) // its red photo
    expect((await drawn(page, 'examples/talk.html'))[1]).toBeGreaterThan(200) // its green footage
  } finally {
    await examples.app.close()
    cleanUp(dir, second, copied, user, bin)
  }
})

test('a film without a Style says what is missing and gives the Agent a prompt; the window goes on once the files are there', async () => {
  const [dir, user] = [film(false), temp('user')]
  const { app, page } = await launch({ project: dir, userData: user })
  try {
    await pick(page, 'File', 'Save as Template...')
    await expect(dialog(page)).toContainText('is not written down yet')
    await expect(saveButton(page)).toBeHidden()
    await dialog(page).getByRole('button', { name: 'Copy prompt' }).click()
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Write `style/style.md` and `style/motion.js` from the Scenes as they are: scene-1.html, scene-2.html.')
    mkdirSync(join(dir, 'style'))
    writeFileSync(join(dir, 'style', 'motion.js'), 'const motion = {}')
    await expect(dialog(page)).toContainText('how it looks (style/style.md)')
    writeFileSync(join(dir, 'style', 'style.md'), '# Quiet\n\nGround `#101010`.')
    await expect(page.locator('#save-template-name')).toBeVisible()
    await page.locator('#save-template-name').fill('Quiet')
    await dialog(page).getByRole('checkbox', { name: 'scene-1.html' }).uncheck()
    await saveButton(page).click()
    await expect(dialog(page)).toBeHidden({ timeout: 60_000 })
    const made = join(user, 'templates', 'quiet')
    expect(JSON.parse(readFileSync(join(made, 'project.json'), 'utf8')).scenes).toEqual(['examples/scene-2.html'])
    expect(JSON.parse(readFileSync(join(made, 'template.json'), 'utf8'))).toMatchObject({ name: 'Quiet', colors: ['#101010'], formats: ['9:16'] })
  } finally {
    await app.close()
    cleanUp(dir, user)
  }
})

test('a film of Strips saves its whole Scenes, each once', async () => {
  const [dir, user] = [film(), temp('user')]
  const json = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...json, scenes: [{ file: 'photo.html', to: 0.2 }, { file: 'talk.html', speed: 2 }, { file: 'photo.html', from: 0.5, off: true }] }))
  const { app, page } = await launch({ project: dir, userData: user })
  try {
    await pick(page, 'File', 'Save as Template...')
    await page.locator('#save-template-name').fill('Cut')
    await expect(dialog(page).getByRole('checkbox', { name: 'photo.html', exact: true })).toHaveCount(1)
    for (const file of [/photo\.jpg/, /talk\.mp4/]) await dialog(page).getByRole('checkbox', { name: file }).check()
    await saveButton(page).click()
    await expect(dialog(page)).toBeHidden({ timeout: 60_000 })
    const made = join(user, 'templates', 'cut')
    expect(JSON.parse(readFileSync(join(made, 'project.json'), 'utf8')).scenes).toEqual(['examples/photo.html', 'examples/talk.html'])
    const length = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(made, 'clip.mp4')], { encoding: 'utf8', timeout: 30_000 })
    expect(Number(length)).toBeCloseTo(1.5, 1) // 1 s of the photo and 0.5 s of the footage, whatever the film plays of them
  } finally {
    await app.close()
    cleanUp(dir, user)
  }
})

test('Stop leaves nothing and the window as it was; no other Project opens meanwhile', async () => {
  const [dir, user] = [film(), temp('user')]
  const own = join(user, 'templates')
  // Every Frame of the Template's own page waits for the test.
  writeFileSync(join(dir, 'scene-2.html'), inStyle(2).replace('window.ready = motion.ready', "const draw = window.renderAt; if (location.pathname.startsWith('/saving/')) window.renderAt = async (t) => { if (t > 0.2) await new Promise((r) => (top.goOn = r)); draw(t) }; window.ready = motion.ready"))
  const { app, page } = await launch({ project: dir, userData: user })
  try {
    await pick(page, 'File', 'Save as Template...')
    await page.locator('#save-template-name').fill('Half')
    await dialog(page).getByRole('checkbox', { name: 'scene-1.html' }).uncheck()
    for (const other of ['photo.html', 'talk.html']) await dialog(page).getByRole('checkbox', { name: other, exact: true }).uncheck()
    await saveButton(page).click()
    await expect.poll(() => page.evaluate(() => typeof (window as unknown as { goOn?: unknown }).goOn), { timeout: 30_000 }).toBe('function')
    await expect(status(page)).toContainText('Making the clip')
    expect(readdirSync(own)).toHaveLength(1) // hidden, on no list
    await expect(page.locator('#export')).toBeDisabled()
    await page.keyboard.press('Escape')
    await page.evaluate(() => (window as unknown as { goOn(): void }).goOn())
    await expect(status(page)).toHaveText('Stopped. Nothing was saved.')
    await expect(dialog(page)).toBeVisible()
    await expect(page.locator('#save-template-name')).toHaveValue('Half')
    await expect.poll(() => readdirSync(own)).toEqual([])
    await dialog(page).getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog(page)).toBeHidden()
    await expect(page.locator('#export')).toBeEnabled()
    await open(page, 'File')
    await expect(item(page, 'Save as Template...')).toHaveAttribute('aria-disabled', 'false')
  } finally {
    await app.close()
    cleanUp(dir, user)
  }
})
