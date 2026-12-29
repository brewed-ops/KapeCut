// Screenshots of roll, slip and slide (#97). Usage: node scripts/shot-adjust.mjs [outDir]   (default: test-results/adjust).
// Build first. Writes {roll,slip,slide}-hint.png (its key held over a Scene), {roll,slip,slide}.png (in hand), slip-stop.png (no more to
// show), refused.png (the last Scene cannot slide), join-hint.png and join.png (a roll of a cut with a join), {light,coffee,glass}.png (a slip in each theme), small.png (1000 x 600), menu.png, tall.png (9:16).
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/adjust')
mkdirSync(out, { recursive: true })

const scene = (w, h, bg) => `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 6
window.PARTS = [{ lane: 'type', label: 'headline', from: 1, to: 4 }, { lane: 'light', label: 'glow', from: 0, to: 6, color: '${bg}' }]
window.renderAt = (t) => { g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#12100e'; g.font = '900 ' + ${Math.min(w, h)} * 0.3 + 'px Helvetica'; g.fillText(t.toFixed(1), ${w * 0.12}, ${h * 0.5}); g.fillRect(0, ${h * 0.8}, ${w} * t / 6, ${h * 0.05}) }
</script>`

async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-adjust-${n}-`)))
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8'], ['steam.html', '#7ccf9b']]) writeFileSync(join(dir, file), scene(w, h, bg))
  const cut = (file) => ({ file, from: 1, to: 4.5 })
  const scenes = [cut('return.html'), { file: 'steam.html', off: true }, cut('cup.html'), { file: 'cup.html', hold: 3, length: 1.5 }, { ...cut('steam.html'), join: { kind: 'fade', length: 0.8 } }]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes, markers: [{ id: 'm1', time: 1.5, name: 'first beat' }] }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    const shoot = async (name) => {
      await page.waitForTimeout(250)
      await page.screenshot({ path: join(out, `${name}.png`) })
      console.log(join(out, `${name}.png`))
    }
    /** Holds `key` over Strip i, shoots what it says, then drags `px` and shoots that. */
    const drag = async (key, i, px, { end, hint, name }) => {
      const b = await page.locator('#strips > div').nth(i).boundingBox()
      const [x, y] = [end ? b.x + b.width - 3 : b.x + b.width / 2, b.y + b.height / 2]
      await page.mouse.move(x, y)
      await page.keyboard.down(key)
      if (hint) await shoot(hint)
      await page.mouse.down()
      await page.keyboard.up(key)
      await page.mouse.move(x + px, y, { steps: 6 })
      if (name) await shoot(name)
      await page.keyboard.press('Escape')
      await page.mouse.up()
    }
    await run(page, shoot, drag)
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
const theme = (page, name) => page.locator(`input[name="theme"][value="${name}"]`).evaluate((el) => el.click())
try {
  await film(1920, 1080, async (page, shoot, drag) => {
    await drag('t', 0, 60, { end: true, hint: 'roll-hint', name: 'roll' })
    await drag('y', 2, -60, { hint: 'slip-hint', name: 'slip' })
    await drag('y', 2, 300, { name: 'slip-stop' })
    await drag('u', 2, 60, { hint: 'slide-hint', name: 'slide' })
    await drag('u', 4, 0, { hint: 'refused' })
    await drag('t', 3, 40, { end: true, hint: 'join-hint', name: 'join' })
    for (const name of ['light', 'coffee', 'glass', 'dark']) (await theme(page, name), name === 'dark' || (await drag('y', 2, -60, { name })))
    await page.locator('#strips > div').nth(2).click({ position: { x: 60, y: 10 } })
    await page.locator('#menus').getByRole('menuitem', { name: 'Scene', exact: true }).click()
    await shoot('menu')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1000, height: 600 })
    await page.waitForTimeout(300)
    await drag('y', 2, -40, { name: 'small' })
  })
  await film(1080, 1920, (_page, _shoot, drag) => drag('y', 4, -60, { name: 'tall' }))
} finally {
  dropEnv()
}
