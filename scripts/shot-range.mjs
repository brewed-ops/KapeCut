// Screenshots of the range, Loop and J K L (#93). Usage: node scripts/shot-range.mjs [outDir]   (default: test-results/range).
// Build first. Writes for the wide and the 9:16 window: {wide,tall}.png (a range, Loop on), {..}-back.png (playing backward at 8x),
// {..}-replay.png and {..}-replay-play.png (a Replay build at work, and playing), {..}-small.png (1000 x 600, a one Frame range);
// and from the wide one: snap.png (an edge caught), end.png (a range to the film's end), export.png (the question),
// menu.png, {light,coffee,glass}.png.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'
import { wav } from '../src/e2e/wav.ts'

const out = resolve(process.argv[2] ?? 'test-results/range')
mkdirSync(out, { recursive: true })

// A mono 16-bit WAV: `s` seconds of a tone that swells, at 8 kHz.
const sound = (i) => Math.sin(i / 4) * 20000 * Math.abs(Math.sin(i / 3000))
const scene = (w, h, bg) => `<!doctype html><canvas id="c" width="${w}" height="${h}"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 40
window.PARTS = [{ lane: 'layout', label: 'card', from: 0, to: 40 }, { lane: 'type', label: 'headline', from: 5, to: 25 }, { lane: 'camera', label: 'push in', from: 0, to: 12 }, { lane: 'light', label: 'amber', from: 0, to: 40, color: '${bg}' }]
window.EVENTS = [{ name: 'hit', t: 5 }]
window.renderAt = () => { g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#12100e'; g.font = '900 ' + ${Math.min(w, h)} * 0.16 + 'px Helvetica'; g.fillText('One key', ${w * 0.12}, ${h * 0.5}) }
</script>`

async function film(shape, w, h) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-range-film-'))
  for (const [file, bg] of [['return.html', '#f0a726'], ['cup.html', '#f4ecd8']]) writeFileSync(join(dir, file), scene(w, h, bg))
  writeFileSync(join(dir, 'music.wav'), wav(30, sound))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes: ['return.html', 'cup.html'], audio: [{ file: 'music.wav', start: 5 }], markers: [{ id: 'm1', time: 47, name: 'the drop' }] }))
  const app = await launch(dir)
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
  }
}
await film('wide', 1920, 1080)
await film('tall', 1080, 1920)
