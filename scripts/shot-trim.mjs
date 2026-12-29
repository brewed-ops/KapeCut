// Screenshots of trimming and splitting (#96). Usage: node scripts/shot-trim.mjs [outDir]   (default: test-results/trim).
// Build first. Writes: wide.png (Sound follows on), end.png and start.png (an end in hand, its readout), stop.png (at the Scene's own
// end), split.png (split, the second half selected), picked.png (an end picked by key), snap.png (caught on a sound),
// {light,coffee,glass}.png (an end in hand), tall.png, small-{wide,tall}.png (1000 x 600), replay-{wide,tall,small-wide,small-tall}.png
// (the title row while a Replay build runs), menu.png. Fails when words of the title row run into the transport.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/trim')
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
  const [dir, userData] = ['film', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-trim-${n}-`)))
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8']]) writeFileSync(join(dir, file), scene(w, h, bg))
  writeFileSync(join(dir, 'music.wav'), wav(3))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes: ['return.html', { file: 'cup.html', from: 1, to: 5 }], audio: [{ file: 'music.wav', start: 7.5 }], markers: MARKERS, soundFollows: true }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#lanes .lane > svg').waitFor()
    const shoot = async (name) => {
      await page.waitForTimeout(250)
      await page.screenshot({ path: join(out, `${name}.png`) })
      // The clock's words against the first button beside them, and the last button against the panel's edge.
      const row = await page.evaluate(() => {
        const r = (el) => el.getBoundingClientRect()
        const words = [...document.querySelectorAll('#clock > span')].filter((s) => r(s).width)
        const cut = getComputedStyle(document.querySelector('#clock')).overflow === 'hidden' ? r(document.querySelector('#clock')).right : Infinity
        return { words: Math.min(cut, Math.max(...words.map((s) => r(s).right))), all: Math.max(...words.map((s) => r(s).right)), back: r(document.querySelector('#back')).left, fit: r(document.querySelector('#zoom-fit')).right, bar: r(document.querySelector('#timeline > .titlebar')).right }
      })
      console.log(join(out, `${name}.png`), JSON.stringify(row))
      if (row.words > row.back || row.fit > row.bar) throw new Error(`${name}.png: the title row is too full`)
    }
    /** Holds an end of Strip i `px` from where it is. */
    const hold = async (i, edge, px) => {
      const b = await page.locator('#strips > div').nth(i).boundingBox()
      const [x, y] = [edge === 'start' ? b.x + 3 : b.x + b.width - 3, b.y + b.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + px, y, { steps: 6 })
    }
    const back = async () => (await page.keyboard.press('Escape'), await page.mouse.up())
    await run(page, shoot, hold, back)
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
const sizes = async (page, shoot, name) => {
  await shoot(name)
  await page.setViewportSize({ width: 1000, height: 600 })
  await shoot(`small-${name}`)
  await page.locator('#replay').click()
  await shoot(`replay-small-${name}`)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(200)
  await page.locator('#replay').click()
  await shoot(`replay-${name}`)
  await page.keyboard.press('Escape')
}
try {
  await film(1920, 1080, async (page, shoot, hold, back) => {
    await sizes(page, shoot, 'wide')
    await hold(1, 'end', -90)
    await shoot('end')
    for (const theme of ['light', 'coffee', 'glass', 'dark']) {
      await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      if (theme !== 'dark') await shoot(theme)
    }
    await back()
    await hold(1, 'start', 80)
    await shoot('start')
    await back()
    await hold(1, 'end', 300)
    await shoot('stop')
    await back()
    await hold(1, 'end', -250)
    await shoot('snap')
    if (await page.locator('#snap-at').isHidden()) throw new Error('snap.png: no snap line')
    await back()
    const b = await page.locator('#strips > div').nth(0).boundingBox()
    await page.mouse.click(b.x + b.width / 3, b.y + 10)
    await page.keyboard.press('ControlOrMeta+b')
    await page.locator('#strips > div').nth(2).waitFor()
    await shoot('split')
    await page.keyboard.press('Shift+BracketRight')
    await page.keyboard.press('Shift+Comma')
    await shoot('picked')
    await page.locator('#menus').getByRole('menuitem', { name: 'Edit', exact: true }).click()
    await shoot('menu')
  })
  await film(1080, 1920, (page, shoot) => sizes(page, shoot, 'tall'))
} finally {
  dropEnv()
}
