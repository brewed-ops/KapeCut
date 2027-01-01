import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// A film from many clips (#152, ADR 0045), with the stand-in for the AI.
const COUNT = 14
type On = { page: Page; dir: string; app: ElectronApplication }
async function withClips(...runs: ((on: On) => Promise<unknown>)[]) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-long-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [join(dir, 'footage'), join(dir, '.kapecut'), bin]) mkdirSync(d, { recursive: true })
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  const clips = Array.from({ length: COUNT }, (_, i) => ({ file: `footage/day-${i + 1}.mp4`, voice: null, name: `day-${i + 1}.mp4`, seconds: 6, width: 320, height: 180 }))
  for (const [i, { file }] of clips.entries())
    if (i < 2) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `${i ? 'mandelbrot' : 'testsrc2'}=s=320x180:r=30`, '-t', '6', '-g', '30', '-pix_fmt', 'yuv420p', join(dir, file)], { timeout: 30_000 })
    else copyFileSync(join(dir, clips[i % 2].file), join(dir, file))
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

test('with many clips it says before Start what is looked at, then looks through all of them and has the AI go through them', async () => {
  await withClips(async ({ page, dir }) => {
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('our trip')
    await expect(page.locator('#follow-why')).toHaveText(`KapeCut first looks through all ${COUNT} clips on this computer, in a few minutes. Your AI then gets small pictures from all of them.`)
    for (const [width, height] of [[1000, 600], [1280, 900]]) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('#follow-why')).toBeInViewport({ ratio: 1 })
      await expect(start(page)).toBeInViewport({ ratio: 1 })
      if (process.env.KAPECUT_SHOTS) await page.screenshot({ path: join(process.env.KAPECUT_SHOTS, `before-start-${width}.png`) })
    }
    await start(page).click()
    await expect(page.locator('#run-text')).toContainText('KapeCut is looking through your clips.', { timeout: 15_000 })
    await expect.poll(() => existsSync(join(dir, 'got.json')), { timeout: 60_000 }).toBe(true)
    const moments = readFileSync(join(dir, '.kapecut/film/moments.txt'), 'utf8')
    for (let i = 1; i <= COUNT; i++) expect(moments).toContain(`"footage/day-${i}.mp4"`)
    for (const f of ['go-on.txt', 'end.txt']) writeFileSync(join(dir, f), '')
    await expect(page.locator('#run-text')).toHaveText('Your film is ready. Watch it once before you post it.', { timeout: 30_000 })
  })
})
