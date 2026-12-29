// How smoothly the Timeline works on a long and busy film (#108): 40 Strips, 12 sounds, 300 Parts (scripts/busy-film.mjs).
// Usage: node scripts/measure-timeline.mjs [only]   Build first. only: a word of the name of the things to measure.
// The window is on screen, as a hidden one draws at its own pace, but takes neither focus nor the mouse. Under a minute.
// Prints for each: the time between two drawn pictures (middle, 95th of 100, longest), the share of them over 25 ms, and the longest task.
import { _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { busyFilm } from './busy-film.mjs'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-measure-${n}-`)))
console.log(busyFilm(dir))
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  const from = Date.now()
  await page.locator('#export:enabled').waitFor({ timeout: 60_000 })
  console.log(`opened in ${((Date.now() - from) / 1000).toFixed(1)} s`)
  await app.evaluate(({ BrowserWindow }) => {
    const [win] = BrowserWindow.getAllWindows()
    win.setBounds({ width: 1440, height: 900 })
    win.setOpacity(1)
    win.showInactive()
  })
  await page.locator('#lanes .lane > svg').first().waitFor()
  await wait(1500)
  await page.evaluate(() => {
    window.meter = { gaps: [], tasks: [], on: false }
    new PerformanceObserver((l) => window.meter.on && window.meter.tasks.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask' })
    let last = 0
    const tick = (t) => (window.meter.on && last && window.meter.gaps.push(t - last), (last = t), requestAnimationFrame(tick))
    requestAnimationFrame(tick)
  })
  const only = process.argv[2]
  const measure = async (name, run) => {
    if (only && !name.includes(only)) return
    await page.evaluate(() => Object.assign(window.meter, { gaps: [], tasks: [], on: true }))
    await run()
    const { gaps, tasks } = await page.evaluate(() => ((window.meter.on = false), window.meter))
    gaps.sort((a, b) => a - b)
    const at = (p) => (gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] ?? 0).toFixed(0).padStart(4)
    console.log(`${name.padEnd(34)} ${at(0.5)} ${at(0.95)} ${at(1)} ms   over 25 ms: ${((100 * gaps.filter((g) => g > 25).length) / gaps.length).toFixed(0).padStart(3)}%   longest task ${Math.max(0, ...tasks).toFixed(0)} ms`)
    await wait(300)
  }
  const box = async (sel, n = 0) => {
    const el = page.locator(sel).nth(n)
    await el.scrollIntoViewIfNeeded()
    return el.boundingBox()
  }
  /** Presses at a point and moves to and fro by up to `by` px for `ms`. */
  const drag = async (x, y, by, { ms = 2500, key, cancel = true, shows } = {}) => {
    await page.mouse.move(x, y)
    if (key) await page.keyboard.down(key)
    await page.mouse.down()
    const began = Date.now()
    while (Date.now() - began < ms) {
      await page.mouse.move(x + by * Math.sin((Date.now() - began) / 400), y)
      await wait(8)
    }
    const under = !shows || (await page.locator(shows).count()) > 0
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
    if (!under) throw new Error(`Nothing was dragged: no ${shows}. ${await page.locator('#files-status').textContent()} ${await page.locator('#part-note').textContent()}`)
    if (key) await page.keyboard.up(key)
  }
  const seek = (t) => page.locator('#scrub').evaluate((el, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
  console.log(`${'gap between pictures'.padEnd(34)}  mid  95%  max`)
  await measure('nothing', () => wait(1000))
  for (const zoom of ['whole film', 'zoomed in']) {
    if (zoom === 'zoomed in') {
      await seek(30)
      for (let i = 0; i < 3; i++) await page.locator('#zoom-in').click()
      await wait(400)
    }
    const view = await page.locator('#tl-scroll').boundingBox()
    /** One of these that is in view, near the middle. */
    const seen = async (sel, least) => {
      const at = await page.locator(sel).evaluateAll((els, { view, least }) => els.findIndex((el) => { const r = el.getBoundingClientRect(); return r.left > view.x + view.width * 0.35 && r.width >= least && r.right < view.x + view.width - 40 }), { view, least })
      if (at < 0) throw new Error(`None of ${sel} is in view and ${least} px wide`)
      return box(sel, at)
    }
    /** The piece in view of the first one that has 80 px there: a sound is often longer than the view. Its Lane is scrolled to. */
    const inside = async (sel) => {
      const got = await page.locator(sel).evaluateAll((els, view) => {
        const spot = (el) => { const r = el.getBoundingClientRect(), x = Math.max(r.left, view.x + 90); return { x, y: r.top, width: Math.min(r.right, view.x + view.width - 20) - x, height: r.height } }
        const el = els.find((el) => spot(el).width >= 80)
        if (!el) return
        document.getElementById('tl-scroll').scrollTop += spot(el).y - (view.y + view.height / 2)
        return spot(el)
      }, view)
      if (!got) throw new Error(`None of ${sel} is in view`)
      return got
    }
    let b = await seen('#part-lanes button.editable:not(:has(.point))', 8) // a press on a point would take the point
    await measure(`${zoom}: drag a Part`, () => drag(b.x + b.width / 2, b.y + b.height / 2, 60, { shows: '#tl-track[data-part-drag]' }))
    b = await inside('#lanes .lane')
    await measure(`${zoom}: drag a sound`, () => drag(b.x + b.width / 2, b.y + b.height / 2, 60, { shows: '#lanes .held' }))
    b = await seen('#strips > div:not(.off)', 20)
    await measure(`${zoom}: trim a Scene`, () => drag(b.x + b.width - 2, b.y + b.height / 2, 30, { shows: '#edge-at:not([hidden])' }))
    await measure(`${zoom}: slip a Scene`, () => drag(b.x + b.width / 2, b.y + b.height / 2, 30, { key: 'y', shows: '#edge-at:not([hidden])' }))
    const ruler = await page.locator('#ruler').boundingBox()
    await measure(`${zoom}: scrub`, () => drag(view.x + view.width / 2, ruler.y + ruler.height / 2, view.width * 0.4, { cancel: false }))
    await measure(`${zoom}: play`, async () => (await seek(20), await page.keyboard.press('Space'), await wait(4000), await page.keyboard.press('Space')))
  }
  await measure('zoom by wheel', async () => {
    const view = await page.locator('#tl-scroll').boundingBox()
    await page.mouse.move(view.x + view.width / 2, view.y + 30)
    await page.keyboard.down('Control')
    for (let i = 0; i < 120; i++) (await page.mouse.wheel(0, i % 60 < 30 ? -12 : 12), await wait(12))
    await page.keyboard.up('Control')
  })
  await page.locator('#zoom-fit').click()
  await measure('scroll the Lanes', async () => {
    for (let i = 0; i < 100; i++) (await page.mouse.wheel(0, i % 50 < 25 ? 20 : -20), await wait(12))
  })
  const strip = await box('#strips > div:not(.off)', 10)
  await measure('let go of a trim, undo it', async () => {
    await drag(strip.x + strip.width - 2, strip.y + strip.height / 2, -14, { ms: 600, cancel: false, shows: '#edge-at:not([hidden])' })
    await wait(700)
    await page.keyboard.press('ControlOrMeta+z')
    await wait(700)
  })
  await measure('let go of a Part, undo it', async () => {
    const b = await box('#part-lanes button.editable', 150)
    await drag(b.x + b.width / 2, b.y + b.height / 2, 14, { ms: 600, cancel: false, shows: '#tl-track[data-part-drag]' })
    await wait(700)
    await page.keyboard.press('ControlOrMeta+z')
    await wait(700)
  })
  await measure('drag 25 Parts together', async () => {
    const clip = page.locator('#part-lanes button.editable')
    const [first, last] = [await box('#part-lanes button.editable', 140), await box('#part-lanes button.editable', 164)]
    await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2)
    await page.keyboard.down('Shift')
    await page.mouse.click(last.x + last.width / 2, last.y + last.height / 2)
    await page.keyboard.up('Shift')
    if ((await page.locator('#part-lanes button.picked').count()) < 20) throw new Error('The Parts were not picked')
    const b = await clip.nth(150).boundingBox()
    await drag(b.x + b.width / 2, b.y + b.height / 2, 30, { shows: '#tl-track[data-part-drag]' })
  })
} finally {
  await app.close()
  for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
