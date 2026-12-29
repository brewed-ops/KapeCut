// How smoothly the Crew carries out a save (#118): 12 Scenes with 60 Parts, a hidden window. Under a minute.
// Usage: node scripts/measure-crew.mjs   Build first.
// Prints for each: Frames a second, the time between two Frames (middle, 95th of 100, longest), the Crew's own script time, the longest
// task, and how many Frames the Crew drew: none while nobody works and the window is not in front.
import { _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-crew-${n}-`)))
const LANES = ['layout', 'type', 'camera', 'light', 'layout']
const scene = (n, by = 0) => `<!doctype html><canvas id="c" width="1920" height="1080"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 3
window.PARTS = ${JSON.stringify(LANES.map((lane, i) => ({ lane, label: `${lane} ${n}.${i}`, from: 0.2 * i + by, to: 0.2 * i + by + 1.6, ...(lane === 'light' && { color: '#d98e2b' }) })))}
window.renderAt = (t) => { g.fillStyle = 'hsl(${n * 30} 50% 40%)'; g.fillRect(0, 0, 1920, 1080); g.fillStyle = 'white'; g.fillRect(200 + 300 * t, 400, 300, 300) }
</script>`
const files = Array.from({ length: 12 }, (_, i) => `scene-${i + 1}.html`)
const film = (scenes) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Crew', size: { w: 1920, h: 1080 }, fps: 30, scenes }))
files.forEach((f, i) => writeFileSync(join(dir, f), scene(i + 1)))
film(files)
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir, KAPECUT_HIDDEN: '1' } })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 60_000 })
  await wait(1500)
  console.log(`${await page.locator('#part-lanes button').count()} Parts`)
  await page.evaluate(() => {
    window.meter = { gaps: [], script: [], tasks: [], on: false }
    new PerformanceObserver((l) => window.meter.on && window.meter.tasks.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask' })
    let [last, drawn] = [0, 0]
    const tick = (t) => {
      const { frames, scriptMs } = window.kapecutCrew.stats()
      if (window.meter.on && last) (window.meter.gaps.push(t - last), frames !== drawn && window.meter.script.push(scriptMs))
      ;[last, drawn] = [t, frames]
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  let n = 0
  const news = (e) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].webContents.send('agent:news', e), { run: 1, n: n++, at: Date.now(), agent: 'claude', ...e })
  const shown = () => page.waitForFunction(() => document.querySelector('.crew-show'), null, { timeout: 10_000 })
  const over = () => page.waitForFunction(() => !document.querySelector('.crew-show'), null, { timeout: 15_000 })
  const measure = async (name, before, during) => {
    await before()
    await page.evaluate(() => Object.assign(window.meter, { gaps: [], script: [], tasks: [], on: true }))
    await during()
    const { gaps, script, tasks } = await page.evaluate(() => ((window.meter.on = false), window.meter))
    const sorted = (list) => [...list].sort((a, b) => a - b)
    const of = (list, k) => (sorted(list)[Math.min(list.length - 1, Math.floor(list.length * k))] ?? 0).toFixed(1)
    const all = gaps.reduce((a, b) => a + b, 0)
    console.log(`${name}: ${((1000 * gaps.length) / all).toFixed(1)} fps, Frame ${of(gaps, 0.5)} / ${of(gaps, 0.95)} / ${of(gaps, 1)} ms, over 25 ms ${gaps.filter((g) => g > 25).length} of ${gaps.length}, Crew ${of(script, 0.5)} / ${of(script, 0.95)} / ${of(script, 1)} ms in ${script.length} Frames, longest task ${of(tasks, 1)} ms`)
  }
  await measure('nobody works', () => wait(500), () => wait(4000))
  await measure('at work', () => news({ kind: 'started' }), () => wait(4000))
  await measure('a Scene to the front, all 60 move', async () => (film([files[11], ...files.slice(0, 11)]), await shown()), over)
  await measure('six by hand, the rest together', async () => (files.forEach((f, i) => i < 8 && writeFileSync(join(dir, f), scene(i + 1, 0.4))), await shown()), over)
  await news({ kind: 'begins', what: 'writes', file: 'scene-13.html' })
  const page13 = scene(13) + '\n// '.concat('a long page, '.repeat(6)).repeat(300)
  await measure('a page is written, 500 letters a second and more', () => wait(300), async () => {
    for (let i = 0; i < page13.length; i += Math.ceil(page13.length / 50)) (await news({ kind: 'types', file: 'scene-13.html', text: page13.slice(i, i + Math.ceil(page13.length / 50)) }), await wait(80))
  })
  await measure('a new Scene is gone through', async () => {
    writeFileSync(join(dir, 'scene-13.html'), page13)
    await news({ kind: 'does', what: 'writes', file: 'scene-13.html' })
    film([files[11], ...files.slice(0, 11), 'scene-13.html'])
    await shown()
  }, over)
  await news({ kind: 'done' })
  await measure('nobody works again', () => wait(12_000), () => wait(3000))
} finally {
  await app.close()
  dropEnv?.()
  for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
}
