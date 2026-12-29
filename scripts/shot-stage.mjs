// Screenshots of a Part changed on the Stage and in the Motion panel (#103). Usage: node scripts/shot-stage.mjs [outDir]
// (default: test-results/stage). Build first. Writes per window (wide, tall, small, small-tall): <window>-picked, -drag (caught
// on two lines), -corner, -words (typed in place, past their box), -panel (the rest of the panel); from the wide one also
// path.png (points, one on screen), path-between.png, path-panel.png, two.png, under.png, thin.png, whole.png, bright.png, off.png (not on screen) and {light,coffee,glass}.png.
import { _electron as electron } from '@playwright/test'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/stage')
mkdirSync(out, { recursive: true })

const scene = (w, h) => {
  const s = Math.min(w, h) / 1080
  return `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script src="kc-parts.js"></script><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 4
window.renderAt = kcParts([
  { id: 'back', lane: 'light', label: 'background', from: 0, x: 0, y: 0, w: ${w}, h: ${h}, color: '#201c18' },
  { id: 'card', lane: 'layout', label: 'card', from: 0, x: ${w * 0.1}, y: ${h * 0.25}, w: ${w * 0.8}, h: ${h * 0.5}, color: '#f4ecd8', ease: 'settle' },
  { id: 'title', lane: 'type', text: 'Fresh bread', from: 0, to: 3, x: ${w / 2 - 340 * s}, y: ${h / 2 - 130 * s}, w: ${680 * s}, h: ${130 * s}, size: ${Math.round(110 * s)}, color: '#201c18', ease: 'pop' },
  { id: 'price', lane: 'type', text: 'from 7 am', from: 0, x: ${w / 2 - 170 * s}, y: ${h / 2 + 40 * s}, w: ${340 * s}, h: ${80 * s}, size: ${Math.round(66 * s)}, turn: 0, opacity: 1, color: '#b5541c', ease: 'spring' },
  { id: 'rule', lane: 'layout', label: 'rule', from: 0, x: ${w * 0.3}, y: ${h / 2 + 170 * s}, w: ${w * 0.4}, h: 4, color: '#b5541c' },
], (t, { back, card, title, price, rule }) => {
  for (const p of [back, card, rule]) { g.fillStyle = p.color; g.fillRect(p.x, p.y, p.w, p.h) }
  g.textBaseline = 'middle'
  for (const p of [title, price]) if (p.on) { g.fillStyle = p.color; g.font = 'bold ' + p.size + 'px sans-serif'; g.fillText(p.text, p.x, p.y + p.h / 2) }
})</script>`
}

async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-stage-${n}-`)))
  writeFileSync(join(dir, 'bread.html'), scene(w, h))
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'bakery', size: { w, h }, fps: 30, scenes: ['bread.html'], ...(h > w && { platforms: ['tiktok'] }) }))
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
/** In shares of the picture. */
const at = async (page, x, y) => {
  const b = await page.locator('#stage').boundingBox()
  return [b.x + b.width * x, b.y + b.height * y]
}
const clip = (page, label) => page.locator('#part-lanes button', { hasText: label }).first().click()
/** Drags from one place to another and keeps the button down. */
async function hold(page, from, to) {
  await page.mouse.move(...from)
  await page.mouse.down()
  // A screenshot takes the pointer from the page, which would end the drag before it is drawn.
  await page.evaluate(() => window.addEventListener('lostpointercapture', (e) => e.stopImmediatePropagation(), { capture: true, once: true }))
  await page.mouse.move(...to, { steps: 6 })
}
const letGo = async (page) => (await page.keyboard.press('Escape'), await page.mouse.up())

async function round(page, shoot, name) {
  await page.mouse.click(...(await at(page, 0.5, 0.45)))
  await shoot(`${name}-picked`)
  await page.locator('#part-controls').evaluate((el) => el.scrollTo(0, 9999))
  await shoot(`${name}-panel`)
  await page.locator('#part-controls').evaluate((el) => el.scrollTo(0, 0))
  const [from, to] = [await at(page, 0.5, 0.45), await at(page, 0.5, 0.5)]
  await hold(page, from, [to[0] + 2, to[1] + 2])
  await shoot(`${name}-drag`)
  await letGo(page)
  const c = await page.locator('#part-stage .handle.se').boundingBox()
  await hold(page, [c.x + 11, c.y + 11], [c.x + 60, c.y + 40])
  await shoot(`${name}-corner`)
  await letGo(page)
  await page.mouse.dblclick(...(await at(page, 0.5, 0.44)))
  await page.keyboard.type('Fresh bread every morning')
  await shoot(`${name}-words`)
  await page.keyboard.press('Escape')
}
try {
  await film(1920, 1080, async (page, shoot) => {
    await round(page, shoot, 'wide')
    await page.mouse.click(...(await at(page, 0.5, 0.45)))
    await page.keyboard.down('Shift')
    await page.mouse.click(...(await at(page, 0.5, 0.56)))
    await page.keyboard.up('Shift')
    await shoot('two')
    await clip(page, 'rule')
    await shoot('thin')
    const seek = (t) => page.locator('#scrub').evaluate((el, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
    await clip(page, 'from 7 am')
    await page.locator('#part-controls .kinds').getByRole('button', { name: 'Place' }).click()
    for (const [t, y, x] of [[1.5, 0.75, 0.3], [3, 0.3, 0.75]]) {
      await seek(t)
      const f = await page.locator('#part-stage .frame').boundingBox()
      await hold(page, [f.x + f.width / 2, f.y + f.height / 2], await at(page, x, y))
      await page.mouse.up()
    }
    await shoot('path')
    await page.locator('#part-controls').evaluate((el) => el.scrollTo(0, 9999))
    await shoot('path-panel')
    await seek(2)
    await shoot('path-between')
    await page.locator('#part-controls').evaluate((el) => el.scrollTo(0, 0))
    await seek(0)
    await clip(page, 'background')
    await shoot('whole')
    await page.getByLabel('Colour as a hex code').fill('#ffffff')
    await page.keyboard.press('Enter')
    await clip(page, 'card')
    await shoot('bright')
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      if (theme !== 'dark') await shoot(theme)
    }
    await clip(page, 'Fresh bread')
    await page.locator('#scrub').evaluate((el) => ((el.step = 'any'), (el.value = '3.5'), el.dispatchEvent(new Event('input'))))
    await shoot('off')
    await page.locator('#scrub').evaluate((el) => ((el.value = '0'), el.dispatchEvent(new Event('input'))))
    await page.setViewportSize({ width: 1000, height: 600 })
    await round(page, shoot, 'small')
  })
  await film(1080, 1920, async (page, shoot) => {
    await round(page, shoot, 'tall')
    await page.setViewportSize({ width: 1000, height: 600 })
    await round(page, shoot, 'small-tall')
  })
} finally {
  dropEnv()
}
