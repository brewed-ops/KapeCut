import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { answerSave, launch, settingsIn } from './launch'
import { item, open, pick } from './menu'
import { pngPixel } from './scene-pixel'

// Where the video will be posted and that app's safe zone on the Stage (#88, ADR 0012).

const GREEN = [0, 200, 0]
// Parts: `free` rests in what every app leaves free; `low` comes in at 1 s across TikTok's wider right side only.
const scene = (w: number, h: number) => `<canvas id="c" width="${w}" height="${h}"></canvas><script>
  const g = document.getElementById('c').getContext('2d')
  window.TOTAL = 2
  window.PARTS = [
    { lane: 'type', label: 'free', from: 0, to: 2, box: { x: ${w * 0.2}, y: ${h * 0.25}, w: ${w * 0.5}, h: ${h * 0.1} } },
    { lane: 'type', label: 'low', from: 1, to: 2, box: { x: ${w * 0.2}, y: ${h * 0.5}, w: ${w * 0.6}, h: ${h * 0.1} } },
    { lane: 'layout', label: 'photo', from: 0, to: 2, box: { x: 0, y: 0, w: ${w}, h: ${h} } },
  ]
  window.renderAt = () => { g.fillStyle = 'rgb(${GREEN})'; g.fillRect(0, 0, ${w}, ${h}) }
</script>`
async function withFilm(w: number, h: number, more: object, run: (page: Page, dir: string) => Promise<void>, onLaunch?: Parameters<typeof launch>[0]) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-zone-'))
  writeFileSync(join(dir, 'return.html'), scene(w, h))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Zone', size: { w, h }, fps: 30, scenes: ['return.html'], mine: 1, ...more }))
  const { app, page } = await launch({ project: dir, ...onLaunch })
  try {
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const saved = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
/** Where it will be posted, in the film's own controls: at the right while nothing is picked. */
const posting = (page: Page) => page.getByRole('group', { name: 'Where will you post it?' })
const ticked = (page: Page) => posting(page).getByRole('checkbox', { checked: true }).evaluateAll((all) => all.map((el) => el.closest('label')!.childNodes[1].textContent))
const zone = (page: Page) => page.locator('#zone')
/** Whether the shade covers these Design pixels. */
const shaded = (page: Page, ...points: [number, number][]) =>
  page.locator('#zone .shade').evaluate((el, points) => points.map(([x, y]) => (el as SVGPathElement).isPointInFill(new DOMPoint(x, y))), points)
const toggle = (page: Page) => page.getByRole('switch', { name: 'Safe zone' })
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)

test('pick where it will be posted in the controls of the film or in the Scene menu: the Stage shades what is covered, project.json keeps it', async () => {
  await withFilm(1080, 1920, {}, async (page, dir) => {
    await expect(zone(page)).toBeHidden() // an older Project opens as before
    await expect(toggle(page)).not.toBeChecked()
    expect(saved(dir)).not.toHaveProperty('platforms')
    // Where it is posted, picked alone, shows nothing over the film.
    await posting(page).getByRole('checkbox', { name: 'TikTok' }).check()
    await expect.poll(() => saved(dir).platforms).toEqual(['tiktok'])
    await expect(zone(page)).toBeHidden()
    await expect(posting(page).getByRole('checkbox', { name: /Show safe zone/ })).not.toBeChecked()
    await posting(page).getByRole('checkbox', { name: 'TikTok' }).uncheck()
    await expect.poll(() => saved(dir).platforms).toEqual([])
    await page.locator('#strips > div').first().click({ position: { x: 30, y: 10 } })
    await expect(posting(page)).toBeHidden()
    // Turned on with no app chosen: the choice comes forward, and it shows from the first one.
    await page.keyboard.press('s')
    const pop = posting(page)
    await expect(pop).toBeVisible()
    await expect(pop).toContainText('guide')
    await expect(pop).not.toContainText(/guarantee/i)
    await expect(pop.getByRole('checkbox', { name: 'TikTok' })).toBeFocused()
    await page.keyboard.press('Space') // ticks it, and does not play
    await expect(zone(page)).toBeVisible()
    await expect(zone(page)).toContainText('Safe zone - not in your video')
    await expect(toggle(page)).toBeChecked()
    await expect(page.locator('#play-state')).toHaveText('Paused')
    // TikTok's right side covers 120 px, and 300 from y 840 down.
    expect(await shaded(page, [900, 500], [900, 1000], [700, 1000], [60, 1000], [500, 100], [500, 1400])).toEqual([false, true, false, true, true, true])
    await expect.poll(() => saved(dir).platforms).toEqual(['tiktok'])
    expect(saved(dir).mine).toBe(1)

    // Two: what both leave free. YouTube Shorts covers 192 px at the right and 288 at the top.
    await pop.getByRole('checkbox', { name: 'YouTube Shorts' }).check()
    expect(await shaded(page, [900, 500], [860, 500], [500, 260], [80, 500])).toEqual([true, false, true, true])
    await expect.poll(() => saved(dir).platforms).toEqual(['tiktok', 'youtube-shorts'])
    expect(await ticked(page)).toEqual(['TikTok', 'YouTube Shorts', 'Show safe zone (S)'])

    // One key, and the menu.
    await page.keyboard.press('s')
    await expect(zone(page)).toBeHidden()
    await expect(toggle(page)).not.toBeChecked()
    await pick(page, 'Scene', 'Show safe zone')
    await expect(zone(page)).toBeVisible()
    await toggle(page).click()
    await expect(zone(page)).toBeHidden()
    await toggle(page).click()
    await expect(zone(page)).toBeVisible()
    await pick(page, 'Scene', 'Post to', 'TikTok')
    await expect.poll(() => saved(dir).platforms).toEqual(['youtube-shorts'])
    expect(await shaded(page, [900, 500], [800, 1000])).toEqual([true, false])

    // The Agent's own edit shows at once, and a reload keeps it.
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...saved(dir), platforms: ['instagram-reels'] }))
    await expect.poll(() => shaded(page, [900, 500], [500, 280], [500, 260])).toEqual([false, false, true])
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(zone(page)).toBeVisible()
    await expect(pop.getByRole('checkbox', { name: 'Instagram Reels' })).toBeChecked()
  })
})

test('the safe zone is off at first, a moved Part does not bring it, and what the user chose is there in the next launch', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-zone-user-'))
  const userData = join(root, 'user')
  const settings = () => settingsIn(userData)
  try {
    await withFilm(1080, 1920, { platforms: ['tiktok'] }, async (page) => {
      expect(await ticked(page)).toEqual(['TikTok'])
      await expect(zone(page)).toBeHidden()
      await toggle(page).click()
      await expect(zone(page)).toBeVisible()
      await expect.poll(() => settings().safeZone).toBe(true)
    }, { userData })
    await withFilm(1080, 1920, { platforms: ['tiktok'] }, async (page) => {
      await expect(zone(page)).toBeVisible()
      await toggle(page).press('Enter') // Space plays, as on every button here
      await expect(zone(page)).toBeHidden()
      await expect.poll(() => settings()).not.toHaveProperty('safeZone')
    }, { userData })
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('the Stage marks a type Part while it is on screen under what a platform covers', async () => {
  await withFilm(1080, 1920, { platforms: ['tiktok', 'instagram-reels'] }, async (page) => {
    const marks = page.locator('#zone .reaches')
    await toggle(page).click()
    await expect(zone(page)).toBeVisible()
    await expect(marks).toHaveCount(0)
    await seek(page, 1.5)
    await expect(marks).toHaveText(['Covered by TikTok'])
    const [mark, stage] = [(await marks.boundingBox())!, (await page.locator('#stage').boundingBox())!]
    expect(Math.abs(mark.x - (stage.x + stage.width * 0.2))).toBeLessThan(1.5)
    expect(Math.abs(mark.y - (stage.y + stage.height * 0.5))).toBeLessThan(1.5)
    expect(Math.abs(mark.width - stage.width * 0.6)).toBeLessThan(1.5)
    await page.keyboard.press('s')
    await expect(marks).toBeHidden()
  })
})

test('the zone lies on the picture, and its switch fits the title row, at every window size', async () => {
  await withFilm(1080, 1920, { platforms: ['instagram-reels'] }, async (page) => { // the longest name
    await toggle(page).click()
    for (const [width, height] of [[1000, 600], [1000, 1000], [1199, 700], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height })
      await expect(async () => {
        const [stage, shade] = [(await page.locator('#stage').boundingBox())!, (await page.locator('#zone .shade').boundingBox())!]
        for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(stage[k] - shade[k]), `${width}x${height} ${k}`).toBeLessThan(1)
        const picture = await page.locator('#stage iframe.current').boundingBox()
        expect(Math.abs(picture!.width - stage.width)).toBeLessThan(1)
      }).toPass({ timeout: 5000 })
      const [row, tool] = [(await page.locator('#view .titlebar').boundingBox())!, (await toggle(page).boundingBox())!]
      expect(tool.x + tool.width).toBeLessThanOrEqual(row.x + row.width)
      expect(await page.locator('#view .titlebar').evaluate((el) => el.scrollWidth <= el.clientWidth), `${width}`).toBe(true)
      expect(await page.locator('#scene-name').evaluate((el) => el.scrollWidth <= el.clientWidth), `${width}`).toBe(true)
      // The list of apps: whole across, and what does not fit under it can be scrolled to.
      expect(await page.locator('#controls').evaluate((el) => el.scrollWidth <= el.clientWidth), `${width}`).toBe(true)
      expect(await posting(page).locator('label').evaluateAll((all) => all.filter((el) => el.getClientRects().length !== 1 || el.scrollWidth > el.clientWidth).map((el) => el.textContent)), `${width}`).toEqual([])
      await posting(page).getByRole('checkbox').last().scrollIntoViewIfNeeded()
      await expect(posting(page).getByRole('checkbox').last()).toBeInViewport({ ratio: 1 })
    }
  })
})

for (const [w, h, shape] of [[1920, 1080, '16:9'], [1080, 1080, '1:1']] as const)
  test(`a ${shape} film shows no zone and says why`, async () => {
    await withFilm(w, h, { platforms: ['tiktok'] }, async (page) => {
      await expect(zone(page)).toBeHidden()
      await page.keyboard.press('s')
      await expect(posting(page)).toContainText(`This film is ${shape}`)
      await expect(posting(page).getByRole('checkbox')).toHaveCount(0)
      await expect(zone(page)).toBeHidden()
      await open(page, 'Scene')
      for (const name of ['Post to', 'Show safe zone']) await expect(item(page, name)).toHaveAttribute('aria-disabled', 'true')
    })
  })

test('the zone is never in a thumbnail, a Note picture or an exported film', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'kapecut-zone-out-'))
  const out = join(outDir, 'out.mp4')
  const green = (px: number[]) => px.every((v, i) => Math.abs(v - GREEN[i]) < 12)
  await withFilm(1080, 1920, { platforms: ['tiktok'] }, async (page, dir) => {
    await toggle(page).click()
    await seek(page, 1.5)
    await expect(page.locator('#zone .reaches')).toBeVisible()
    // A thumbnail made while it shows.
    writeFileSync(join(dir, 'return.html'), scene(1080, 1920) + '<!-- saved -->')
    const thumb = page.locator('#scene-list img')
    await expect(thumb).toBeVisible()
    const corners = await thumb.evaluate(async (img: HTMLImageElement) => {
      await img.decode()
      const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight })
      const g = c.getContext('2d')!
      g.drawImage(img, 0, 0)
      return [[0.5, 0.05], [0.95, 0.5], [0.5, 0.9], [0.5, 0.5]].map(([x, y]) => [...g.getImageData(c.width * x, c.height * y, 1, 1).data.slice(0, 3)])
    })
    for (const px of corners) expect(green(px), String(px)).toBe(true)
    // A Note's picture (it holds the Mark's own pin, away from the corner read here).
    await page.keyboard.press('n')
    await page.locator('#marks').click()
    await page.locator('#note-pop textarea').fill('Here')
    await page.keyboard.press('Enter')
    await expect.poll(() => pngPixel(page, 'notes/note-1.png', 20, 20).then((px) => green(px.slice(2)), () => null)).toBe(true)

    await expect(zone(page)).toBeVisible()
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    await expect(zone(page)).toBeVisible() // it was on all along
  }, { onLaunch: answerSave(out) })
  // Frame 45 of the film, in one read: the covered top, sides and bottom, the free middle and the marked Part's edge.
  const frame = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', 'select=eq(n\\,45)', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24, timeout: 30_000 })
  for (const [x, y] of [[540, 100], [60, 900], [900, 1000], [540, 1500], [540, 900], [960, 500], [216, 960], [400, 962]]) {
    const at = (y * 1080 + x) * 3
    expect(green([...frame.subarray(at, at + 3)]), `${x},${y}`).toBe(true)
  }
  rmSync(outDir, { recursive: true, force: true })
})
