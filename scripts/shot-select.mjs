// Screenshots of the Timeline's selection (#94). Usage: node scripts/shot-select.mjs [outDir]   (default: test-results/select). Build first.
// Writes: picked-{dark,light,coffee,glass}.png (Strips, one that is off and a sound picked, a page not in the film under the
// Scenes grid), around.png (a drag around things), focus.png (a Strip with the focus), menu.png (Edit), small.png and small-end.png (1000 x 600, the menu at its top and its end), tall.png (9:16).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'
import { wav } from '../src/e2e/wav.ts'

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
const sound = (i) => Math.sin(i / 3) * 14000 * Math.abs(Math.sin(i / 2500))

async function film(w, h, run) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-select-film-'))
  for (const [file, bg] of [['return', '#f0a726'], ['cup', '#f4ecd8'], ['steam', '#9fc5b1'], ['old-opening', '#c9a0dc']]) writeFileSync(join(dir, `${file}.html`), scene(w, h, bg, file))
  for (const [file, s] of [['voice.wav', 3], ['click.wav', 0.6]]) writeFileSync(join(dir, file), wav(s, sound))
  const scenes = ['return.html', 'cup.html', { file: 'steam.html', off: true }, { file: 'cup.html', from: 0.5, speed: 1.5 }, 'steam.html']
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes, audio: [{ file: 'voice.wav', start: 0.5 }, { file: 'click.wav', start: 4 }] }))
  const app = await launch(dir)
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#lanes .lane > svg').nth(1).waitFor()
    await run(page, async (name) => (await page.waitForTimeout(400), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`))))
  } finally {
    await app.close()
  }
}
const pickSome = async (page) => {
  await page.locator('#strips > div').nth(1).click()
  for (const el of [page.locator('#strips > div').nth(2), page.locator('#strips > div').nth(3), page.locator('#lanes .lane').nth(1)]) await el.click({ modifiers: [MOD] })
}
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
