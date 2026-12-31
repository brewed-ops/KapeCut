// How smoothly a film plays: npm run measure:play -- <project folder> [now]
// A line per Scene: how many of the film's Frames a second got a picture on the Stage, and the longest time without a new one. It waits until the film is drawn ahead (ADR 0025); `now` presses
// Play a second after opening. Works on a copy. Exits 1 when a Scene is under ENOUGH, 2 when it could not measure. KAPECUT_EXE measures a packaged app.
// Nothing else heavy should run beside it.
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch.mjs'

const ENOUGH = 0.93 // of the film's fps: 28 of 30
const [from, when] = process.argv.slice(2)
if (!from) {
  console.error('Usage: npm run measure:play -- <project folder> [now]')
  process.exit(2)
}
const work = mkdtempSync(join(tmpdir(), 'kapecut-play-'))
const dir = join(work, 'project')
cpSync(from, dir, { recursive: true })
const exe = process.env.KAPECUT_EXE
const user = join(work, 'user')
if (exe) {
  // It takes neither from the environment (src/main/switches.ts)
  mkdirSync(user)
  writeFileSync(join(user, 'recent-projects.json'), JSON.stringify([dir]))
  writeFileSync(join(user, 'settings.json'), JSON.stringify({ version: 2, guideSeen: true }))
  writeFileSync(join(user, 'updates.json'), JSON.stringify({ used: '99.0.0' })) // no What's new over the film
}
const app = await launch(dir, { userData: user, exe })
try {
  const page = await app.firstWindow()
  if (exe) await page.locator('#home-films .film .open').first().click() // KapeCut opens on Home
  await page.locator('#export:enabled').waitFor({ timeout: 40_000 })
  const opened = Date.now()
  const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  await page.waitForTimeout(1000)
  if (when !== 'now') while ((await windows()) > 1 && Date.now() - opened < 300_000) await page.waitForTimeout(100)
  const ahead = (Date.now() - opened) / 1000
  const { fps, scenes } = await page.evaluate(async () => {
    const all = {}
    let last
    let frame
    const no = document.getElementById('frame-no')
    const over = document.getElementById('stage-join')
    // Play draws as often as the screen shows, so more than once a Frame: only its first picture counts.
    const drew = (file) => {
      if (no.textContent === frame) return
      frame = no.textContent
      const now = performance.now()
      const scene = (all[file] ??= [])
      if (last !== undefined) scene.push([now - last, frame])
      last = now
    }
    // What Play shows: a picture on the Stage's own canvas, or a Frame the Scene's page draws itself.
    const stage = over.getContext('2d')
    const own = stage.drawImage
    stage.drawImage = function (...a) {
      own.apply(this, a)
      drew(document.getElementById('scene-name').textContent)
    }
    const fps = Number(/(\d+) fps/.exec(document.body.textContent)[1])
    let was = ''
    for (const f of document.querySelectorAll('iframe[data-scene]')) {
      const w = f.contentWindow
      const real = w.renderAt
      w.renderAt = (t) => {
        const out = real(t)
        const key = `${f.dataset.scene} ${Math.floor(t * fps + 1e-6)}`
        if (key !== was && over.hidden) drew(f.dataset.scene) // under a mixed picture it is only a part of one
        was = key
        return out
      }
    }
    const play = document.getElementById('play')
    play.click()
    await new Promise((r) => setTimeout(r, 500))
    for (const from = performance.now(); play.classList.contains('playing') && performance.now() - from < 120_000; ) await new Promise((r) => setTimeout(r, 50))
    return { fps, scenes: Object.entries(all) }
  })
  let slow = 0
  for (const [file, all] of scenes) {
    const gaps = all.map(([ms]) => ms)
    const [, longest] = all.reduce((a, b) => (b[0] > a[0] ? b : a), [0, ''])
    if (gaps.length < 5) continue // a Scene of a few Frames says nothing
    const rate = (1000 * gaps.length) / gaps.reduce((a, b) => a + b, 0)
    if (rate < fps * ENOUGH) slow++
    console.log(`${rate < fps * ENOUGH ? 'SLOW' : 'ok  '} ${file}: ${rate.toFixed(1)} of ${fps} pictures a second, at most ${Math.round(Math.max(...gaps))} ms without one (${longest})`)
  }
  if (!scenes.length) throw new Error('It did not play')
  if (when !== 'now') console.log(`drawn ahead ${ahead.toFixed(0)} s after opening`)
  process.exitCode = slow ? 1 : 0
} catch (e) {
  console.error(e.message)
  process.exitCode = 2
} finally {
  await app.close()
}
