// Screenshots of the second screen of a new Project (#115). Usage: npm run build && node scripts/shot-follow.mjs [outDir]   (default: test-results/follow)
// Writes, each in dark and light, at 1280 x 900 and at 1000 x 600 (-min): empty, focus (by keyboard), aim (a file held over a box), copying and making (a video on its way in), refused, one (a
// video in each box), full (three clips, notes), more (a clip on its way in over the others); and study.png (what the button leads to today). The videos are drawn here.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/follow')
mkdirSync(out, { recursive: true })
const dropEnv = readyEnv()
const [dir, src, userData] = ['film', 'src', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-follow-${n}-`)))
const make = (name, size, colours, shape) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `gradients=s=${size}:r=30:d=8:${colours}:speed=0.015`, '-vf', shape, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', join(src, name)], { timeout: 60_000 })
const bars = (a, b) => `drawbox=x=iw*0.12:y=ih*0.62:w=iw*0.34:h=ih*0.38:c=${a}:t=fill,drawbox=x=iw*0.54:y=ih*0.48:w=iw*0.34:h=ih*0.52:c=${b}:t=fill`
make('nice-video.mp4', '540x960', 'c0=0x6b2f1f:c1=0xe0b04a', bars('0xf3e3c8', '0x27443c'))
make('morning-coffee.mp4', '540x960', 'c0=0x27443c:c1=0x5b7253', bars('0xd98c4a', '0xf4ead8'))
make('at-the-counter.mp4', '960x540', 'c0=0x3b2a20:c1=0xd98c4a', bars('0xf4ead8', '0x5b7253'))
make('opening-day.mp4', '540x960', 'c0=0x2f6f6a:c1=0xf4ecd8', bars('0x6b2f1f', '0xe0b04a'))
writeFileSync(join(src, 'price-list.pdf'), '%PDF-1.4 prices')
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('#new').waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: /^Follow a video/ }).click()
  await page.locator('#follow').waitFor()
  const shoot = async (name) => (await page.waitForTimeout(450), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
  const all = async (name) => {
    for (const [size, width, height] of [['-min', 1000, 600], ['', 1280, 900]]) {
      await page.setViewportSize({ width, height })
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
        await shoot(`${name}-${theme}${size}`)
      }
    }
  }
  const box = (id) => page.locator(`[data-box="${id}"]`)
  const add = async (id, button, files) => {
    await app.evaluate(({ dialog }, filePaths) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths })), files.map((f) => join(src, f)))
    await box(id).locator(button).click()
    await page.waitForFunction((id) => document.querySelector(`[data-box="${id}"]:not(.busy)`), id, { timeout: 60_000 })
  }
  // As main tells it: a real copy is over too soon for a picture.
  const progress = (p) => app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('footage:progress', p), p)
  await all('empty')
  await page.keyboard.press('Tab')
  await all('focus')
  await box('footage').evaluate((el) => el.classList.add('aim'))
  await all('aim')
  await box('footage').evaluate((el) => el.classList.remove('aim'))
  await progress({ name: 'nice-video.mp4', at: 1, of: 1, done: 0.37, follow: true })
  await all('copying')
  await progress({ name: 'a-long-name-from-my-phone-2026-12-29.mov', at: 1, of: 1, done: 0.52, making: true, follow: true })
  await all('making')
  await progress(null)
  await add('follow', '.drop', ['price-list.pdf'])
  await all('refused')
  await add('follow', '.drop', ['nice-video.mp4'])
  await add('footage', '.drop', ['morning-coffee.mp4'])
  await all('one')
  await add('footage', '.more', ['at-the-counter.mp4', 'opening-day.mp4'])
  await page.locator('#brief-notes').fill('My shop is Kape Corner. Use brown and cream. We open at 7.')
  await all('full')
  await progress({ name: 'at-the-counter.mov', at: 2, of: 5, done: 0.62, making: true })
  await all('more')
  await progress(null)
  await page.locator('.clips button').nth(1).click()
  await shoot('wide-clip')
  await page.locator('#follow-study').click()
  await page.locator('#own-stills').waitFor({ timeout: 60_000 })
  await shoot('study')
} finally {
  await app.close()
  dropEnv()
  for (const d of [dir, src, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
}
