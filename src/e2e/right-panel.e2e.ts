import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { wav } from './wav'

// The panel at the right follows what is picked, and has the film's own controls while nothing is (docs/design/editor-by-hand.md, 2).
// What each control does to the film is in the tests of that thing: joins, effects-tab, stage-edit, sound-by-hand.

const scene = (title: string) => `<canvas id="c" width="320" height="180"></canvas><script src="kc-parts.js"></script><script>
  window.TOTAL = 2
  window.renderAt = kcParts([{ id: 'title', lane: 'type', text: '${title}', from: 0.2, to: 1.8, x: 40, y: 40, w: 200, h: 60, size: 30, color: '#ffffff', ease: 'calm' }], () => {})
</script>`

async function withFilm(run: (page: Page, dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-right-'))
  copyFileSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'a.html'), scene('Hello'))
  writeFileSync(join(dir, 'b.html'), scene('Bye'))
  writeFileSync(join(dir, 'music.wav'), wav(3))
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'beach.mp4')], { timeout: 30_000 })
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'My film', size: { w: 320, h: 180 }, fps: 30, scenes: ['a.html', { file: 'b.html', join: { kind: 'fade', length: 0.4 } }], audio: [{ file: 'music.wav', start: 0, volume: 0.5 }], effects: [{ kind: 'grain', start: 1, end: 2 }] }))
  const { app, page } = await launch({ project: dir })
  try {
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const panel = (page: Page) => page.getByRole('region', { name: 'Controls' })
const about = (page: Page) => page.locator('#controls-title, #controls-name').allTextContents()
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const strip = (page: Page, i: number) => page.locator('#strips > div').nth(i)

test('nothing picked: the film. Each thing picked has its own controls there, once, and Escape brings the film back', () =>
  withFilm(async (page) => {
    await expect.poll(() => about(page)).toEqual(['Film', 'My film'])
    await expect(page.locator('#motion')).toBeHidden()
    await expect(panel(page).locator('#controls-meta')).toHaveText('320 x 180, 30 fps, ' + (await page.locator('#total').textContent())!.slice(2))
    await expect(panel(page).getByRole('group', { name: 'Where will you post it?' })).toBeVisible()
    await panel(page).getByRole('button', { name: 'Change' }).click()
    await expect(page.locator('#captions')).toBeVisible()

    await page.locator('#joins .join .bar').first().click()
    await expect.poll(() => about(page)).toEqual(['Transition', 'Into b'])
    await expect(page.getByLabel('Kind', { exact: true })).toHaveCount(1) // one place for each control
    await expect(page.locator('.fx-slider', { hasText: 'Length' })).toHaveCount(1)
    await page.locator('#stretch-lane button').click()
    await expect.poll(() => about(page)).toEqual(['Effect', 'Film grain'])
    await expect(panel(page).locator('.fx-slider', { hasText: 'Starts' })).toBeVisible()
    await page.locator('#lanes .lane, #lanes > div').first().click({ position: { x: 60, y: 10 } })
    await expect.poll(() => about(page)).toEqual(['Sound', 'music.wav'])
    await expect(panel(page).locator('.fx-slider', { hasText: 'Volume' }).locator('output')).toHaveText('50%')
    await page.locator('#part-lanes button').first().click()
    await expect.poll(() => about(page)).toEqual(['Words', 'Hello'])
    await expect(panel(page).getByLabel('Words', { exact: true })).toHaveValue('Hello')

    await page.locator('#stage-well').focus()
    await page.keyboard.press('Escape')
    await expect.poll(() => about(page)).toEqual(['Film', 'My film'])
  }))

test('a clip has four pages, and stays on the page in front when another clip is picked', () =>
  withFilm(async (page, dir) => {
    await strip(page, 0).click({ position: { x: 30, y: 10 } })
    await expect.poll(() => about(page)).toEqual(['Clip', 'a'])
    const pages = panel(page).getByRole('tablist', { name: 'Controls of the clip' }).getByRole('tab')
    await expect(pages).toHaveText(['Picture', 'Speed', 'Colour', 'Effects'])
    await pages.nth(2).click()
    await expect(panel(page).getByRole('button', { name: 'Same on all Scenes' })).toBeVisible()
    const at = (await page.locator('#frame-no').textContent())!
    await page.keyboard.press('ArrowRight') // between the pages, not a Frame on
    await expect(pages.nth(3)).toBeFocused()
    await expect(page.locator('#frame-no')).toHaveText(at)
    await strip(page, 1).click({ position: { x: 60, y: 10 } })
    await expect.poll(() => about(page)).toEqual(['Clip', 'b'])
    await expect(pages.nth(3)).toHaveAttribute('aria-selected', 'true')

    // What can be added stands at the left, apart: a press there opens the page that changes it.
    await pages.nth(0).click()
    await page.keyboard.press('e')
    await page.locator('#rail').getByRole('tab', { name: 'Effects', exact: true }).click()
    await page.locator('#fx-wall [data-id="vignette"]').first().click()
    await expect.poll(() => read(dir).scenes[1].effects).toEqual([{ kind: 'vignette' }])
    await expect(pages.nth(3)).toHaveAttribute('aria-selected', 'true')
    await expect(panel(page).locator('.fx-name[aria-expanded="true"]')).toHaveText('Dark edges')
    await expect(page.locator('#effects .fx-slider')).toHaveCount(0)
  }))

test('a clip of the user has its picture controls when it is picked on the Timeline', () =>
  withFilm(async (page, dir) => {
    await page.locator('#file-list li[data-file="beach.mp4"]').focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => read(dir).scenes.length).toBe(3)
    const at = read(dir).scenes.findIndex((s: string | { file: string }) => !['a.html', 'b.html'].includes(typeof s === 'string' ? s : s.file))
    await strip(page, at).click({ position: { x: 20, y: 10 } })
    await expect(panel(page).locator('#controls-title')).toHaveText('Clip')
    await expect(panel(page).locator('#part-controls')).toBeVisible()
    await expect(panel(page).getByRole('button', { name: 'Swap for another' })).toBeVisible()
  }))

test('a clip with nothing in it picked lists its Parts, and one press picks one', () =>
  withFilm(async (page) => {
    await strip(page, 0).click({ position: { x: 30, y: 10 } })
    const parts = panel(page).locator('.clip-parts button')
    await expect(parts).toHaveText(['HelloWords'])
    await strip(page, 1).click({ position: { x: 60, y: 10 } })
    await expect(parts).toHaveCount(1) // that clip's own
    await parts.first().click()
    await expect.poll(async () => (await about(page))[0]).toBe('Words')
    await expect(panel(page).getByLabel('Words', { exact: true })).toBeVisible()
    await expect(page.locator('#scene-name')).toHaveText('b') // and it is in sight
  }))
