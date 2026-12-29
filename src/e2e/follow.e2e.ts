import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { pick } from './menu'

// The second screen of a new Project (#115): the video to follow, the user's own footage, the notes for the AI.
const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const cleanUp = (...dirs: string[]) => {
  for (const dir of dirs)
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    } catch {
      // left in the temp folder for the OS
    }
}
const src = temp('follow-src')
const at = (f: string) => join(src, f)
test.beforeAll(() => {
  const make = (name: string, colour: string, seconds: number) =>
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${colour}:s=90x160:r=30:d=${seconds}`, '-f', 'lavfi', '-i', `sine=d=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', at(name)], { timeout: 60_000 })
  make('nice.mp4', 'red', 4)
  make('talk.mp4', 'blue', 2)
  make('shop.mp4', 'lime', 3)
  writeFileSync(at('prices.pdf'), '%PDF-1.4')
})
test.afterAll(() => cleanUp(src))

const box = (page: Page, name: 'Video to follow' | 'Your footage') => page.getByRole('group', { name, exact: true })
const follow = (page: Page) => box(page, 'Video to follow')
const footage = (page: Page) => box(page, 'Your footage')
const study = (page: Page) => page.getByRole('button', { name: 'Study the video' })
const brief = (dir: string) => JSON.parse(readFileSync(join(dir, '.kapecut', 'brief.json'), 'utf8'))
const clips = (dir: string): string[] => (existsSync(join(dir, '.kapecut', 'footage.json')) ? JSON.parse(readFileSync(join(dir, '.kapecut', 'footage.json'), 'utf8')).clips.map((c: { name: string }) => c.name) : [])
/** The colour in the middle of a box's picture. */
const colour = (page: Page, id: string) =>
  page.locator(`[data-box="${id}"] .pic canvas`).evaluate((c: HTMLCanvasElement) => ['red', 'lime', 'blue'][[...c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data].slice(0, 3).reduce((top, v, i, all) => (v > all[top] ? i : top), 0)])

/** Files from disk, as the OS hands them over: dropped on the middle of a place, or pasted. */
async function hand(page: Page, how: 'drop' | 'paste', files: string[], x = 0, y = 0) {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
  await page.locator('#e2e-files').setInputFiles(files.map(at))
  await page.evaluate(([how, x, y]) => {
    const input = document.querySelector<HTMLInputElement>('#e2e-files')!
    const data = new DataTransfer()
    for (const f of input.files!) data.items.add(f)
    input.remove()
    if (how === 'paste') return void (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    const el = document.elementFromPoint(x, y) ?? document.body
    for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true, clientX: x, clientY: y }))
  }, [how, x, y] as const)
}
async function dropOn(page: Page, name: Parameters<typeof box>[1], ...files: string[]) {
  const b = await boxOf(box(page, name))
  await hand(page, 'drop', files, b.x + b.width / 2, b.y + b.height / 2)
}
const answerOpen = (app: ElectronApplication, ...files: string[]) =>
  app.evaluate(({ dialog }, filePaths) => void (dialog.showOpenDialog = (async () => ({ canceled: !filePaths.length, filePaths })) as typeof dialog.showOpenDialog), files.map(at))
/** Holds each clip at the moment the app looks at the copy, until let go. */
const hold = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => {
    const page = BrowserWindow.getAllWindows()[0].webContents
    const send = page.send.bind(page)
    const held: unknown[][] = []
    page.send = (channel: string, ...args: unknown[]) => void (channel === 'footage:check' ? held.push([channel, ...args]) : send(channel, ...args))
    Object.assign(globalThis, { letGo: () => ((page.send = send), held.forEach((a) => send(...(a as [string])))) })
  })
const letGo = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { letGo: () => void }).letGo())

type Run = (page: Page, dir: string, app: ElectronApplication, bin: string) => Promise<unknown>
async function open(dir: string, userData: string, bin: string) {
  const { app, page } = await launch({ project: dir, userData, waitForExport: false })
  await app.evaluate(({ shell }, bin) => {
    const { renameSync } = process.getBuiltinModule('node:fs')
    const { basename, join } = process.getBuiltinModule('node:path')
    shell.trashItem = async (path) => renameSync(path, join(bin, basename(path)))
  }, bin)
  return { app, page }
}
/** The runs one after the other on one Project, KapeCut quit and opened again between them. The first starts on the second screen. */
async function withFollow(...runs: Run[]) {
  const [dir, userData, bin] = [temp('follow'), temp('user'), temp('bin')]
  try {
    for (const [i, run] of runs.entries()) {
      const { app, page } = await open(dir, userData, bin)
      try {
        if (!i) await page.getByRole('button', { name: /^Follow a video/ }).click({ timeout: 15_000 })
        await run(page, dir, app, bin)
      } finally {
        await app.close()
      }
    }
  } finally {
    cleanUp(dir, userData, bin)
  }
}

test('a drop, a click and a paste fill the boxes, each with its picture, length and Change; the copy to follow says no name', async () => {
  await withFollow(async (page, dir, app, bin) => {
    await expect(page.getByText('No footage? Then the AI draws everything.')).toBeVisible()
    await expect(page.getByText('Somebody else’s video? Using it is up to you.')).toBeVisible()
    await expect(study(page)).toBeDisabled()
    await expect(page.locator('#follow-why')).toHaveText('Add the video to follow first.')

    await dropOn(page, 'Video to follow', 'nice.mp4')
    await expect(follow(page)).toContainText('4 seconds', { timeout: 15_000 })
    await expect.poll(() => colour(page, 'follow')).toBe('red')
    await expect(study(page)).toBeEnabled()
    expect(brief(dir)).toEqual({ version: 1, way: 'follow', notes: '', captions: true, follow: { file: '.kapecut/follow/video.mp4', voice: '.kapecut/follow/video.voice.flac', seconds: 4, width: 90, height: 160 } })

    await answerOpen(app, 'talk.mp4')
    await footage(page).getByRole('button', { name: 'Your footage' }).click()
    await expect(footage(page)).toContainText('2 seconds', { timeout: 15_000 })
    await expect.poll(() => colour(page, 'footage')).toBe('blue')
    await expect(page.getByText('No footage?')).toBeHidden()

    // Pasted with nothing picked: the video to follow is there, so it is a clip.
    await page.locator('#follow-title').focus()
    await hand(page, 'paste', ['shop.mp4'])
    await expect(footage(page)).toContainText('2 of 2, 3 seconds', { timeout: 15_000 })
    expect(clips(dir)).toEqual(['talk.mp4', 'shop.mp4'])
    await footage(page).getByRole('button', { name: 'talk.mp4, 2 seconds' }).click()
    await expect(footage(page)).toContainText('1 of 2, 2 seconds')
    await footage(page).getByRole('button', { name: 'Take out talk.mp4' }).click()
    await expect(footage(page)).toContainText('Took out talk.mp4. Your own file is still where it was.')
    expect(clips(dir)).toEqual(['shop.mp4'])
    expect(existsSync(at('talk.mp4'))).toBe(true)

    // Change: another in its place, once it is there.
    await footage(page).getByRole('button', { name: 'Change' }).click()
    await expect.poll(() => clips(dir), { timeout: 15_000 }).toEqual(['talk.mp4'])
    await answerOpen(app, 'shop.mp4')
    await follow(page).getByRole('button', { name: 'Change' }).click()
    await expect(follow(page)).toContainText('3 seconds', { timeout: 15_000 })
    await expect.poll(() => colour(page, 'follow')).toBe('lime')
    expect(readdirSync(bin).sort()).toEqual(['shop.mp4', 'shop.voice.flac', 'talk.mp4', 'talk.voice.flac', 'video.mp4', 'video.voice.flac'])
  })
})

test('a video in the wrong box moves over with one click, the same file; both wrong change places, also on its way in', async () => {
  await withFollow(async (page, dir, app) => {
    await dropOn(page, 'Video to follow', 'talk.mp4')
    await expect(follow(page)).toContainText('2 seconds', { timeout: 15_000 })
    const inode = statSync(join(dir, '.kapecut/follow/video.mp4')).ino
    await follow(page).getByRole('button', { name: 'This is my footage' }).click()
    await expect(footage(page)).toContainText('2 seconds')
    await expect(follow(page).getByRole('button', { name: 'Video to follow' })).toBeVisible()
    expect(statSync(join(dir, 'footage/talk.mp4')).ino).toBe(inode)
    expect([clips(dir), brief(dir).follow]).toEqual([['talk.mp4'], null])

    // Both wrong.
    await footage(page).getByRole('button', { name: 'Follow this one' }).click()
    await dropOn(page, 'Your footage', 'nice.mp4')
    await expect(footage(page)).toContainText('4 seconds', { timeout: 15_000 })
    await footage(page).getByRole('button', { name: 'Follow this one' }).click()
    await expect(follow(page)).toContainText('4 seconds')
    await expect(footage(page)).toContainText('2 seconds')
    await expect.poll(() => colour(page, 'follow')).toBe('red')
    expect(clips(dir)).toEqual(['talk.mp4'])

    // Noticed while it is still coming in.
    await footage(page).getByRole('button', { name: 'Take out talk.mp4' }).click()
    await follow(page).getByRole('button', { name: 'This is my footage' }).click()
    await expect(footage(page)).toContainText('4 seconds')
    await hold(app)
    await dropOn(page, 'Video to follow', 'shop.mp4')
    await follow(page).getByRole('button', { name: 'This is my footage' }).click()
    await expect(footage(page).getByRole('progressbar')).toBeVisible()
    await expect(follow(page).getByRole('button', { name: 'Video to follow' })).toBeVisible()
    await letGo(app)
    await expect.poll(() => clips(dir), { timeout: 15_000 }).toEqual(['nice.mp4', 'shop.mp4'])
    expect(brief(dir).follow).toBeNull()
  })
})

test('while a video comes in the rest can be filled in, Stop ends it, and quitting then loses only that one', async () => {
  await withFollow(
    async (page, dir, app) => {
      await dropOn(page, 'Your footage', 'talk.mp4')
      await expect(footage(page)).toContainText('2 seconds', { timeout: 15_000 })
      await hold(app)
      await dropOn(page, 'Video to follow', 'nice.mp4')
      await expect(follow(page)).toContainText('Copying nice.mp4')
      await expect(page.locator('#follow-why')).toHaveText('Your video is coming in. You can write your notes meanwhile.')
      await dropOn(page, 'Your footage', 'shop.mp4')
      await expect(footage(page)).toContainText('Next: shop.mp4')
      await footage(page).getByRole('button', { name: 'Stop' }).click()
      await expect(footage(page)).not.toContainText('Next')
      await follow(page).getByRole('button', { name: 'Stop' }).click()
      await expect(follow(page).getByRole('button', { name: 'Video to follow' })).toBeVisible()
      expect(readdirSync(join(dir, '.kapecut')).sort()).toEqual(['brief.json', 'footage.json'])

      await dropOn(page, 'Video to follow', 'nice.mp4')
      await expect(follow(page)).toContainText('Copying nice.mp4')
      await page.getByLabel('Captions from what I say').uncheck()
      await page.getByLabel('Notes for the AI').pressSequentially('We open at 7')
    },
    async (page, dir) => {
      await expect(page.locator('#follow')).toBeVisible({ timeout: 15_000 })
      await expect(page.getByLabel('Notes for the AI')).toHaveValue('We open at 7')
      await expect(page.getByLabel('Captions from what I say')).not.toBeChecked()
      await expect(footage(page)).toContainText('2 seconds')
      await expect(follow(page).getByRole('button', { name: 'Video to follow' })).toBeVisible()
      expect(readdirSync(join(dir, '.kapecut')).sort()).toEqual(['brief.json', 'footage.json']) // nothing half

      // Back and on again.
      await page.getByRole('button', { name: 'Back' }).click()
      await page.getByRole('button', { name: 'YouTube', exact: true }).click()
      await page.getByRole('button', { name: /^Follow a video/ }).click()
      await expect(page.getByLabel('Notes for the AI')).toHaveValue('We open at 7')
      await expect(footage(page)).toContainText('2 seconds')
      expect(JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).platforms).toEqual(['youtube'])
    },
  )
})

test('all of it by keyboard; what cannot be used is said in the box; a link and a file beside the boxes', async () => {
  await withFollow(async (page, dir, app) => {
    await expect(page.getByRole('heading', { name: 'Drop in two videos.' })).toBeFocused()
    await answerOpen(app, 'prices.pdf')
    await page.keyboard.press('Tab')
    await expect(follow(page).getByRole('button', { name: 'Video to follow' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(follow(page).getByRole('status')).toHaveText('prices.pdf was not added: it is not a video.', { timeout: 15_000 })
    await answerOpen(app, 'nice.mp4')
    await expect(follow(page).getByRole('button', { name: 'Video to follow' })).toBeFocused() // it comes back to where it was
    await page.keyboard.press('Space')
    await expect(follow(page).getByRole('button', { name: 'Change' })).toBeFocused({ timeout: 15_000 })
    await expect(follow(page).getByRole('status')).toHaveText('')
    await page.keyboard.press('Tab')
    await expect(footage(page).getByRole('button', { name: 'Your footage' })).toBeFocused()
    await page.evaluate(() => {
      const data = new DataTransfer()
      data.setData('text', 'https://example.com/reel/1')
      document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await expect(footage(page).getByRole('status')).toHaveText('KapeCut cannot get a video from a link. Save the video first, then drop the file here.')
    for (const name of ['Notes for the AI', 'Captions from what I say']) {
      await page.keyboard.press('Tab')
      await expect(page.getByLabel(name)).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Back' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(study(page)).toBeFocused()

    // Beside the boxes, on the title: never into the Library as any file, never opened as a Project.
    const title = await boxOf(page.locator('#follow-title'))
    await hand(page, 'drop', ['talk.mp4', 'shop.mp4'], title.x + 5, title.y + 5)
    await expect(footage(page)).toContainText('2 of 2', { timeout: 15_000 })
    expect(readdirSync(dir).sort()).toEqual(['.kapecut', 'footage', 'project.json'])
  })
})

test('Edit > Paste is there on this screen and hands the page a paste', async () => {
  await withFollow(async (page) => {
    // Whatever is on this computer's clipboard is not looked at: the event says only that it came.
    await page.evaluate(() => Object.defineProperty(ClipboardEvent.prototype, 'clipboardData', { get: () => (Object.assign(window, { pasted: true }), null) }))
    await page.locator('#follow-title').focus()
    await pick(page, 'Edit', 'Paste')
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { pasted?: boolean }).pasted)).toBe(true)
  })
})

test('Study the video makes the stills today, the Agent hears of the notes, and the Project then opens in the editor', async () => {
  await withFollow(
    async (page, dir, app) => {
      await dropOn(page, 'Video to follow', 'nice.mp4')
      await page.getByLabel('Notes for the AI').fill('My shop is Kape Corner')
      await study(page).click({ timeout: 15_000 })
      const own = page.getByRole('dialog')
      await expect(own).toContainText('ready for your Agent', { timeout: 30_000 })
      await expect(page.locator('#follow')).toBeHidden()
      await app.evaluate(({ clipboard }) => {
        clipboard.writeText = async (text) => void Object.assign(globalThis, { copied: text })
      })
      await own.getByRole('button', { name: 'Copy the prompt' }).click()
      const copied = () => app.evaluate(() => (globalThis as unknown as { copied?: string }).copied)
      await expect.poll(copied).toContain('What I told KapeCut about this video is in `.kapecut/brief.json`')
      expect(await copied()).not.toContain('Kape Corner') // the user's own text is data, in the file
      expect(brief(dir)).toMatchObject({ notes: 'My shop is Kape Corner', studied: true })
      expect(existsSync(join(dir, '.kapecut/reference/reference.json'))).toBe(true)
    },
    async (page) => {
      await expect(page.locator('.set-up')).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('#follow, #pick').filter({ visible: true })).toHaveCount(0)
      // Change leads back, and on to where things stand: nothing is made again.
      await page.getByRole('button', { name: 'Change where you post it and the size' }).click()
      await page.getByRole('button', { name: /^Follow a video/ }).click()
      await expect(follow(page)).toContainText('4 seconds')
      await study(page).click()
      await expect(page.getByRole('dialog')).toContainText('ready for your Agent')
    },
  )
})

test('it fits every window the app allows, empty and full', async () => {
  await withFollow(async (page) => {
    const fits = async () => {
      for (const [width, height] of [[1000, 600], [1199, 700], [1280, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        expect(await page.locator('#follow').evaluate((el) => [el.scrollHeight <= el.clientHeight, el.scrollWidth <= el.clientWidth]), `${width}x${height}`).toEqual([true, true])
        const [over, base] = [await page.locator('[data-box="footage"] .over').boundingBox(), await boxOf(page.locator('[data-box="footage"] .base'))]
        if (over) expect(over.y + over.height, `${width}x${height}: the buttons are clear of the foot`).toBeLessThanOrEqual(base.y)
      }
    }
    await fits()
    await dropOn(page, 'Your footage', 'nice.mp4', 'talk.mp4', 'shop.mp4')
    await expect(footage(page)).toContainText('3 of 3', { timeout: 30_000 })
    await fits()
  })
})
