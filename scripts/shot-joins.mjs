// Screenshots of joins between Scenes (#107). Usage: node scripts/shot-joins.mjs [outDir]   (default: test-results/joins).
// Build first. Writes: wide.png (three joins, the playhead in one), hover.png (the handle of a cut without one), add.png (one being
// dragged out), pop.png (a dip picked, its window), menu.png, {light,coffee,glass}.png (one picked), small.png (1000 x 600), tall.png.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/joins')
mkdirSync(out, { recursive: true })

const scene = (w, h, bg, text) => `<canvas id="c" width="${w}" height="${h}"></canvas><script>
window.TOTAL = 4
const g = document.getElementById('c').getContext('2d')
window.renderAt = (t) => { g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#12100e'; g.font = '900 ${Math.min(w, h) * 0.16}px Helvetica'; g.fillText('${text}', ${w} * (0.08 + t * 0.02), ${h * 0.5}) }
</script>`
async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-joins-${n}-`)))
  for (const [file, bg, text] of [['return.html', '#f0a726', 'One key'], ['cup.html', '#f4ecd8', 'One cup'], ['end.html', '#7fa08c', 'Done']]) writeFileSync(join(dir, file), scene(w, h, bg, text))
  const scenes = [
    { file: 'return.html', to: 3 },
    { file: 'cup.html', from: 0.5, to: 3, join: { kind: 'push', length: 1 } },
    { file: 'end.html', from: 0.5, join: { kind: 'dip', length: 0.6, color: '#c8502a' } },
    { file: 'return.html', to: 2 },
    { file: 'return.html', from: 3, join: { kind: 'fade', length: 0.3 } },
  ]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#scrub').evaluate((el) => (Object.assign(el, { step: 'any', value: '3' }), el.dispatchEvent(new Event('input'))))
    await run(page, async (name) => {
      await page.waitForTimeout(250)
      await page.screenshot({ path: join(out, `${name}.png`) })
      console.log(join(out, `${name}.png`))
    })
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
try {
  await film(1920, 1080, async (page, shoot) => {
    await shoot('wide')
    const at = async (n) => {
      const b = await page.locator(`#joins > [data-at="${n}"] > .bar`).boundingBox()
      return [b.x + b.width / 2, b.y + b.height / 2]
    }
    const [x, y] = await at(3)
    await page.mouse.move(x, y)
    await shoot('hover')
    await page.mouse.down()
    await page.mouse.move(x + 50, y, { steps: 5 })
    await shoot('add')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.mouse.click(...(await at(2)))
    await page.locator('#join-pop').waitFor()
    await shoot('pop')
    await page.keyboard.press('Escape')
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      if (theme !== 'dark') await shoot(theme)
    }
    await page.locator('#menus').getByRole('menuitem', { name: 'Scene', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Join at the cut', exact: true }).click()
    await shoot('menu')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('small')
  })
  await film(1080, 1920, (page, shoot) => shoot('tall'))
} finally {
  dropEnv()
}
