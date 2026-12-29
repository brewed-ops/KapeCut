// Makes a Template's clip.mp4 and still.jpg (ADR 0011) from its own example Scenes: the built app opens the Template folder
// as a Project and exports it, then ffmpeg makes the export small enough for a wall of them. So the style screen shows
// exactly what the Agent gets. Run it again after any change to the examples.
// Usage: npm run template:clip -- <template folder> [still at, seconds]   (default: the middle of the film)
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const [folder, at] = process.argv.slice(2)
if (!folder) {
  console.error('Usage: npm run template:clip -- <template folder> [still at, seconds]')
  process.exit(2)
}
const dir = resolve(folder)
const dropEnv = readyEnv()
const work = mkdtempSync(join(tmpdir(), 'kapecut-clip-'))
const film = join(work, 'film.mp4')
cpSync(dir, join(work, 'project'), { recursive: true }) // the app never touches the Template itself
const app = await electron.launch({ args: ['.', `--user-data-dir=${join(work, 'user')}`], env: { ...process.env, KAPECUT_PROJECT: join(work, 'project') } })
try {
  await app.evaluate(({ dialog }, filePath) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath })), film)
  const page = await app.firstWindow()
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await page.locator('#resolution').selectOption('1080p')
  await page.locator('#export').click()
  await page.locator('#export-status.done').waitFor({ timeout: 300_000 })
} finally {
  await app.close()
}
try {
  const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 120_000 })
  // 540 on the short side: sharp at 2x on a tile. A keyframe at the start is all a loop needs.
  const small = "scale='if(gt(iw,ih),-2,540)':'if(gt(iw,ih),540,-2)'"
  ffmpeg('-i', film, '-an', '-vf', small, '-c:v', 'libx264', '-crf', '27', '-preset', 'veryslow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(dir, 'clip.mp4'))
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(dir, 'clip.mp4')], { encoding: 'utf8', timeout: 30_000 }))
  ffmpeg('-ss', String(at ?? seconds / 2), '-i', join(dir, 'clip.mp4'), '-frames:v', '1', '-q:v', '3', join(dir, 'still.jpg'))
  for (const f of ['clip.mp4', 'still.jpg']) console.log(`${join(dir, f)}  ${Math.round(statSync(join(dir, f)).size / 1024)} KB`)
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
