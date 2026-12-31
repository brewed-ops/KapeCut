import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// A film made without an AI (ADR 0031).
const temp = () => mkdtempSync(join(tmpdir(), 'kapecut-hand-'))
const cleanUp = (dir: string) => {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  } catch {
    // left in the temp folder for the OS
  }
}
const read = (dir: string, file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))

// Test clips by ffmpeg, each of one colour, so a pixel says which one shows: a wide one with a tone, a tall one without a sound, two photos and a song.
let media = ''
const at = (name: string) => join(media, name)
test.beforeAll(() => {
  media = mkdtempSync(join(tmpdir(), 'kapecut-hand-media-'))
  const make = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args])
  const clip = (name: string, color: string, size: string, seconds: number, rate = 30) => ['-f', 'lavfi', '-i', `color=${color}:s=${size}:r=${rate}:d=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', at(name)]
  make('-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', ...clip('red.mp4', 'red', '640x360', 3))
  make(...clip('green.mp4', 'lime', '360x640', 2, 60))
  make('-f', 'lavfi', '-i', 'color=blue:s=300x400:d=1', '-frames:v', '1', at('blue.png'))
  make('-f', 'lavfi', '-i', 'color=yellow:s=400x300:d=1', '-frames:v', '1', at('yellow.jpg'))
  make('-f', 'lavfi', '-i', 'sine=frequency=220:duration=12', at('song.wav'))
})
test.afterAll(() => cleanUp(media))

/** Files from a folder let go over a place of the window. */
async function dropOn(page: Page, target: string, names: string[], x = 0) {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
  await page.locator('#e2e-files').setInputFiles(names.map(at))
  await page.evaluate(([target, x]) => {
    const input = document.querySelector<HTMLInputElement>('#e2e-files')!
    const dataTransfer = new DataTransfer()
    for (const f of input.files!) dataTransfer.items.add(f)
    input.remove()
    const el = document.querySelector(target as string)!
    for (const type of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: x as number, bubbles: true, cancelable: true }))
  }, [target, x] as const)
}
const strips = (dir: string) => read(dir).scenes.map((s: string | { file: string }) => (typeof s === 'string' ? s : s.file).replace('.html', ''))
const film = (page: Page) => expect(page.locator('#export')).toBeEnabled({ timeout: 30_000 })
/** The colour of the picture on the Stage, at parts of its width and height. */
const colour = (page: Page, x = 0.5, y = 0.5) =>
  page.frameLocator('#stage iframe.current').locator('#c').evaluate((c: HTMLCanvasElement, [x, y]) => [...c.getContext('2d')!.getImageData(c.width * x, c.height * y, 1, 1).data.slice(0, 3)].map((n) => (n > 200 ? 'F' : n < 60 ? '0' : '-')).join(''), [x, y])

async function empty(page: Page) {
  await expect(page.locator('.set-up h2')).toHaveText('Put your clips and photos in.')
  await expect(page.locator('#new, #follow, #pick').filter({ visible: true })).toHaveCount(0)
  await expect(page.locator('#tl-waiting')).toHaveText('Your film is empty. Drop clips, photos and music here.')
  await expect(page.locator('#scenes-waiting')).toHaveText('Each clip and photo you put in shows here.')
  await expect(page.locator('#connect-bar')).toBeHidden()
  await expect(page.locator('#view')).not.toContainText('Connect my AI', { useInnerText: true })
}

test('Edit it myself asks for no account and no words, and opens an empty Timeline that says what to do, also the next time', async () => {
  const dir = temp()
  let { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await empty(page)
    expect(read(dir)).toMatchObject({ size: { w: 1080, h: 1920 }, scenes: [] })
    await expect.poll(() => existsSync(join(dir, '.kapecut/brief.json')) && read(dir, '.kapecut/brief.json').way).toBe('hand')
    await expect(page.locator('.set-up button', { hasText: 'Add files' })).toBeFocused()
    await app.close()
    ;({ app, page } = await launch({ project: dir, waitForExport: false }))
    await expect(page.locator('.set-up')).toBeVisible({ timeout: 15_000 })
    await empty(page)
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('clips, photos and music go in from a folder and from the Library, by mouse and by key, in order and between others', async () => {
  const dir = temp()
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await empty(page)
    // Music alone makes no film.
    await dropOn(page, '#timeline', ['song.wav'])
    await expect(page.locator('#files-status')).toHaveText('Put a clip or a photo in first. Then add the music under it', { timeout: 30_000 })
    await dropOn(page, '#timeline', ['red.mp4', 'blue.png', 'song.wav'])
    await film(page)
    await expect(page.locator('#ask-text')).toBeVisible() // there for who wants it, and nothing pushes
    await expect(page.locator('#connect-bar')).toBeHidden()
    expect(strips(dir)).toEqual(['red', 'blue'])
    expect(read(dir).audio).toEqual([{ file: 'footage/red.voice.flac', scene: 'red.html', part: 'clip', start: 0, volume: 1 }, { file: 'footage/song.wav', start: 0, volume: 1 }])
    // Wide in a tall film: whole, on a soft copy of itself.
    await expect.poll(() => colour(page)).toBe('F00')
    expect(await colour(page, 0.5, 0.05)).not.toBe('000')
    await expect(page.locator('#strips > *')).toHaveCount(2)

    // Between the two, from a folder.
    const second = (await page.locator('#strips > *').nth(1).boundingBox())!
    await dropOn(page, '#timeline', ['green.mp4'], second.x + 4)
    await expect.poll(() => strips(dir), { timeout: 30_000 }).toEqual(['red', 'green', 'blue'])
    await expect.poll(() => colour(page)).toBe('0F0') // it is shown

    // A file dropped on the Library is only added there; by key it goes to the end, by its button to the playhead.
    await dropOn(page, '#files', ['yellow.jpg'])
    const tile = page.locator('#file-list li[data-file="footage/yellow.jpg"]')
    await expect(tile).toBeVisible({ timeout: 30_000 })
    expect(strips(dir)).toHaveLength(3)
    await tile.focus()
    await page.keyboard.press('Shift+Enter')
    await expect.poll(() => strips(dir)).toEqual(['red', 'green', 'blue', 'yellow'])
    // Two picked go in together, in the order they were picked.
    const red = page.locator('#file-list li[data-file="footage/red.mp4"]')
    await tile.click()
    await red.click({ modifiers: ['ControlOrMeta'] })
    await expect(page.locator('#file-list li[data-picked]')).toHaveCount(2)
    await page.keyboard.press('Home')
    await red.focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => strips(dir)).toHaveLength(6)
    const now = strips(dir)
    expect(now.indexOf('red-2') - now.indexOf('yellow-2')).toBe(1)

    // One step back for the two of them, and the pages stay in the folder.
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => strips(dir)).toEqual(['red', 'green', 'blue', 'yellow'])
    expect(existsSync(join(dir, 'red-2.html'))).toBe(true)
  } finally {
    await app.close()
    cleanUp(dir)
  }
})
