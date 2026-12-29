// Screenshots of the first screen of a new Project (#113) and of the editor it opens.
// Usage: npm run build && node scripts/shot-new-project.mjs [outDir]   (default: test-results/new-project)
// Writes: none.png (no Project open), tall, two, wide, square, tall-focus, each theme's tall and wide, the same at 1000 x 600 (-min),
// and set-up-{tall,wide}{,-min}.png.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/new-project')
mkdirSync(out, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'kapecut-shot-'))
const dropEnv = readyEnv()
const SIZES = [['', { width: 1280, height: 900 }], ['-min', { width: 1000, height: 600 }]]
const session = async (project, body) => {
  if (project) mkdirSync(join(work, project))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${join(work, `user-${project}`)}`], env: { ...process.env, KAPECUT_PROJECT: project && join(work, project) } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize(SIZES[0][1])
    await body(page)
  } finally {
    await app.close()
  }
}
const shoot = async (page, name) => {
  await page.waitForTimeout(1300) // the frame's spring, and the first words of its film
  await page.screenshot({ path: join(out, `${name}.png`) })
  console.log(join(out, `${name}.png`))
}
const place = (page, name) => page.locator('#new-platforms').getByRole('button', { name, exact: true })
const theme = (page, name) => page.evaluate((name) => (document.documentElement.dataset.theme = name), name)
try {
  await session('', async (page) => {
    await page.locator('#stage .error').waitFor({ timeout: 30_000 })
    await shoot(page, 'none')
  })
  await session('My first video', async (page) => {
    await page.locator('#new').waitFor({ timeout: 30_000 })
    for (const [size, box] of SIZES) {
      await page.setViewportSize(box)
      await place(page, 'YouTube').click()
      await place(page, 'TikTok').click()
      await shoot(page, `tall${size}`)
      await place(page, 'Instagram Reels').click()
      await shoot(page, `two${size}`)
      await place(page, 'YouTube').click()
      await shoot(page, `wide${size}`)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await page.keyboard.press('ArrowRight')
      await shoot(page, `square${size}`)
      await page.keyboard.press('Tab')
      await shoot(page, `focus${size}`)
      for (const name of ['light', 'coffee']) {
        await theme(page, name)
        await place(page, 'TikTok').click()
        await shoot(page, `${name}${size}`)
      }
      await theme(page, 'dark')
    }
  })
  for (const [name, platform] of [['tall', 'TikTok'], ['wide', 'YouTube']])
    await session(name, async (page) => {
      await page.locator('#new').waitFor({ timeout: 30_000 })
      if (name === 'wide') await place(page, platform).click()
      await page.locator("#new [data-way='agent']").click()
      for (const [size, box] of SIZES) {
        await page.setViewportSize(box)
        await shoot(page, `set-up-${name}${size}`)
      }
      await page.setViewportSize(SIZES[0][1])
      await theme(page, 'light')
      await shoot(page, `set-up-${name}-light`)
    })
} finally {
  dropEnv()
  rmSync(work, { recursive: true, force: true, maxRetries: 10 })
}
