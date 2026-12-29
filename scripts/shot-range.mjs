// Screenshots of the range, Loop and J K L (#93). Usage: node scripts/shot-range.mjs [outDir]   (default: test-results/range).
// Build first. Writes for the wide and the 9:16 window: {wide,tall}.png (a range, Loop on), {..}-back.png (playing backward at 8x),
// {..}-replay.png and {..}-replay-play.png (a Replay build at work, and playing), {..}-small.png (1000 x 600, a one Frame range);
// and from the wide one: snap.png (an edge caught), end.png (a range to the film's end), export.png (the question),
// menu.png, {light,coffee,glass}.png.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/range')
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
window.TOTAL = 40
window.PARTS = [{ lane: 'layout', label: 'card', from: 0, to: 40 }, { lane: 'type', label: 'headline', from: 5, to: 25 }, { lane: 'camera', label: 'push in', from: 0, to: 12 }, { lane: 'light', label: 'amber', from: 0, to: 40, color: '${bg}' }]
window.EVENTS = [{ name: 'hit', t: 5 }]
window.renderAt = () => { g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#12100e'; g.font = '900 ' + ${Math.min(w, h)} * 0.16 + 'px Helvetica'; g.fillText('One key', ${w * 0.12}, ${h * 0.5}) }
</script>`

async function film(shape, w, h) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-range-${n}-`)))
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8']]) writeFileSync(join(dir, file), scene(w, h, bg))
  writeFileSync(join(dir, 'music.wav'), wav(30))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes: ['return.html', 'cup.html'], audio: [{ file: 'music.wav', start: 5 }], markers: [{ id: 'm1', time: 47, name: 'the drop' }] }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#lanes .lane > svg').waitFor()
    const shoot = async (name) => (await page.waitForTimeout(250), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
    const seek = (t) => page.locator('#scrub').evaluate((el, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
    const mark = async (a, b) => { for (const [t, key] of [[a, 'i'], [b, 'o']]) (await seek(t), await page.keyboard.press(key)) }
    await mark(12, 44)
    await page.keyboard.press('Shift+L')
    await seek(30)
    await shoot(shape)
    await seek(44)
    for (let i = 0; i < 4; i++) await page.keyboard.press('j')
    await shoot(`${shape}-back`)
    await page.keyboard.press('k')
    if (shape === 'wide') {
      for (const theme of ['light', 'coffee', 'glass', 'dark']) {
        await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
        if (theme !== 'dark') await shoot(theme)
      }
      const [end, track] = [await page.locator('#range-end').boundingBox(), await page.locator('#tl-track').boundingBox()]
      await page.mouse.move(end.x + 4, end.y + 8)
      await page.mouse.down()
      await page.mouse.move(end.x + 4 + (track.width * (47 - 44)) / 80 - 4, end.y + 8, { steps: 6 })
      await shoot('snap')
      await page.mouse.up()
      await page.locator('#export').click()
      await shoot('export')
      await page.keyboard.press('Escape')
      await page.locator('#menus').getByRole('menuitem', { name: 'Scene', exact: true }).click()
      await shoot('menu')
      await page.keyboard.press('Escape')
      await page.keyboard.press('Shift+X')
      await seek(60)
      await page.keyboard.press('i')
      await shoot('end')
    }
    await page.keyboard.press('r')
    await page.locator('#replay-stage .key').click()
    await page.waitForTimeout(3000)
    await shoot(`${shape}-replay`)
    await page.locator('#main[data-replay="play"]').waitFor({ timeout: 20_000 })
    await shoot(`${shape}-replay-play`)
    await page.keyboard.press('Escape')
    await mark(20, 20)
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot(`${shape}-small`)
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
try {
  await film('wide', 1920, 1080)
  await film('tall', 1080, 1920)
} finally {
  dropEnv()
}
