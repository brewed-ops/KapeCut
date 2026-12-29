// Screenshots of the safe zone (#88): where the video will be posted, picked beside the Stage, and what those apps cover.
// Usage: node scripts/shot-zone.mjs [outDir]   (default: test-results/zone). Build first.
// Writes: none.png (nothing picked), off-1440.png (two apps ticked, the safe zone off, as it is at first), tall-{1440,1000}.png (TikTok and YouTube Shorts: its step, a type Part marked),
// pop-{1440,1000}.png (the picker open), pop-{light,coffee,glass}.png, menu.png (Scene > Post to), wide.png (16:9: says why).
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/zone')
mkdirSync(out, { recursive: true })

const scene = (w, h, bg) => `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 2
window.PARTS = [
  { lane: 'type', label: 'headline', from: 0, to: 2, box: { x: ${w * 0.14}, y: ${h * 0.24}, w: ${w * 0.6}, h: ${h * 0.09} } },
  { lane: 'type', label: 'caption', from: 0, to: 2, box: { x: ${w * 0.14}, y: ${h * 0.53}, w: ${w * 0.72}, h: ${h * 0.07} } },
]
window.renderAt = () => {
  g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#12100e'
  for (const [text, y, size] of [['One key', 0.32, 0.15], ['three hundred apps', 0.585, 0.078]]) { g.font = '900 ' + ${w} * size + 'px Helvetica'; g.fillText(text, ${w * 0.14}, ${h} * y) }
}
</script>`

async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-zone-${n}-`)))
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8']]) writeFileSync(join(dir, file), scene(w, h, bg))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes: ['return.html', 'cup.html'] }))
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
try {
  await film(1080, 1920, async (page, shoot) => {
    await shoot('none')
    await page.locator('#post-to').click()
    for (const name of ['TikTok', 'YouTube Shorts']) await page.getByRole('checkbox', { name }).check()
    await shoot('off-1440')
    await page.getByRole('checkbox', { name: /Show safe zone/ }).check()
    await shoot('pop-1440')
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      if (theme !== 'dark') await shoot(`pop-${theme}`)
    }
    await page.keyboard.press('Escape')
    await shoot('tall-1440')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('tall-1000')
    await page.locator('#post-to').click()
    await shoot('pop-1000')
    await page.keyboard.press('Escape')
    await page.locator('#menus').getByRole('menuitem', { name: 'Scene', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Post to', exact: true }).hover()
    await shoot('menu')
  })
  await film(1920, 1080, async (page, shoot) => (await page.locator('#post-to').click(), await shoot('wide')))
} finally {
  dropEnv()
}
