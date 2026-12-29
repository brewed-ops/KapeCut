// Screenshots of the user's own reference (#84): its entry on the style screen and in the Templates tab, and each state of
// its dialog. Build first. Usage: node scripts/shot-reference.mjs [outDir]   (default: test-results/reference)
// Writes: entry, empty, wrong, working, stills, picture, sample, unfinished, used, tab, tab-ready, and stills and sample in
// the smallest window (-min) and in {light,coffee,glass}.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/reference')
mkdirSync(out, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'kapecut-shot-'))
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
const [video, long, photo, wrong] = ['video.mp4', 'long.mp4', 'photo.jpg', 'my-film.mp4'].map((f) => join(work, f))
cpSync('src/e2e/fixtures/templates/stand-in/clip.mp4', video)
ff('-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=60:d=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(work, 'part.mp4'))
ff('-stream_loop', '200', '-i', join(work, 'part.mp4'), '-c', 'copy', long)
cpSync('src/e2e/fixtures/templates/stand-in/still.jpg', photo)
writeFileSync(wrong, 'text')
const dropEnv = readyEnv()

const session = async (name, film, body) => {
  const project = join(work, name)
  mkdirSync(project)
  if (film) {
    cpSync('src/e2e/fixtures/templates/stand-in', join(project, 'style'), { recursive: true })
    writeFileSync(join(project, 'scene-1.html'), readFileSync('src/e2e/fixtures/templates/stand-in/examples/scene-1.html', 'utf8').replace('../motion.js', 'style/motion.js'))
    writeFileSync(join(project, 'project.json'), JSON.stringify({ name, size: { w: 1080, h: 1920 }, fps: 30, scenes: ['scene-1.html'] }))
  }
  const app = await electron.launch({ args: ['.', `--user-data-dir=${join(work, 'user')}`], env: { ...process.env, KAPECUT_PROJECT: project } })
  try {
    // Nothing goes to the machine's own trash.
    await app.evaluate(({ shell }, bin) => void (shell.trashItem = async (path) => process.getBuiltinModule('node:fs').renameSync(path, `${bin}-${Date.now()}`)), join(work, 'bin'))
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    const shoot = async (name) => (await page.waitForTimeout(500), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
    const all = async (name) => {
      await shoot(name)
      await page.setViewportSize({ width: 1000, height: 600 })
      await shoot(`${name}-min`)
      await page.setViewportSize({ width: 1440, height: 900 })
      for (const theme of ['light', 'coffee', 'glass']) (await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme), await shoot(`${name}-${theme}`))
      await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    }
    const answer = (file) => app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })), file)
    const state = (text) => page.locator('#own-title', { hasText: text }).waitFor({ timeout: 30_000 })
    await body({ page, project, shoot, all, answer, state })
  } finally {
    await app.close()
  }
}
const draft = (project) => cpSync('src/e2e/fixtures/templates/stand-in', join(project, '.kapecut/reference/style'), { recursive: true })
try {
  await session('own', false, async ({ page, project, shoot, all, answer, state }) => {
    await page.locator("#new [data-way='scratch']").click({ timeout: 30_000 }) // past the first screen of a new Project
    await page.locator('#look-pick').click()
    await page.locator('#pick video.on').first().waitFor({ timeout: 30_000 })
    await shoot('entry')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('entry-min')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#pick .own-entry').click()
    await shoot('empty')
    await answer(wrong)
    await page.locator('#own-main').click()
    await page.locator('#own-status:not(:empty)').waitFor()
    await shoot('wrong')
    await answer(long)
    await page.locator('#own-main').click()
    await shoot('working')
    await page.locator('#own-close').click()
    await state('Use a look')
    await answer(photo)
    await page.locator('#own-main').click()
    await state('The picture is ready')
    await shoot('picture')
    await answer(video)
    await page.locator('#own-other').click()
    await state('stills, ready')
    await all('stills')
    draft(project)
    await page.locator('#own-sample iframe').waitFor()
    await page.waitForTimeout(1500)
    await all('sample')
    const guide = join(project, '.kapecut/reference/style/style.md')
    renameSync(guide, `${guide}.x`)
    await page.locator('#own-status', { hasText: 'Not whole' }).waitFor()
    await shoot('unfinished')
    renameSync(`${guide}.x`, guide)
    await page.locator('#own-main:enabled').waitFor()
    await page.locator('#own-main').click()
    await state('This is the Style now')
    await shoot('used')
  })
  await session('film', true, async ({ page, shoot, project, answer, state }) => {
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.getByRole('tab', { name: 'Templates' }).click()
    await shoot('tab')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('tab-min')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#templates .own-entry').click()
    await answer(photo)
    await page.locator('#own-main').click()
    await state('The picture is ready')
    await page.locator('#own-close').click()
    draft(project)
    await page.locator('#templates .own-entry.ready').waitFor()
    await shoot('tab-ready')
  })
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
