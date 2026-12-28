// The Crew on its way (#75), Frame by Frame on its own clock, at 1440 x 900: to hold beside the prototype.
// Usage: node scripts/shot-crew.mjs [outDir]   (default: test-results/crew). Build first. Copies examples/three-scenes.
// Writes: home.png, leave-*.png, fly-*.png, work-*.png (a tap, a clip's end pulled), return-*.png, landed.png,
// crew-{light,coffee,glass}.png, edge.png (tags at the window's edges) and small.png (1000 x 600). Prints the script time.
import { _electron as electron } from '@playwright/test'
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/crew')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), 'kapecut-crew-'))
const userData = mkdtempSync(join(tmpdir(), 'kapecut-crew-user-'))
cpSync(resolve('examples/three-scenes'), dir, { recursive: true })

const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(700) // fonts settle
  const shoot = async (name) => (await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
  const pass = (seconds) =>
    page.evaluate((n) => {
      const took = []
      for (let i = 0; i < n; i++) {
        window.kapecutCrew.frame(1 / 60)
        took.push(window.kapecutCrew.stats().scriptMs)
      }
      return took
    }, Math.round(seconds * 60))
  // Every cursor to a place of its own; the Lane ones to the end of a clip
  const send = (clip) =>
    page.evaluate((clip) => {
      const { send } = window.kapecutCrew
      ;['scenes', 'layout', 'type', 'camera', 'light', 'sound'].forEach((m, i) => send(`timeline-${m}`, { x: 620, y: 720 + i * 24, ...(m !== 'sound' && { clip }) }))
      send('stage-layout', { x: 420, y: 420 })
      send('stage-type', { x: 700, y: 330 })
      send('stage-camera', { x: 880, y: 160 })
      send('stage-light', { x: 90, y: 560 })
      send('code', { x: 1230, y: 200 })
      send('review', { x: 1280, y: 700 })
    }, clip)
  await page.evaluate(() => window.kapecutCrew.hold(true))
  await pass(0.5)
  await shoot('home')
  await send(null)
  const took = []
  let now = 0
  const until = async (t, name) => {
    took.push(...(await pass(t - now)))
    now = t
    await shoot(name)
  }
  for (const [t, name] of [[0.1, 'leave-0.10'], [0.2, 'leave-0.20'], [0.3, 'leave-0.30'], [0.45, 'fly-0.45'], [0.6, 'fly-0.60'], [0.8, 'fly-0.80'], [2.2, 'work-2.20-loose']]) await until(t, name)
  await send('a')
  await page.evaluate(() => ['stage-type', 'code', 'timeline-type'].forEach((id) => window.kapecutCrew.tap(id)))
  for (const [t, name] of [[2.3, 'work-2.30-tap'], [2.6, 'work-2.60-pull'], [2.8, 'work-2.80-pull']]) await until(t, name)
  await page.evaluate(() => window.kapecutCrew.home())
  for (const [t, name] of [[3.1, 'return-3.10'], [3.3, 'return-3.30'], [3.5, 'return-3.50'], [3.6, 'return-3.60'], [3.7, 'return-3.70'], [6, 'landed']]) await until(t, name)
  took.sort((a, b) => a - b)
  console.log(`script a Frame: median ${took[took.length >> 1].toFixed(2)} ms, 99% ${took[Math.floor(took.length * 0.99)].toFixed(2)} ms, most ${took.at(-1).toFixed(2)} ms`)

  await send('b')
  await pass(2.5)
  for (const name of ['light', 'coffee', 'glass', 'dark']) {
    await page.locator(`input[name="theme"][value="${name}"]`).evaluate((el) => el.click())
    await page.waitForTimeout(400)
    await pass(1 / 60)
    if (name !== 'dark') await shoot(`crew-${name}`)
  }
  await page.evaluate(() => ['stage-type', 'code', 'review', 'stage-light'].forEach((id, i) => window.kapecutCrew.send(id, { x: [1439, 1439, 2, 720][i], y: [500, 899, 300, 899][i] })))
  await pass(2.5)
  await shoot('edge')
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.waitForTimeout(400)
  await pass(1.5)
  await shoot('small')
} finally {
  await app.close()
  for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true })
  dropEnv()
}
