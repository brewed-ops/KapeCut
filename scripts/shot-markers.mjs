// Screenshots of the markers and of snapping (#95). Usage: node scripts/shot-markers.mjs [outDir]   (default:
// test-results/markers). Build first. Writes: wide.png (every Lane, markers with and without a name, close ones, one past
// the end), name.png (a name being typed), snap.png (a sound caught on a marker), snap-end.png (caught at the film's end),
// span.png (a Note's span caught on a cut), off.png (snapping off), {light,coffee,glass}.png (caught, a name typed beside it is not),
// tall.png, small-{wide,tall}.png (1000 x 600), menu.png (Edit > Go to marker).
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/markers')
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
const MARKERS = [{ id: 'm1', time: 1.5, name: 'first beat' }, { id: 'm2', time: 4 }, { id: 'm3', time: 7, name: 'the drop' }, { id: 'm4', time: 7.4, name: 'voice comes in' }, { id: 'm5', time: 11.7, name: 'logo' }]

async function film(w, h, run) {
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-markers-${n}-`)))
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8']]) writeFileSync(join(dir, file), scene(w, h, bg))
  writeFileSync(join(dir, 'music.wav'), wav(3))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes: ['return.html', 'cup.html'], audio: [{ file: 'music.wav', start: 0.5 }], markers: MARKERS }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#lanes .lane > svg').waitFor()
    const at = async (sel) => page.locator(sel).first().boundingBox()
    const xOf = async (t) => { const b = await at('#tl-track'); return b.x + (b.width * t) / 12 }
    /** Holds the sound so its start would be 5 px before Project time t. */
    const drag = async (t) => {
      const b = await at('#lanes .lane')
      await page.mouse.move(b.x + 40, b.y + 10)
      await page.mouse.down()
      await page.mouse.move((await xOf(t)) + 35, b.y + 10, { steps: 6 })
    }
    await run(page, async (name) => (await page.waitForTimeout(300), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`), 'Lanes fit:', await page.locator('#tl-scroll').evaluate((el) => `${el.scrollHeight} in ${el.clientHeight}`))), { drag, xOf, at })
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
/** A shot of something caught: without its line the drag was lost, and the picture would show nothing of it. */
const caught = async (page, shoot, name) => {
  await shoot(name)
  if (await page.locator('#snap-at').isHidden()) throw new Error(`${name}.png: no snap line`)
}
const back = async (page) => (await page.mouse.move(0, 5, { steps: 3 }), await page.mouse.up(), await page.waitForTimeout(400))
try {
  await film(1920, 1080, async (page, shoot, { drag, xOf, at }) => {
    await page.locator('#fwd').click()
    await shoot('wide')
    await page.locator('#marker-lane button').nth(2).dblclick()
    await shoot('name')
    await page.keyboard.press('Escape')
    await drag(7)
    await caught(page, shoot, 'snap')
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      if (theme !== 'dark') await caught(page, shoot, theme)
    }
    await back(page)
    await drag(9)
    await caught(page, shoot, 'snap-end')
    await back(page)
    await page.keyboard.press('n')
    const y = (await at('#strips')).y + 6
    await page.mouse.move((await xOf(1.5)) + 3, y)
    await page.mouse.down()
    await page.mouse.move((await xOf(6)) + 5, y, { steps: 6 })
    await caught(page, shoot, 'span')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.locator('#snap').click()
    await shoot('off')
    await page.setViewportSize({ width: 1000, height: 600 })
    await shoot('small-wide')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#menus').getByRole('menuitem', { name: 'Edit', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Go to marker', exact: true }).hover()
    await shoot('menu')
  })
  await film(1080, 1920, async (page, shoot) => (await shoot('tall'), await page.setViewportSize({ width: 1000, height: 600 }), await shoot('small-tall')))
} finally {
  dropEnv()
}
