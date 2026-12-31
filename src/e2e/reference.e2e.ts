import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { pick, startWithoutStyle } from './menu'
import { launch } from './launch'

// The user's own video or picture as the look of the film (#84, ADR 0011): stills, the prompt, the Agent's sample, the yes.
const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const cleanUp = (...dirs: string[]) => {
  for (const dir of dirs)
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    } catch {
      // Electron's helpers can hold a folder a moment past close on Windows: left for the OS
    }
}
const src = temp('ref')
const video = join(src, 'nice film.mp4')
const long = join(src, 'long.mp4')
const photo = join(src, 'photo.png')
const text = join(src, 'fake.mp4')
test.beforeAll(() => {
  const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
  ff('-f', 'lavfi', '-i', 'color=red:s=180x320:r=30:d=1.5', '-f', 'lavfi', '-i', 'color=blue:s=180x320:r=30:d=1.5', '-filter_complex', '[0][1]concat=n=2:v=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video)
  ff('-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=60:d=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(src, 'part.mp4'))
  ff('-stream_loop', '200', '-i', join(src, 'part.mp4'), '-c', 'copy', long)
  ff('-f', 'lavfi', '-i', 'color=green:s=300x200', '-frames:v', '1', photo)
  writeFileSync(text, 'no video at all')
})
test.afterAll(() => cleanUp(src))

/** A drop of files from disk on the middle of `on`, as the OS does it: the point counts, as an overlay may lie over it. */
async function drop(page: Page, on: Locator, files: string[]) {
  const box = await boxOf(on)
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
  await page.locator('#e2e-files').setInputFiles(files)
  await page.evaluate(([x, y]) => {
    const input = document.querySelector<HTMLInputElement>('#e2e-files')
    if (!input?.files) throw new Error('#e2e-files missing from the page')
    const data = new DataTransfer()
    for (const f of input.files) data.items.add(f)
    input.remove()
    const el = document.elementFromPoint(x, y) ?? document.body
    for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true, clientX: x, clientY: y }))
  }, [box.x + box.width / 2, box.y + box.height / 2] as const)
}
const clip = (app: ElectronApplication) => app.evaluate(({ clipboard }) => clipboard.readText())
const own = (page: Page) => page.locator('#own')
const trashInto = (app: ElectronApplication, bin: string) =>
  app.evaluate(({ shell }, bin) => {
    const { renameSync } = process.getBuiltinModule('node:fs')
    const { basename, join } = process.getBuiltinModule('node:path')
    shell.trashItem = async (path) => renameSync(path, join(bin, basename(path)))
  }, bin)
/** What an Agent writes: a whole Style named Mine beside the stills, but for what only KapeCut makes. */
function writeDraft(project: string) {
  const to = join(project, '.kapecut', 'reference', 'style')
  cpSync('src/e2e/fixtures/templates/stand-in', to, { recursive: true })
  for (const f of ['clip.mp4', 'still.jpg']) rmSync(join(to, f))
  const card = JSON.parse(readFileSync(join(to, 'template.json'), 'utf8'))
  writeFileSync(join(to, 'template.json'), JSON.stringify({ ...card, name: 'Mine', standIn: undefined }))
}

test('on the style screen: a dropped video becomes stills, the prompt, a sample that plays, and after the yes the Style', async () => {
  const [dir, bin] = [temp('own'), temp('bin')]
  const { app, page } = await launch({ project: dir, waitForExport: false, onLaunch: (app) => trashInto(app, bin) })
  try {
    await startWithoutStyle(page) // "Use my own AI program": only there a look of one's own is a prompt to copy (#122)
    await pick(page, 'File', 'New from template...')
    const entry = page.locator('#pick .own-entry:not(.pack-entry):visible')
    await expect(entry).toBeVisible({ timeout: 15_000 })
    await drop(page, entry, [video])
    await expect(own(page).locator('#own-title')).toContainText('ready for your AI', { timeout: 15_000 })
    const stills = readdirSync(join(dir, '.kapecut', 'reference')).filter((f) => f.endsWith('.jpg'))
    await expect(own(page).locator('figure')).toHaveCount(stills.length)
    await expect(own(page).locator('figcaption').first()).toHaveText('0.0 s')
    await expect.poll(() => own(page).locator('img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(180)
    // Not copied in as an ordinary file as well, and no overlay left that says so.
    expect(readdirSync(dir).sort()).toEqual(['.kapecut', 'project.json']) // project.json: the first screen's choice (#113)
    await expect(page.locator('#drop-overlay')).toBeHidden()
    await expect(page.locator('#file-list > li')).toHaveCount(0)

    await own(page).getByRole('button', { name: 'Copy the prompt' }).click()
    await expect.poll(() => clip(app)).toContain('follow "Style from a reference"')
    expect(await clip(app)).toContain('I like how a video looks and moves')
    expect(await clip(app)).not.toContain('nice film')
    await own(page).getByRole('button', { name: 'Close' }).click()

    // The Agent writes; the sample shows by itself and is no Scene of the film.
    writeDraft(dir)
    await expect(entry).toContainText('See the sample')
    await entry.click()
    const frame = own(page).locator('#own-sample iframe')
    await expect(frame).toBeVisible()
    const picture = () => frame.evaluate((f: HTMLIFrameElement) => (f.contentDocument?.getElementById('c') as unknown as HTMLCanvasElement | null)?.toDataURL() ?? '')
    // In the smallest window its buttons are still in reach without a scroll.
    await page.setViewportSize({ width: 1000, height: 600 })
    await expect.poll(async () => (await boxOf(own(page))).height).toBeLessThan(552)
    await expect(own(page).getByRole('button', { name: 'Use this look' })).toBeInViewport({ ratio: 1 })
    const first = await picture()
    await expect.poll(async () => (await picture()) !== first).toBe(true) // it plays
    await expect(page.locator('#scene-list > li')).toHaveCount(0)
    await expect(page.locator('#crew-list > li')).toHaveCount(0)
    expect(existsSync(join(dir, 'style'))).toBe(false) // nothing before the yes

    await own(page).getByRole('button', { name: 'Use this look' }).click()
    await expect(own(page).locator('#own-title')).toHaveText('This is the look now.')
    await own(page).getByRole('button', { name: 'Done' }).click()
    await expect(page.locator('#pick')).toBeHidden()
    await expect(page.locator('.set-up')).toContainText('Look: Mine')
    expect(existsSync(join(dir, '.kapecut', 'reference', 'style'))).toBe(false)
    await expect(page.locator('#file-list > li')).toHaveCount(1) // the Style, one item
  } finally {
    await app.close()
    cleanUp(dir, bin)
  }
})

test('in the Templates tab of a film with a Style: a wrong file says so, the old Style stays until the yes and is asked about', async () => {
  const [dir, bin] = [temp('film'), temp('bin')]
  cpSync('src/e2e/fixtures/templates/stand-in', join(dir, 'style'), { recursive: true })
  writeFileSync(join(dir, 'style', 'style.md'), 'My own rules')
  writeFileSync(join(dir, 'a.html'), readFileSync('src/e2e/fixtures/templates/stand-in/examples/scene-1.html', 'utf8').replace('../motion.js', 'style/motion.js'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html'] }))
  const { app, page } = await launch({ project: dir, onLaunch: (app) => trashInto(app, bin) })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('tab', { name: 'Templates' }).click()
    const tab = page.locator('#templates')
    await drop(page, tab, [text])
    await expect(own(page).locator('#own-status')).toContainText('fake.mp4 is not a video or picture KapeCut can read')
    await expect(own(page).getByRole('button', { name: 'Choose a file' })).toBeVisible()
    await drop(page, own(page), [video, photo])
    await expect(own(page).locator('#own-status')).toContainText('Drop one video or picture')
    await drop(page, page.locator('#stage'), [photo]) // with the dialog open, all of the window is the place
    await expect(own(page).locator('#own-title')).toHaveText('The picture is ready for your AI.', { timeout: 15_000 })
    await expect(own(page).locator('#own-detail')).toContainText('your AI chooses the motion')
    expect(readdirSync(dir).sort()).toEqual(['.kapecut', 'a.html', 'project.json', 'style'])
    await own(page).getByRole('button', { name: 'Copy the prompt' }).click()
    await expect.poll(() => clip(app)).toContain('This Project already has a Style in `style/`')

    writeDraft(dir)
    await expect(own(page).locator('#own-title')).toHaveText("Your AI's sample.")
    expect(readFileSync(join(dir, 'style', 'style.md'), 'utf8')).toBe('My own rules')
    await own(page).getByRole('button', { name: 'Use this look' }).click()
    const ask = page.locator('#replace-style')
    await expect(ask).toContainText("Replace the look of your film with Mine?")
    await ask.getByRole('button', { name: 'Cancel' }).click()
    expect(readFileSync(join(dir, 'style', 'style.md'), 'utf8')).toBe('My own rules') // unchanged
    await own(page).getByRole('button', { name: 'Use this look' }).click()
    await ask.getByRole('button', { name: 'Replace' }).click()
    await expect(own(page).locator('#own-title')).toHaveText('This is the look now.')
    expect(readFileSync(join(bin, 'style-old', 'style.md'), 'utf8')).toBe('My own rules')
    await own(page).getByRole('button', { name: 'Done' }).click()
    await expect(page.locator('#templates-now')).toHaveText('Look: Mine')
    await expect(page.locator('#scene-list > li')).toHaveCount(1)

    // The stills stay until they are removed.
    await tab.locator('.own-entry:not(.pack-entry)').click()
    await own(page).getByRole('button', { name: 'Remove the stills' }).click()
    await expect(own(page).locator('#own-title')).toHaveText('Use a look you like.')
    expect(existsSync(join(dir, '.kapecut', 'reference'))).toBe(false)
    expect(existsSync(join(dir, 'style', 'style.md'))).toBe(true)
  } finally {
    await app.close()
    cleanUp(dir, bin)
  }
})

test('picked from the dialog, a long video can be cancelled and leaves nothing; an unfinished Style cannot be used', async () => {
  const [dir, bin] = [temp('own'), temp('bin')]
  const answer = (app: ElectronApplication, file: string) =>
    app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog), file)
  const { app, page } = await launch({ project: dir, waitForExport: false, onLaunch: (app) => trashInto(app, bin) })
  try {
    await answer(app, long)
    await startWithoutStyle(page) // "Use my own AI program": only there a look of one's own is a prompt to copy (#122)
    await pick(page, 'File', 'New from template...')
    await page.locator('#pick .own-entry:not(.pack-entry):visible').click({ timeout: 15_000 })
    await own(page).getByRole('button', { name: 'Choose a file' }).click()
    await expect.poll(() => page.locator('#own-progress').evaluate((p: HTMLProgressElement) => p.value)).toBeGreaterThan(0)
    await own(page).getByRole('button', { name: 'Cancel' }).click()
    await expect(own(page).locator('#own-title')).toHaveText('Use a look you like.')
    await expect(own(page).locator('#own-status')).toBeHidden()
    expect(readdirSync(dir).sort()).toEqual(['.kapecut', 'project.json']) // only the first screen's choice (#113)
    expect(readdirSync(join(dir, '.kapecut'))).toEqual(['brief.json'])

    await answer(app, photo)
    await own(page).getByRole('button', { name: 'Choose a file' }).click()
    await expect(own(page).locator('#own-title')).toHaveText('The picture is ready for your AI.', { timeout: 15_000 })
    writeDraft(dir)
    rmSync(join(dir, '.kapecut', 'reference', 'style', 'style.md'))
    await expect(own(page).locator('#own-status')).toContainText('Not whole yet: style.md is missing')
    await expect(own(page).getByRole('button', { name: 'Use this look' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(own(page)).toBeHidden()
    await expect(page.locator('#pick')).toBeVisible() // Escape was the dialog's
  } finally {
    await app.close()
    cleanUp(dir, bin)
  }
})
