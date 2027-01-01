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
async function withClips(...runs: ((on: On) => Promise<unknown>)[]) {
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
      const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film' } })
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

test('with many clips it says before Start what is looked at; then the AI picks, KapeCut cuts the film with its sound, and it can be exported', async () => {
  await withClips(async ({ page, dir, app }) => {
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
    const out = join(dir, '..', 'film.mp4')
    await answerSave(out)(app)
    await page.locator('#export').click()
    await expect.poll(() => existsSync(out), { timeout: 60_000 }).toBe(true)
    await expect(page.locator('#export')).toBeEnabled({ timeout: 60_000 })
    const loud = (from: number) => Number(/max_volume: (-?[\d.]+|-inf)/.exec(spawnSync('ffmpeg', ['-nostdin', '-ss', String(from), '-t', '0.7', '-i', out, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8', timeout: 30_000 }).stderr)?.[1])
    expect([2.1, 3.15, 4.2].map((t) => loud(t) > -30)).toEqual([false, true, false])
  })
})
