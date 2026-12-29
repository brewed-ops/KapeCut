// The whole editor on a long and busy film (scripts/busy-film.mjs, #108), in the wide and the 9:16 window, at three sizes and in every theme.
// Usage: node scripts/shot-busy.mjs [outDir]   (default: test-results/busy). Build first.
// Writes {wide,tall}-{1000,1440,1920}-{dark,light,coffee,glass}.png: a Part with points is picked and an Agent's save has just taken a hand
// edit, so the line over the Lanes shows; and {wide,tall}-1440-drag.png, a Part in hand with its readout.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { busyFilm } from './busy-film.mjs'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/busy')
mkdirSync(out, { recursive: true })
try {
  for (const [shape, w, h] of [['wide', 1920, 1080], ['tall', 1080, 1920]]) {
    const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-busy-${n}-`)))
    busyFilm(dir, { w, h })
    const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
    try {
      const page = await app.firstWindow()
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.locator('#export:enabled').waitFor({ timeout: 60_000 })
      await page.locator('#lanes .lane > svg').first().waitFor()
      const shoot = async (name) => (await page.waitForTimeout(250), await page.screenshot({ path: join(out, `${name}.png`) }))
      const seek = (t) => page.locator('#scrub').evaluate((el, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
      for (let i = 0; i < 3; i++) await page.locator('#zoom-in').click()
      const clip = page.locator('#part-lanes button.edited', { hasText: 'layout 1' }).first()
      const b = await clip.boundingBox()
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
      await page.mouse.down()
      // A screenshot takes the pointer from the page, which would end the drag before it is drawn.
      await page.evaluate(() => window.addEventListener('lostpointercapture', (e) => e.stopImmediatePropagation(), { capture: true, once: true }))
      await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 5 })
      await shoot(`${shape}-1440-drag`)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await clip.click()
      await seek(0.7)
      const project = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
      delete project.scenes[2].speed
      project.audio[3].fadeIn = 2
      writeFileSync(join(dir, 'project.json'), JSON.stringify(project))
      await page.locator('#hand-lost').waitFor({ state: 'visible', timeout: 10_000 })
      for (const [width, height] of [[1000, 600], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        for (const theme of ['dark', 'light', 'coffee', 'glass']) {
          await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
          await shoot(`${shape}-${width}-${theme}`)
        }
      }
    } finally {
      await app.close()
      for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
    }
  }
  console.log(out)
} finally {
  dropEnv()
}
