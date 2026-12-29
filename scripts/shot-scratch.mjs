// Screenshots of From scratch (#119). Usage: npm run build && node scripts/shot-scratch.mjs [outDir]   (default: test-results/scratch)
// Writes, each in dark and light, at 1280 x 900 and at 1000 x 600 (-min): empty, tap (by keyboard), filled, look (a Template picked), clips (one of each kind of file, and one on its way in), refused (a file it cannot take);
// then making and film (after Start: before the first Scene and with it), stopped, and ready. The Agent is the stand-in; no account is used.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { ownFiles } from './own-files.mjs'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/scratch')
mkdirSync(out, { recursive: true })
const dropEnv = readyEnv()
const [dir, src, userData, bin] = ['film', 'src', 'user', 'bin'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-scratch-${n}-`)))
const standIn = resolve('src/main/stand-in-agent.mjs')
if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${standIn}" %*\r\n`)
else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${standIn}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
const clip = join(src, 'morning-coffee.mp4')
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'gradients=s=540x960:r=30:d=8:c0=0x27443c:c1=0xd98c4a:speed=0.015', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', clip], { timeout: 60_000 })
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir, PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film' } })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('#new').waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: /^From scratch/ }).click()
  await page.locator('#follow').waitFor()
  const all = async (name) => {
    for (const [size, width, height] of [['-min', 1000, 600], ['', 1280, 900]]) {
      await page.setViewportSize({ width, height })
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
        await page.waitForTimeout(700)
        await page.screenshot({ path: join(out, `${name}-${theme}${size}.png`) })
      }
    }
    console.log(name)
  }
  await all('empty')
  await page.keyboard.press('Tab')
  await all('focus')
  await page.keyboard.press('Enter')
  await all('tap')
  await page.locator('#brief-notes').fill('Our coffee shop opens on Saturday at 7. First 50 cups are free.')
  await all('filled')
  await page.locator('#look-pick').click()
  await page.locator('#pick-use:enabled').click()
  await page.locator('.look img').waitFor()
  await all('look')
  await app.evaluate(({ dialog }, files) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files })), [clip, ...ownFiles(src)])
  await page.locator('[data-box="footage"] .drop').click()
  await page.locator('[data-box="footage"].has:not(.busy)').waitFor({ timeout: 60_000 })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('footage:progress', { name: 'opening-day.mov', at: 1, of: 2, done: 0.4 }))
  await all('clips')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('footage:progress', null))
  writeFileSync(join(src, 'price-list.pdf'), 'not a picture')
  await app.evaluate(({ dialog }, files) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files })), [join(src, 'price-list.pdf')])
  await page.locator('[data-box="footage"] .act').click()
  await page.locator('[data-box="footage"] .says:not(:empty)').waitFor()
  await all('refused')
  await page.locator('#scratch-start').click()
  await page.locator('#run-stop').waitFor({ timeout: 30_000 })
  await page.locator('#run-did:not(:empty)').waitFor()
  await all('making')
  await page.locator('#run-stop').click()
  await page.locator('#run-next .primary').waitFor()
  await all('stopped')
  await page.locator('#run-next .primary').click()
  await page.locator('#run-stop').waitFor()
  writeFileSync(join(dir, 'go-on.txt'), '')
  await page.locator('#strips > *').first().waitFor({ timeout: 30_000 })
  await all('film')
  writeFileSync(join(dir, 'end.txt'), '')
  await page.locator('#run-shut').waitFor()
  await all('ready')
} finally {
  await app.close()
  dropEnv()
  for (const d of [dir, src, userData, bin]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
}
