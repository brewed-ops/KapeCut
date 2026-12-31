import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ownPage } from '../main/own-page'
import { standInCutOut } from '../main/stand-in-cut-out'
import { launch } from './launch'

// "Cut out the speaker" (ADR 0033), with a stand-in that takes red for the person. The clip: a red box on green that goes from the left to the right in 8 s.
const read = (dir: string, file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
function film(clip = 'color=lime:s=360x640:r=30:d=8[g];color=red:s=120x400:r=30:d=8[p];[g][p]overlay=x=30*t:y=120') {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-cut-'))
  mkdirSync(join(dir, 'footage'))
  mkdirSync(join(dir, '.kapecut'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-filter_complex', clip, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', join(dir, 'footage/talk.mp4'), '-map', '0:a', join(dir, 'footage/talk.voice.flac')])
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', name: 'talk.mp4', seconds: 8, width: 360, height: 640 }] }))
  writeFileSync(join(dir, 'talk.html'), ownPage({ file: 'footage/talk.mp4', width: 360, height: 640, seconds: 8 }, 'talk', { w: 360, h: 640 }))
  writeFileSync(join(dir, 'kc-parts.js'), readFileSync('skills/kapecut/kc-parts.js'))
  // Two Strips of one clip: only the one that is picked loses its background.
  const audio = [{ file: 'footage/talk.voice.flac', scene: 'talk.html', part: 'clip', start: 0, volume: 0.4, soft: true }]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 360, h: 640 }, fps: 30, scenes: [{ file: 'talk.html', from: 2, to: 4 }, { file: 'talk.html', from: 4, to: 6 }], audio }))
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'talk.html': { ground: { color: '#0000ff' }, clip: { flip: '' } } } }))
  return dir
}
/** The colour of the film at parts of its width and height. */
const colour = (page: Page, x: number, y = 0.5) =>
  page.frameLocator('#stage iframe.current').locator('#c').evaluate((c: HTMLCanvasElement, [x, y]) => [...c.getContext('2d')!.getImageData(c.width * x, c.height * y, 1, 1).data.slice(0, 3)].map((n) => (n > 200 ? 'F' : n < 60 ? '0' : '-')).join(''), [x, y]).catch(() => '')
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const pick = async (page: Page, strip: number) => {
  await page.locator('#strips > *').nth(strip).click()
  await expect(page.getByRole('button', { name: 'Swap for another' })).toBeVisible()
}
const names = (dir: string) => read(dir).scenes.map((s: { file: string }) => s.file)

test('a still first, then the picked clip loses its background in step with its sound, one Undo brings it back, and the next time it is there at once', async () => {
  const [dir, server] = [film(), await standInCutOut({ wrongCard: true })]
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    const before = read(dir)
    await seek(page, 1) // second 3 of the clip: the box is at 90 to 210 of 360
    await expect.poll(() => colour(page, 0.9)).toBe('0F0')
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    const dialog = page.locator('#cut-out')
    await expect(dialog.locator('#cut-out-text')).toHaveText(/^This takes about .+ on this computer\. A calm background works best\.$/, { timeout: 60_000 })
    const still = dialog.locator('#cut-out-still')
    await expect(still).toBeVisible()
    expect(await still.evaluate((el: HTMLImageElement) => el.style.background)).toBe('rgb(0, 0, 255)')
    expect(read(dir)).toEqual(before)
    await dialog.getByRole('button', { name: 'Go on' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('#cut-out-line-text')).toHaveText('The speaker of talk.mp4 is cut out. Undo brings the background back.', { timeout: 60_000 })

    // The box is where it was, on the colour of the ground, and the green is gone. The other Strip has it still.
    await expect.poll(() => names(dir)).toEqual(['talk-2.html', 'talk.html'])
    await seek(page, 1)
    await expect.poll(() => colour(page, 0.9)).toBe('00F')
    expect(await Promise.all([0.2, 0.3, 0.55, 0.62].map((x) => colour(page, x)))).toEqual(['00F', 'F00', 'F00', '00F'])
    await seek(page, 3)
    await expect.poll(() => colour(page, 0.9)).toBe('0F0')
    const after = read(dir)
    expect(after.scenes[0]).toMatchObject({ from: 2, to: 4 })
    expect(after.audio).toEqual([before.audio[0], { ...before.audio[0], scene: 'talk-2.html' }])
    const [cut] = read(dir, '.kapecut/footage.json').cutOuts
    expect(cut).toMatchObject({ file: 'footage/talk.cut-out.webm', of: 'footage/talk.mp4' })
    expect(Math.abs(cut.from - 1) + Math.abs(cut.to - 5)).toBeLessThan(0.1) // only what the film uses, and a second more
    expect(existsSync(join(dir, '.kapecut/cut-out'))).toBe(false)

    await page.locator('#cut-out-line-do').click()
    await expect(page.locator('#cut-out-line')).toBeHidden()
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => names(dir)).toEqual(['talk.html', 'talk.html'])
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    await expect.poll(() => names(dir)).toEqual(['talk-3.html', 'talk.html'])
    expect(readdirSync(join(dir, 'footage')).filter((f) => f.endsWith('.webm'))).toHaveLength(1)
    await pick(page, 0)
    await page.getByRole('button', { name: 'Put the background back' }).click()
    await expect.poll(() => names(dir)).toEqual(['talk-4.html', 'talk.html'])
    await seek(page, 1)
    await expect.poll(() => colour(page, 0.9)).toBe('0F0')
  } finally {
    await app.close()
    await server.close()
  }
})

test('a clip without a person: it says so, and nothing is made', async () => {
  const [dir, server] = [film('color=lime:s=360x640:r=30:d=8'), await standInCutOut()]
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    await expect(page.locator('#cut-out-text')).toHaveText('KapeCut found no person in this clip.', { timeout: 60_000 })
    await expect(page.locator('#cut-out-go')).toBeHidden()
    await page.locator('#cut-out-cancel').click()
    await expect(page.locator('#cut-out')).toBeHidden()
    expect([names(dir), readdirSync(join(dir, 'footage')).length]).toEqual([['talk.html', 'talk.html'], 2])
  } finally {
    await app.close()
    await server.close()
  }
})

test('without internet it says so and offers to try again', async () => {
  const dir = film()
  const { app, page } = await launch({ project: dir })
  try {
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    await expect(page.locator('#cut-out-text')).toHaveText('KapeCut cannot reach the internet. It needs it only this once.', { timeout: 30_000 })
    await expect(page.locator('#cut-out-go')).toHaveText('Try again')
    await page.keyboard.press('Escape')
    await expect(page.locator('#cut-out')).toBeHidden()
  } finally {
    await app.close()
  }
})
