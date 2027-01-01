import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { answerSave, launch } from './launch'

// A film from many clips (#152, ADR 0045), with the stand-in for the AI.
const COUNT = 14
type On = { page: Page; dir: string; app: ElectronApplication }
/** wait: ms until the film is made by itself from the picks. */
async function withClips(wait: number, ...runs: ((on: On) => Promise<unknown>)[]) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-long-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [join(dir, 'footage'), join(dir, '.kapecut'), bin]) mkdirSync(d, { recursive: true })
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  const clips = Array.from({ length: COUNT }, (_, i) => ({ file: `footage/day-${i + 1}.mp4`, voice: i === 1 ? 'footage/day-2.voice.flac' : null, name: `day-${i + 1}.mp4`, seconds: 6, width: 320, height: 180 }))
  for (const [i, { file }] of clips.entries())
    if (i < 2) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `${i ? 'mandelbrot' : 'testsrc2'}=s=320x180:r=30`, '-t', '6', '-g', '30', '-pix_fmt', 'yuv420p', join(dir, file)], { timeout: 30_000 })
    else copyFileSync(join(dir, clips[i % 2].file), join(dir, file))
  // A tone from second 1 on: what of it is heard, and when, says that a cut took the sound along.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='if(gt(t,1),0.5*sin(2500*t),0)':d=6:s=48000", join(dir, 'footage/day-2.voice.flac')], { timeout: 30_000 })
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips }))
  try {
    for (const [i, run] of runs.entries()) {
      const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film', KAPECUT_PICKS_WAIT: String(wait) } })
      try {
        if (!i) await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
        await run({ page, dir, app })
      } finally {
        await app.close()
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const start = (page: Page) => page.getByRole('button', { name: 'Start', exact: true })

test('with many clips it says before Start what is looked at; then the AI picks, and for somebody who does nothing KapeCut cuts the film with its sound, and it can be exported', async () => {
  test.setTimeout(240_000) // without a graphics card the film takes a minute to make and another to export
  await withClips(1500, async ({ page, dir, app }) => {
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('our trip')
    await expect(page.locator('#follow-why')).toHaveText(`KapeCut first looks through all ${COUNT} clips on this computer, in a few minutes. Your AI then gets small pictures from all of them.`)
    for (const [width, height] of [[1000, 600], [1280, 900]]) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('#follow-why')).toBeInViewport({ ratio: 1 })
      await expect(start(page)).toBeInViewport({ ratio: 1 })
      if (process.env.KAPECUT_SHOTS) await page.screenshot({ path: join(process.env.KAPECUT_SHOTS, `before-start-${width}.png`) })
    }
    await start(page).click()
    await page.getByRole('button', { name: 'No captions' }).click()
    await expect(page.locator('#run-text')).toContainText('KapeCut is looking through your clips.', { timeout: 15_000 })
    // Cut by KapeCut, two seconds of each, in chapters of five that each got a title
    await expect(page.locator('#scene-list > li')).toHaveCount(COUNT, { timeout: 60_000 })
    await expect(page.locator('#run-text')).toHaveText('Your film is ready. Watch it once before you post it.', { timeout: 60_000 })
    expect(existsSync(join(dir, 'got.json'))).toBe(false)
    const film = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
    expect(film.scenes[1]).toEqual({ file: 'day-2.html', to: 2 })
    expect(film.over.map((o: { text: string; from: number }) => [o.text, o.from])).toEqual([['Day 1', 0], ['Day 2', 10], ['Day 3', 20]])
    // The ones far from the playhead hold no picture, as a film can have a hundred (ADR 0045): the Export below draws them all the same.
    const awake = () => page.evaluate(() => [...document.querySelectorAll<HTMLIFrameElement>('.stage iframe[data-scene]')].filter((f) => (f.contentDocument!.getElementById('c') as HTMLCanvasElement).width > 0).map((f) => f.dataset.scene))
    await expect.poll(async () => (await awake()).length).toBeLessThanOrEqual(3)
    const out = join(dir, '..', 'film.mp4')
    await answerSave(out)(app)
    await page.locator('#export').click()
    await expect.poll(() => existsSync(out), { timeout: 60_000 }).toBe(true)
    await expect(page.locator('#export')).toBeEnabled({ timeout: 60_000 })
    const loud = (from: number) => Number(/max_volume: (-?[\d.]+|-inf)/.exec(spawnSync('ffmpeg', ['-nostdin', '-ss', String(from), '-t', '0.7', '-i', out, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8', timeout: 30_000 }).stderr)?.[1])
    expect([2.1, 3.15, 4.2].map((t) => loud(t) > -30)).toEqual([false, true, false])
    const dark = spawnSync('ffmpeg', ['-nostdin', '-i', out, '-vf', 'blackdetect=d=0.03:pic_th=0.99', '-f', 'null', '-'], { encoding: 'utf8', timeout: 30_000 }).stderr
    expect(dark).toMatch(/frame= *840\b/) // 28 seconds
    expect(dark).not.toContain('black_start')
  })
})

test('the picks are seen before anything is cut: one is played, taken out, put back and moved, others are asked for, and the film is made of what is left', async () => {
  await withClips(3_000, async ({ page, dir }) => {
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('our trip')
    await start(page).click()
    await page.getByRole('button', { name: 'No captions' }).click()
    const picks = page.locator('#picks')
    const tiles = picks.locator('li')
    await expect(tiles).toHaveCount(COUNT, { timeout: 60_000 })
    await expect(page.locator('#picks-wait')).toHaveText(/^If you do nothing, it goes on by itself in \d s\.$/)
    await expect(page.locator('#picks-long')).toHaveText('14 moments, 0:28 long')
    await expect(tiles.first()).toContainText('Strong opening')
    expect(existsSync(join(dir, 'day-1.html'))).toBe(false)
    const shot = async (name: string) => process.env.KAPECUT_SHOTS && page.screenshot({ path: join(process.env.KAPECUT_SHOTS, `${name}.png`) })
    // Taken out with the keyboard, which stays where it was; from here on it waits for a word.
    await tiles.nth(1).getByRole('button', { name: 'Take it out' }).focus()
    await page.keyboard.press('Enter')
    await expect(tiles.nth(1).getByRole('button', { name: 'Put it back' })).toBeFocused()
    await expect(page.locator('#picks-long')).toHaveText('13 moments, 0:26 long')
    await expect(page.locator('#picks-wait')).toHaveText('KapeCut cuts it from these. Your AI then adds titles and the rest.')
    await page.reload()
    await expect(tiles.nth(1)).toContainText('Taken out', { timeout: 15_000 })
    for (const [width, height] of [[1000, 600], [1280, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height })
      await expect(page.getByRole('button', { name: 'Make the film' })).toBeInViewport({ ratio: 1 })
      expect(await picks.evaluate((el) => [el.scrollWidth <= el.clientWidth, el.scrollHeight <= el.clientHeight])).toEqual([true, true])
      await tiles.nth(2).hover()
      await page.waitForTimeout(500)
      await shot(`picks-${width}`)
    }
    await tiles.nth(2).getByRole('button', { name: 'Play it' }).click()
    await expect(tiles.nth(2).locator('video')).toBeVisible()
    await expect(tiles.nth(2).locator('video')).toHaveCount(0, { timeout: 10_000 }) // two seconds of it, then it stops by itself
    await tiles.nth(1).getByRole('button', { name: 'Put it back' }).click()
    await tiles.nth(4).hover()
    await tiles.nth(4).getByRole('button', { name: 'Move it later' }).click() // into the next chapter
    await expect(picks.locator('ol').nth(0).locator('li')).toHaveCount(4)
    await expect(picks.locator('ol').nth(1).locator('li').first()).toContainText('Moment 5')
    await page.getByRole('textbox', { name: 'Something missing? Ask for it.' }).fill('only the first three')
    await page.keyboard.press('Enter')
    await expect(tiles).toHaveCount(3, { timeout: 30_000 })
    expect(JSON.parse(readFileSync(join(dir, 'picks.jsonl'), 'utf8').trim().split('\n').at(-1)!).text).toContain('"asked":"only the first three"')
    await tiles.nth(0).getByRole('button', { name: 'Take it out' }).click()
    await page.getByRole('button', { name: 'Make the film' }).click()
    await expect(picks).toBeHidden()
    await expect(page.locator('#scene-list > li')).toHaveCount(2, { timeout: 30_000 })
    expect(JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).scenes.map((s: { file: string }) => s.file)).toEqual(['day-2.html', 'day-3.html'])
    await expect(page.locator('#run-text')).toHaveText('Your film is ready. Watch it once before you post it.', { timeout: 60_000 })
  })
})

test('the plan is used up between two chapters: the film plays as it is and can be changed, and Go on does only the chapters that are left', async () => {
  await withClips(1500, async ({ page, dir }) => {
    writeFileSync(join(dir, 'used-up.txt'), '')
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('our trip')
    await start(page).click()
    await page.getByRole('button', { name: 'No captions' }).click()
    // The plan is gone after the first part of the clips, if there is a second one, or after the first chapter.
    await expect(page.locator('#run-text')).toContainText('used up', { timeout: 60_000 })
    await expect(page.locator('#scene-list > li')).toHaveCount(COUNT)
    const film = () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
    const titles = () => (film().over ?? []).map((o: { text: string }) => o.text)
    expect(titles()).toEqual(['Day 1'])
    await page.locator('#play').click()
    await expect.poll(async () => parseFloat((await page.locator('#time').textContent())!)).toBeGreaterThan(0.5)
    await page.locator('#play').click()
    // The user goes on by hand meanwhile.
    await page.locator('#scene-list > li').nth(2).hover()
    await page.locator('#scene-list > li').nth(2).locator('.del').click()
    await page.getByRole('dialog', { name: 'Delete clip' }).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.locator('#scene-list > li')).toHaveCount(COUNT - 1)
    rmSync(join(dir, 'used-up.txt'))
    await page.locator('#run-next').getByRole('button', { name: 'Go on', exact: true }).click()
    await expect(page.locator('#run-text')).toHaveText('Your film is ready. Watch it once before you post it.', { timeout: 60_000 })
    expect(titles()).toEqual(['Day 1', 'Day 2', 'Day 3'])
    expect(film().scenes.map((s: { file: string }) => s.file)).not.toContain('day-3.html')
    expect(film().scenes).toHaveLength(COUNT - 1)
    const done = readFileSync(join(dir, 'chapters.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(done.length).toBeGreaterThanOrEqual(3)
  })
})
