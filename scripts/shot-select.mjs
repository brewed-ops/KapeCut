// Screenshots of the Timeline's selection (#94). Usage: node scripts/shot-select.mjs [outDir]   (default: test-results/select). Build first.
// Writes: picked-{dark,light,coffee,glass}.png (Strips, one that is off and a sound picked, a page not in the film under the
// Scenes grid), around.png (a drag around things), focus.png (a Strip with the focus), menu.png (Edit), small.png and small-end.png (1000 x 600, the menu at its top and its end), tall.png (9:16).
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/select')
mkdirSync(out, { recursive: true })
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'

const scene = (w, h, bg, text) => `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 2
window.PARTS = [{ lane: 'type', label: 'headline', from: 0.3, to: 1.6 }, { lane: 'layout', label: 'card', from: 0, to: 2 }]
window.renderAt = () => { g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#12100e'; g.font = '900 ${Math.round(w * 0.12)}px Helvetica'; g.fillText('${text}', ${w * 0.1}, ${h * 0.55}) }
</script>`
// A mono 8 kHz tone that swells, so its wave shows.
function wav(seconds) {
  const n = 8000 * seconds
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0), b.writeUInt32LE(36 + n * 2, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24), b.writeUInt32LE(16000, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34), b.write('data', 36), b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 3) * 14000 * Math.abs(Math.sin(i / 2500))), 44 + i * 2)
  return b
}

async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-select-${n}-`)))
  for (const [file, bg] of [['return', '#f0a726'], ['cup', '#f4ecd8'], ['steam', '#9fc5b1'], ['old-opening', '#c9a0dc']]) writeFileSync(join(dir, `${file}.html`), scene(w, h, bg, file))
  for (const [file, s] of [['voice.wav', 3], ['click.wav', 0.6]]) writeFileSync(join(dir, file), wav(s))
  const scenes = ['return.html', 'cup.html', { file: 'steam.html', off: true }, { file: 'cup.html', from: 0.5, speed: 1.5 }, 'steam.html']
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes, audio: [{ file: 'voice.wav', start: 0.5 }, { file: 'click.wav', start: 4 }] }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#lanes .lane > svg').nth(1).waitFor()
    await run(page, async (name) => (await page.waitForTimeout(400), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`))))
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
const pickSome = async (page) => {
  await page.locator('#strips > div').nth(1).click()
  for (const el of [page.locator('#strips > div').nth(2), page.locator('#strips > div').nth(3), page.locator('#lanes .lane').nth(1)]) await el.click({ modifiers: [MOD] })
}
try {
  await film(1920, 1080, async (page, shoot) => {
    await pickSome(page)
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      await shoot(`picked-${theme}`)
    }
    const [voice, click] = [await page.locator('#lanes .lane').nth(0).boundingBox(), await page.locator('#lanes .lane').nth(1).boundingBox()]
    await page.mouse.move(voice.x + 20, click.y + click.height - 4)
    await page.mouse.down()
    // A screenshot takes the pointer from the page, which would end the drag before it is drawn.
    await page.evaluate(() => window.addEventListener('lostpointercapture', (e) => e.stopImmediatePropagation(), { capture: true, once: true }))
    await page.mouse.move(click.x + 30, voice.y + 10, { steps: 5 })
    await shoot('around')
    await page.mouse.up()
    await page.locator('#strips > div').nth(0).focus()
    await page.keyboard.press('ArrowRight')
    await shoot('focus')
    await page.locator('#menus').getByRole('menuitem', { name: 'Edit', exact: true }).click()
    await shoot('menu')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('small')
    await page.keyboard.press('ArrowUp') // the last item: the menu scrolls to it
    await shoot('small-end')
  })
  await film(1080, 1920, async (page, shoot) => (await pickSome(page), await shoot('tall')))
} finally {
  dropEnv()
}
