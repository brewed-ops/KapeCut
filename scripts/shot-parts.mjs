// Screenshots of Parts moved by hand (#102). Usage: node scripts/shot-parts.mjs [outDir]   (default: test-results/parts).
// Build first. Writes: rest.png (one Part changed by hand, two picked), drag.png (dragged over another, caught on the
// playhead, a Scene that is in the film twice), locked.png (one that cannot be edited), {light,coffee,glass}.png (locked and
// picked), small.png (1000 x 600), tall.png.
import { _electron as electron } from '@playwright/test'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/parts')
mkdirSync(out, { recursive: true })

const scene = (w, h) => `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script src="kc-parts.js"></script><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 4
window.renderAt = kcParts([
  { id: 'card', lane: 'layout', label: 'card', from: 0, to: 4, color: '#f4ecd8' },
  { id: 'title', lane: 'type', text: 'Fresh bread', from: 0.5, to: 2.5, size: ${w / 9}, color: '#201c18', ease: 'pop' },
  { id: 'price', lane: 'type', text: 'from 7 am', from: 1.5, to: 3.5, size: ${w / 16}, color: '#b5541c' },
  { id: 'glow', lane: 'light', label: 'glow', from: 1, to: 3, color: '#f0a726' },
], (t, { card, title, price, glow }) => {
  g.fillStyle = glow.on ? glow.color : '#201c18'; g.fillRect(0, 0, ${w}, ${h})
  g.fillStyle = card.color; g.fillRect(${w * 0.1}, ${h * 0.25}, ${w * 0.8}, ${h * 0.5})
  g.textAlign = 'center'
  for (const [p, y] of [[title, 0.48], [price, 0.64]]) if (p.on) { g.fillStyle = p.color; g.font = 'bold ' + p.size * p.enter(0.4) + 'px sans-serif'; g.fillText(p.text, ${w / 2}, ${h} * y) }
})</script>`
const old = (w, h) => `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script>window.TOTAL = 3; window.renderAt = () => {}; window.PARTS = [{ lane: 'type', label: 'old words', from: 0.5, to: 2.5 }]</script>`

async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-parts-${n}-`)))
  writeFileSync(join(dir, 'bread.html'), scene(w, h))
  writeFileSync(join(dir, 'old.html'), old(w, h))
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'bread.html': { price: { from: 1.8 } } } }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'bakery', size: { w, h }, fps: 30, scenes: ['bread.html', { file: 'bread.html', from: 1, speed: 1.5 }, 'old.html'] }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await run(page, async (name) => (await page.waitForTimeout(400), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`))))
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
const clip = (page, label) => page.locator('#part-lanes button', { hasText: label }).first()
const seek = (page, t) => page.locator('#scrub').evaluate((el, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
async function hold(page, label, by) {
  const b = await clip(page, label).boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  // A screenshot takes the pointer from the page, which would end the drag before it is drawn.
  await page.evaluate(() => window.addEventListener('lostpointercapture', (e) => e.stopImmediatePropagation(), { capture: true, once: true }))
  await page.mouse.move(b.x + b.width / 2 + by, b.y + b.height / 2, { steps: 6 })
}
const pickTwo = async (page) => {
  await clip(page, 'Fresh bread').click()
  await clip(page, 'glow').click({ modifiers: ['Shift'] })
}
try {
  await film(1920, 1080, async (page, shoot) => {
    await pickTwo(page)
    await shoot('rest')
    await page.keyboard.press('Escape')
    await seek(page, 3)
    const [t, b] = [await page.locator('#playhead').boundingBox(), await clip(page, 'Fresh bread').boundingBox()]
    await hold(page, 'Fresh bread', t.x - b.x - b.width + 5)
    await shoot('drag')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await pickTwo(page)
    await hold(page, 'old words', 40)
    await page.mouse.up()
    await shoot('locked')
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      if (theme !== 'dark') await shoot(theme)
    }
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('small')
  })
  await film(1080, 1920, async (page, shoot) => {
    await seek(page, 3)
    await hold(page, 'Fresh bread', 60)
    await shoot('tall')
    await page.mouse.up()
  })
} finally {
  dropEnv()
}
