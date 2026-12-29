// Screenshots of a sound's volume line and its Lane's switches (#100). Usage: node scripts/shot-volume.mjs [outDir]   (default: test-results/volume).
// Build first. Writes: rest.png, picked.png (points and handles), point.png and line.png (each while it is dragged), solo.png,
// {light,coffee,glass}.png, menu.png (Sound), small.png (1000 x 600), tall.png and tall-small.png (a 9:16 film).
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/volume')
mkdirSync(out, { recursive: true })

// A mono 16-bit WAV: `s` seconds of a tone that swells, at 8 kHz.
function wav(s) {
  const n = 8000 * s
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0), b.writeUInt32LE(36 + n * 2, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24), b.writeUInt32LE(16000, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34), b.write('data', 36), b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 4) * 24000 * Math.abs(Math.sin(i / 3000)) ** 2), 44 + i * 2)
  return b
}
const temps = []
const temp = (n) => (temps.push(mkdtempSync(join(tmpdir(), `kapecut-volume-${n}-`))), temps.at(-1))
function film(w, h) {
  const dir = temp('film')
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8']])
    writeFileSync(join(dir, file), `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 6
window.PARTS = [{ lane: 'type', label: 'headline', from: 1, to: 4 }, { lane: 'camera', label: 'push in', from: 0, to: 2 }]
window.renderAt = () => { g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}) }
</script>`)
  for (const [file, s] of [['music.wav', 20], ['voice.wav', 5], ['click.wav', 1]]) writeFileSync(join(dir, file), wav(s))
  const points = [[3.5, 0.8], [5, 0.8], [5.5, 0.25], [9, 0.25], [9.5, 0.8]].map(([time, volume]) => ({ time, volume }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes: ['return.html', 'cup.html'], audio: [
    { file: 'music.wav', start: 0.5, from: 3, fadeIn: 1.5, points },
    { file: 'voice.wav', start: 2, from: 0.8, to: 4.2, fadeIn: 0.6, fadeOut: 1, locked: true },
    { file: 'click.wav', start: 7, volume: 0.5 },
    { file: 'voice.wav', start: 6, muted: true },
  ] }))
  return dir
}
async function withFilm(w, h, run) {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${temp('user')}`], env: { ...process.env, KAPECUT_PROJECT: film(w, h) } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#lanes .lane > svg').first().waitFor()
    await run(page, async (name) => (await page.waitForTimeout(250), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`))))
  } finally {
    await app.close()
  }
}
try {
  await withFilm(1920, 1080, async (page, shoot) => {
    const music = page.locator('#lanes .lane').first()
    /** Takes something at a place on screen, holds it `dx`, `dy` px off for one picture, and lets it go as it was. */
    const drag = async ({ x, y }, dx, dy, name) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 5 })
      await shoot(name)
      await page.keyboard.press('Escape')
      await page.mouse.up()
    }
    await shoot('rest')
    await music.click({ position: { x: 60, y: 7 } })
    await shoot('picked')
    const p = await music.locator('.point').nth(1).boundingBox()
    await drag({ x: p.x + 4, y: p.y + 4 }, 20, 6, 'point')
    const v = await music.locator('.volume').boundingBox()
    await drag({ x: p.x + 160, y: v.y + 0.75 * v.height }, 0, -6, 'line')
    for (const i of [0, 2]) {
      const solo = page.locator(`[data-sound="${i}"] [data-key="solo"]`)
      await solo.focus() // brings its Lane into view
      await solo.press('Enter')
    }
    await shoot('solo')
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      if (theme !== 'dark') await shoot(theme)
    }
    await page.locator('#menus').getByRole('menuitem', { name: 'Sound', exact: true }).click()
    await shoot('menu')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('small')
  })
  await withFilm(1080, 1920, async (page, shoot) => {
    await page.locator('#lanes .lane').first().click({ position: { x: 60, y: 7 } })
    await shoot('tall')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('tall-small')
  })
} finally {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
