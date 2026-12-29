// Screenshots of speed, hold and Scenes turned off (#98). Usage: node scripts/shot-pace.mjs [outDir]   (default: test-results/pace).
// Build first. Writes: wide.png (a fast Scene, a hold, one that is off), picked.png (a picked Scene's speed button), hint.png (F held
// over an end), drag.png (a speed in hand), pop.png and refused.png (a speed typed), {light,coffee,glass}.png (the window, F held for none),
// off.png and off-{light,coffee,glass}.png (a picked tab and its button), menu.png, small.png (1000 x 600, the window), tall.png (9:16, a tab picked).
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/pace')
mkdirSync(out, { recursive: true })

// A mono 16-bit WAV: `s` seconds of a tone that swells, at 8 kHz.
function wav(s) {
  const n = 8000 * s
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0), b.writeUInt32LE(36 + n * 2, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24), b.writeUInt32LE(16000, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34), b.write('data', 36), b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 4) * 20000 * Math.abs(Math.sin(i / 3000))), 44 + i * 2)
  return b
}
const scene = (w, h, bg) => `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 6
window.PARTS = [
  { lane: 'layout', label: 'card', from: 0, to: 6 }, { lane: 'type', label: 'headline', from: 1, to: 4 },
  { lane: 'camera', label: 'push in', from: 0, to: 2 }, { lane: 'light', label: 'amber', from: 0, to: 6, color: '${bg}' },
]
window.EVENTS = [{ name: 'hit', t: 1 }, { name: 'whoosh', t: 4.2 }]
window.renderAt = () => { g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#12100e'; g.font = '900 ' + ${Math.min(w, h)} * 0.16 + 'px Helvetica'; g.fillText('One key', ${w * 0.12}, ${h * 0.5}) }
</script>`
const MARKERS = [{ id: 'm1', time: 1.5, name: 'first beat' }, { id: 'm3', time: 7, name: 'the drop' }]

async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-pace-${n}-`)))
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8'], ['steam.html', '#7ccf9b']]) writeFileSync(join(dir, file), scene(w, h, bg))
  writeFileSync(join(dir, 'music.wav'), wav(3))
  const scenes = ['return.html', { file: 'cup.html', speed: 1.5 }, { file: 'cup.html', hold: 3, length: 1.5 }, { file: 'steam.html', off: true }, { file: 'steam.html', from: 1, to: 4 }]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes, audio: [{ file: 'music.wav', start: 7.5 }], markers: MARKERS }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#lanes .lane > svg').waitFor()
    const shoot = async (name) => {
      await page.waitForTimeout(250)
      await page.screenshot({ path: join(out, `${name}.png`) })
      console.log(join(out, `${name}.png`))
    }
    await run(page, shoot, (i) => page.locator('#strips > div').nth(i))
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
const theme = (page, name) => page.locator(`input[name="theme"][value="${name}"]`).evaluate((el) => el.click())
const REST = ['light', 'coffee', 'glass', 'dark']
try {
  await film(1920, 1080, async (page, shoot, strip) => {
    await shoot('wide')
    await strip(0).click({ position: { x: 60, y: 10 } })
    await shoot('picked')
    const b = await strip(0).boundingBox()
    await page.mouse.move(b.x + b.width - 3, b.y + 10)
    await page.keyboard.down('f')
    await shoot('hint')
    await page.mouse.down()
    await page.keyboard.up('f')
    await page.mouse.move(b.x + b.width - 120, b.y + 10, { steps: 6 })
    await shoot('drag')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.keyboard.press('Shift+F')
    for (const name of REST) (await theme(page, name), await shoot(name === 'dark' ? 'pop' : name))
    await page.locator('#speed-pop input').fill('7')
    await shoot('refused')
    await page.keyboard.press('Escape')
    await strip(3).click()
    for (const name of REST) (await theme(page, name), await shoot(name === 'dark' ? 'off' : `off-${name}`))
    await page.locator('#menus').getByRole('menuitem', { name: 'Scene', exact: true }).click()
    await shoot('menu')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1000, height: 600 })
    await strip(1).click({ position: { x: 20, y: 10 } })
    await page.keyboard.press('Shift+F')
    await shoot('small')
  })
  await film(1080, 1920, async (page, shoot, strip) => {
    await strip(3).click()
    await shoot('tall')
  })
} finally {
  dropEnv()
}
