// Screenshots of the study of a video to follow (#117), with the stand-in Agent: no account is used. Usage: npm run build && node scripts/shot-study.mjs [outDir] [film]   (default: test-results/study, every film)
// Writes, each in dark and light, at 1280 x 900 and at 1000 x 600 (-min): measuring, first (the AI is about to look), half, stopped, used-up, unsure (a moment nobody is sure of), done, json; and cuts (60 of them), long (what the
// Follow screen says of a long video). The videos are drawn here.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/study')
mkdirSync(out, { recursive: true })
const dropEnv = readyEnv()
const root = mkdtempSync(join(tmpdir(), 'kapecut-study-shots-'))
const [bin, says, src] = ['bin', 'says', 'src'].map((n) => (mkdirSync(join(root, n)), join(root, n)))
const standIn = resolve('src/main/stand-in-agent.mjs')
if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${standIn}" %*\r\n`)
else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${standIn}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))

const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
const block = (c, x, y, w, h) => `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:c=${c}:t=fill`
const shot = (ground, seconds, ...boxes) => ['-f', 'lavfi', '-i', `color=${ground}:s=540x960:r=30:d=${seconds},${boxes.join(',')}`]
ff(
  ...shot('0x6b2f1f', 1.8, block('0x27443c', 0, 640, 540, 320), block('0xf3e3c8', 150, 420, 230, 220), block('0xe0b04a', 150, 420, 230, 40), block('0xf3e3c8', "'110+min(t*600,20)'", 160, 320, 80)),
  ...shot('0x27443c', 2, block('0xf3e3c8', 255, 0, 30, 440), block('0xe0b04a', 150, 380, 240, 240), block('0xf3e3c8', 170, "'max(700,900-t*600)'", 200, 60)),
  ...shot('0xf3e3c8', 2, block('0x6b2f1f', 0, "'max(300,960-t*1500)'", 180, 660), block('0xe0b04a', 180, "'max(450,1100-t*1500)'", 180, 510), block('0x27443c', 360, "'max(540,1300-t*1500)'", 180, 420)),
  ...shot('0xe0b04a', 2.2, block('0x12100e', 120, "'min(180,-100+t*900)'", 300, 60), block('0xf3e3c8', 180, 520, 180, 160)),
  '-f', 'lavfi', '-i', "aevalsrc='0.6*sin(900*t)*(exp(-30*mod(t,1.8))*lt(t,3.6)+exp(-30*abs(t-3.8))*gt(t,3.8)+exp(-30*abs(t-5.8))*gt(t,5.8))':s=48000:d=8",
  '-filter_complex', '[0][1][2][3]concat=n=4[v]', '-map', '[v]', '-map', '4', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(src, 'nice.mp4'),
)
ff('-f', 'lavfi', '-i', 'testsrc2=s=960x540:r=30:d=30', '-vf', "hue=h='floor(t*2)*97':s=2,crop=iw/2:ih/2:'mod(floor(t*2)*131,iw/2)':'mod(floor(t*2)*77,ih/2)'", '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', join(src, 'cuts.mp4'))
ff('-f', 'lavfi', '-i', 'color=0x27443c:s=180x320:r=10:d=400', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(src, 'long.mp4'))
const say = (shot, camera, type, happens) => ({ shot: { label: shot, says: '' }, camera: { move: 'unsure', label: camera, says: '' }, type: { label: type, says: '' }, happens })
const words = {
  1: say('Close up of a cup', 'Still', 'Slides in', 'Close up of a cup on a dark table. The camera stands still. A short, heavy headline slides in from the left and settles above it.'),
  2: say('Pour from above', 'Still', 'Slides up', 'Quick cut to a pour, seen from above. One big word slides up under it, on the hit.'),
  3: say('Three colour blocks', 'Still', 'No text', 'Three blocks of colour rise one after another, from left to right, each a little lower than the one before.'),
  4: say('End card', 'Still', 'Drops in', 'An end card. A line of heavy words drops in from the top and holds until the end.'),
}
const how = (text) => writeFileSync(join(says, 'how.txt'), text)
const go = (n) => writeFileSync(join(says, `go-${n}.txt`), '')

const only = process.argv[3] // nice, unsure, cuts or long
async function film(name, run, as = name.replace('.mp4', '')) {
  if (only && only !== as) return
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(root, `${n}-`)))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, PATH: bin + delimiter + process.env.PATH, STAND_IN: 'study', STAND_IN_DIR: says, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.getByRole('button', { name: /^Follow a video/ }).click({ timeout: 30_000 })
    await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })), join(src, name))
    await page.locator('[data-box="follow"] .drop').click()
    await page.waitForFunction(() => document.querySelector('[data-box="follow"].has:not(.busy)'), null, { timeout: 60_000 })
    const all = async (name) => {
      for (const [size, width, height] of [['-min', 1000, 600], ['', 1280, 900]]) {
        await page.setViewportSize({ width, height })
        for (const theme of ['light', 'dark']) {
          await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
          await page.waitForTimeout(900)
          await page.screenshot({ path: join(out, `${name}-${theme}${size}.png`) })
        }
      }
      console.log(join(out, `${name}-*.png`))
    }
    await run({ page, app, all, study: () => page.getByRole('button', { name: 'Study the video' }).click(), rows: (n) => page.waitForFunction((n) => document.querySelectorAll('#study li').length === n, n, { timeout: 60_000 }), button: (name) => page.locator('#study .study-acts').getByRole('button', { name }).click({ timeout: 10_000 }) })
  } finally {
    await app.close()
  }
}
try {
  await film('nice.mp4', async ({ page, app, all, study, rows, button }) => {
    writeFileSync(join(says, 'words.json'), JSON.stringify(words))
    writeFileSync(join(says, 'wait.txt'), '')
    await study()
    await page.waitForFunction(() => document.querySelector('#study-says')?.textContent.startsWith('Describing'), null, { timeout: 60_000 })
    // As main tells it: the real one is over too soon for a picture.
    const news = (more) => app.evaluate(({ BrowserWindow }, more) => BrowserWindow.getAllWindows()[0].webContents.send('study:news', { at: 'measuring', working: true, agent: 'claude', since: Date.now(), frames: null, seconds: 8, of: 0, looking: null, teardown: null, end: null, wrong: '', ...more }), more)
    await news({})
    await news({ frames: { done: 141, of: 240 } })
    await all('measuring')
    await news({ at: 'describing', of: 4, frames: { done: 240, of: 240 } })
    await all('first')
    for (const n of [1, 2]) go(n)
    await rows(2)
    await all('half')
    await button('Stop')
    await page.locator('#study .study-acts').getByRole('button', { name: 'Go on' }).waitFor()
    await all('stopped')
    how('used-up')
    for (const n of [3, 4]) go(n)
    await button('Go on')
    await page.locator('#study .study-acts').getByRole('button', { name: 'Use another AI' }).waitFor({ timeout: 20_000 })
    await all('used-up')
    how('ok')
    await button('Go on')
    await page.locator('#study .study-acts').getByRole('button', { name: 'Start' }).waitFor({ timeout: 60_000 })
    await all('done')
    await page.getByRole('button', { name: 'JSON', exact: true }).click()
    await all('json')
  })
  rmSync(join(says, 'wait.txt'), { force: true })
  rmSync(join(says, 'words.json'), { force: true })
  how('wrong')
  await film('nice.mp4', async ({ page, all, study }) => {
    await study()
    await page.locator('#study .study-acts').getByRole('button', { name: 'Start' }).waitFor({ timeout: 60_000 })
    await all('unsure')
  }, 'unsure')
  how('ok')
  await film('cuts.mp4', async ({ page, all, study }) => {
    await study()
    await page.locator('#study .study-acts').getByRole('button', { name: 'Start' }).waitFor({ timeout: 90_000 })
    await all('cuts')
  })
  await film('long.mp4', ({ all }) => all('long'))
} finally {
  dropEnv()
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
}
