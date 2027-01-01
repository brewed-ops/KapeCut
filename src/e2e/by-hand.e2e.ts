import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  make('-f', 'lavfi', '-i', 'color=red:s=800x450:d=1,drawbox=x=400:w=400:h=450:c=blue:t=fill', '-frames:v', '1', at('two.png'))
  make('-f', 'lavfi', '-i', 'sine=frequency=220:duration=12', at('song.wav'))
  // Its sound is in a form nothing here knows, as a phone newer than the video tools may write.
  const odd = readFileSync(at('red.mp4'))
  odd[odd.indexOf(0x40, odd.indexOf('esds', odd.indexOf('soun')) + 8)] = 0xfe // 0x40: AAC
  odd.write('zz4a', odd.indexOf('mp4a', odd.indexOf('soun')))
  writeFileSync(at('odd-sound.mp4'), odd)
  // Cut out of an hour of recording: a second of red, one of green, and its times go on from there.
  make('-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-f', 'lavfi', '-i', 'color=red:s=360x640:r=30:d=2,drawbox=c=lime:t=fill:enable=gte(t\\,1)', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-output_ts_offset', '3600', at('live.mp4'))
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
/** The colour of the picture on the Stage, at parts of its width and height; nothing while its page loads again. */
const colour = (page: Page, x = 0.5, y = 0.5) =>
  page.frameLocator('#stage iframe.current').locator('#c').evaluate((c: HTMLCanvasElement, [x, y]) => [...c.getContext('2d')!.getImageData(c.width * x, c.height * y, 1, 1).data.slice(0, 3)].map((n) => (n > 200 ? 'F' : n < 60 ? '0' : '-')).join(''), [x, y]).catch(() => '')

async function empty(page: Page) {
  await expect(page.locator('.set-up h2')).toHaveText('What film do you want to make?')
  await expect(page.locator('#new, #follow, #pick').filter({ visible: true })).toHaveCount(0)
  await expect(page.locator('#tl-waiting span')).toHaveText(['Words you put over the film', 'Clips and photos, one after another: drop them here', 'Music and sounds'])
  await expect(page.locator('.begin-card h3')).toHaveText(['Say it', 'Your own clips']) // both ways to begin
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
    await expect.poll(() => read(dir).audio).toEqual([{ file: 'footage/red.voice.flac', scene: 'red.html', part: 'clip', start: 0, volume: 1, soft: true }, { file: 'footage/song.wav', start: 0, volume: 1, down: 0.75 }])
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
    await tile.click({ modifiers: ['ControlOrMeta'] })
    await red.click({ modifiers: ['ControlOrMeta'] })
    await expect(page.locator('#file-list li[data-picked]')).toHaveCount(2)
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.value = '0'), el.dispatchEvent(new Event('input'))))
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

test('the first clip of a film comes in although its sound cannot be read, and it says so once the film is there', async () => {
  const dir = temp()
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await empty(page)
    await dropOn(page, '#timeline', ['odd-sound.mp4'])
    await film(page)
    await expect(page.locator('#files-status')).toHaveText('odd-sound.mp4 came in without sound, as KapeCut cannot read its sound')
    expect(strips(dir)).toEqual(['odd-sound'])
    expect(read(dir).audio ?? []).toEqual([])
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('a clip cut out of a long recording begins with its own first picture, and one with # and % in its name is shown', async () => {
  const dir = temp()
  const odd = 'take #3 50% \u00e9.mp4'
  copyFileSync(at('green.mp4'), join(dir, odd))
  const { app, page } = await launch({ project: dir, waitForExport: false })
  const seek = (t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await empty(page)
    await dropOn(page, '#timeline', ['live.mp4'])
    await film(page)
    expect(read(dir, '.kapecut/footage.json').clips[0].seconds).toBeCloseTo(2, 1)
    await seek(0.5)
    await expect.poll(() => colour(page)).toBe('F00')
    await seek(1.5)
    await expect.poll(() => colour(page)).toBe('0F0')

    await page.locator('#file-list li', { hasText: 'take #3' }).focus()
    await page.keyboard.press('Shift+Enter')
    await expect.poll(() => strips(dir)).toHaveLength(2)
    await seek(3)
    await expect.poll(() => colour(page)).toBe('0F0')
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('a clip is fitted, turned, mirrored, cropped and slowly moved with a press, each one step for Undo', async () => {
  const dir = temp()
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await empty(page)
    await dropOn(page, '#timeline', ['two.png'])
    await film(page)
    await page.locator('#part-stage').click()
    const row = (name: string) => page.locator('#part-controls').getByRole('group', { name, exact: true })
    const press = (group: string, name: string) => row(group).getByRole('button', { name, exact: true }).click()
    // Wide, red at its left and blue at its right, in a tall film.
    await expect(row('Fits').getByRole('button', { name: 'Fit, soft sides' })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => colour(page, 0.1)).toBe('F00')
    await press('Fits', 'Fit')
    await expect.poll(() => colour(page, 0.5, 0.05)).toBe('000')
    await press('Turned', 'Mirror')
    await expect.poll(() => colour(page, 0.1)).toBe('00F')
    await press('Turned', 'Right')
    await expect.poll(() => colour(page, 0.5, 0.1)).toBe('00F') // blue is on top now, and it is as tall as the film
    await press('Turned', 'Left')
    await press('Fits', 'Fill')
    await expect.poll(() => colour(page, 0.5, 0.05)).not.toBe('000')
    // The piece that shows, by key on its slider.
    const across = row('Crop').getByRole('slider', { name: 'Crop: Across' })
    await row('Crop').getByRole('slider', { name: 'Crop: Closer' }).fill('2')
    await across.fill('1')
    await expect.poll(() => read(dir, 'edits.json').scenes['two.html'].photo).toMatchObject({ zoom: 2, panx: 1, flip: 'x' })
    await press('Moves', 'Closer')
    await expect.poll(() => read(dir, 'edits.json').scenes['two.html'].photo.w).toMatchObject({ points: [[0, expect.any(Number)], [30, expect.any(Number)]] })
    await expect(row('Moves').getByRole('button', { name: 'Closer' })).toHaveAttribute('aria-pressed', 'true')
    await press('Moves', 'Still')
    await expect.poll(() => typeof read(dir, 'edits.json').scenes['two.html'].photo?.w).not.toBe('object')
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(row('Moves').getByRole('button', { name: 'Closer' })).toHaveAttribute('aria-pressed', 'true')
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'clip-controls.png') })
  } finally {
    await app.close()
    cleanUp(dir)
  }
})

test('a clip is swapped for another and keeps its place, length and look; its sound gets louder, goes along with its speed and comes off it', async () => {
  const dir = temp()
  const { app, page } = await launch({ project: dir, waitForExport: false })
  const command = (id: string) => app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows()[0].webContents.send('menu:run', id, undefined, true), id)
  const strip = (i: number) => page.locator('#strips > *').nth(i)
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await empty(page)
    await dropOn(page, '#timeline', ['blue.png', 'yellow.jpg'])
    await film(page)
    // The photo is filled, then a clip from the disk takes its place.
    await page.locator('#part-stage').click()
    const row = (name: string) => page.locator('#part-controls').getByRole('group', { name, exact: true })
    await row('Fits').getByRole('button', { name: 'Fit', exact: true }).click()
    await expect.poll(() => existsSync(join(dir, 'edits.json')) && read(dir, 'edits.json').scenes['blue.html']?.ground?.opacity).toBe(0)
    await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog), at('red.mp4'))
    await row('This photo').getByRole('button', { name: 'Swap for another' }).click()
    await expect.poll(() => strips(dir), { timeout: 30_000 }).toEqual(['red', 'yellow'])
    await expect.poll(() => colour(page)).toBe('F00')
    expect(await colour(page, 0.5, 0.05)).toBe('000') // fitted on a plain colour, as the photo was
    expect(read(dir).audio).toMatchObject([{ scene: 'red.html', part: 'clip', volume: 1 }])
    await expect(page.locator('#files-status')).toHaveText('Swapped. The new clip is shorter, so the film is shorter too')

    // Louder than it was recorded, by key; then at twice the speed, and off its clip.
    await page.locator('#lanes .lane').first().click()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Alt+ArrowUp')
    await expect.poll(() => read(dir).audio[0].volume).toBeGreaterThan(1)
    const loud = read(dir).audio[0].volume
    await strip(0).click()
    await page.keyboard.press('Shift+F')
    await page.locator('#speed-pop input').fill('2')
    await page.keyboard.press('Enter')
    await expect.poll(() => read(dir).scenes[0]).toMatchObject({ speed: 2 })
    await expect.poll(() => read(dir).audio[0]).toMatchObject({ paced: true, volume: loud })
    await expect.poll(() => existsSync(join(dir, '.kapecut/paced')), { timeout: 20_000 }).toBe(true)
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).scenes[0].speed).toBeUndefined()
    await strip(0).click()
    await command('free-sound')
    await expect.poll(() => read(dir).audio[0].scene).toBeUndefined()
    expect(read(dir).audio[0]).toMatchObject({ start: 0, volume: loud })

    // A clip laid over the film brings its sound, in one step.
    const tile = page.locator('#file-list li[data-file="footage/red.mp4"]')
    await tile.focus()
    await page.keyboard.press('Alt+Enter')
    await expect.poll(() => read(dir).over?.length).toBe(1)
    expect(read(dir).audio).toHaveLength(2)
    expect(read(dir).audio[1]).toMatchObject({ file: 'footage/red.voice.flac', start: read(dir).over[0].from, volume: 1 })
    await expect(page.locator('#files-status')).toHaveText(/^Its sound lies under it/)

    // Back to before the swap, in one step: the photo and what was changed of it.
    await page.locator('#stage-well').focus()
    for (let i = 0; i < 12 && strips(dir)[0] !== 'blue'; i++) (await page.keyboard.press('ControlOrMeta+z'), await page.waitForTimeout(250))
    expect(strips(dir)).toEqual(['blue', 'yellow'])
    expect(read(dir, 'edits.json').scenes).toMatchObject({ 'blue.html': { ground: { opacity: 0 } } })
    expect(read(dir, 'edits.json').scenes['red.html']).toBeUndefined()
  } finally {
    await app.close()
    cleanUp(dir)
  }
})
