// Screenshots of a sound's cut and fades (#99). Usage: node scripts/shot-sound.mjs [outDir]   (default: test-results/sound).
// Build first. Writes: rest.png (cut, faded, plain and too short a sound), picked.png (the handles), trim.png (a trim caught on a
// cut), fade.png and slip.png (each while it is dragged), {light,coffee,glass}.png, small.png (1000 x 600), menu.png (Sound).
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/sound')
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
const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-sound-${n}-`)))
for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8']])
  writeFileSync(join(dir, file), `<!doctype html><canvas id="c" width="1920" height="1080"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 6
window.PARTS = [{ lane: 'type', label: 'headline', from: 1, to: 4 }, { lane: 'camera', label: 'push in', from: 0, to: 2 }]
window.renderAt = () => { g.fillStyle = '${bg}'; g.fillRect(0, 0, 1920, 1080) }
</script>`)
for (const [file, s] of [['music.wav', 20], ['voice.wav', 5], ['click.wav', 1]]) writeFileSync(join(dir, file), wav(s))
writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w: 1920, h: 1080 }, fps: 30, scenes: ['return.html', 'cup.html'], audio: [
  { file: 'music.wav', start: 0.5, from: 3, fadeIn: 1.5 },
  { file: 'voice.wav', start: 2, from: 0.8, to: 4.2, fadeIn: 0.6, fadeOut: 1 },
  { file: 'click.wav', start: 7 },
  { file: 'click.wav', start: 9, from: 2 },
] }))
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await page.locator('#lanes .lane > svg').first().waitFor()
  const shoot = async (name) => (await page.waitForTimeout(250), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
  const voice = page.locator('#lanes .lane').nth(1)
  /** Holds a handle of the voice `by` px from where it was, for one picture. */
  const drag = async (grip, by, name) => {
    await voice.scrollIntoViewIfNeeded()
    const b = await voice.locator(grip).boundingBox()
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + by, y, { steps: 5 })
    await shoot(name)
    await page.keyboard.press('Escape')
    await page.mouse.up()
  }
  await shoot('rest')
  await voice.click({ position: { x: 60, y: 7 } })
  await shoot('picked')
  const px = (await page.locator('#tl-track').boundingBox()).width / 12
  await drag('.trim.end', 0.6 * px - 4, 'trim')
  if ((await voice.getAttribute('aria-valuetext')).includes('4.80')) throw new Error('Escape did not put the trim back')
  await drag('.fade-grip.end', -0.8 * px, 'fade')
  await drag('.slip', 0.5 * px, 'slip')
  for (const theme of ['light', 'coffee', 'glass', 'dark']) {
    await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
    if (theme !== 'dark') await shoot(theme)
  }
  await page.locator('#menus').getByRole('menuitem', { name: 'Sound', exact: true }).click()
  await shoot('menu')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1000, height: 600 })
  await shoot('small')
} finally {
  await app.close()
  for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
