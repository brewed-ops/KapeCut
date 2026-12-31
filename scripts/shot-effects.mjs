// Screenshots of the Effects tab (ADR 0032). Usage: node scripts/shot-effects.mjs [outDir]   (default: test-results/effects).
// Build first. Writes: transitions.png, effects.png (two on a Scene, one open), over.png (one over the film, its row on the Timeline), colour.png,
// {light,coffee,glass}.png, small.png (1000 x 600) and tall.png.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'

const out = resolve(process.argv[2] ?? 'test-results/effects')
mkdirSync(out, { recursive: true })

const scene = (w, h, back, ball, text) => `<canvas id="c" width="${w}" height="${h}"></canvas><script>
window.TOTAL = 4
const g = document.getElementById('c').getContext('2d')
window.renderAt = (t) => {
  const sky = g.createLinearGradient(0, 0, 0, ${h}); sky.addColorStop(0, '${back}'); sky.addColorStop(1, '#12100e')
  g.fillStyle = sky; g.fillRect(0, 0, ${w}, ${h})
  g.fillStyle = '${ball}'; g.beginPath(); g.arc(${w} * (0.35 + t * 0.06), ${h * 0.4}, ${Math.min(w, h) * 0.2}, 0, 7); g.fill()
  g.fillStyle = '#f4ecd8'; g.font = '900 ${Math.min(w, h) * 0.13}px Helvetica'; g.fillText('${text}', ${w * 0.08}, ${h * 0.86})
}
</script>`
async function film(w, h, run) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-effects-film-'))
  for (const [file, back, ball, text] of [['return.html', '#b4472a', '#f0a726', 'One key'], ['cup.html', '#27443c', '#f4ecd8', 'One cup'], ['end.html', '#4a5f8f', '#e0b04a', 'Done']]) writeFileSync(join(dir, file), scene(w, h, back, ball, text))
  const scenes = [
    { file: 'return.html', to: 3, color: { look: 'golden', strength: 0.6 } },
    { file: 'cup.html', from: 0.5, to: 3, join: { kind: 'whip', length: 0.5, side: 'left' }, effects: [{ kind: 'zoom-in' }, { kind: 'vignette', amount: 0.4 }] },
    { file: 'end.html', from: 0.5, join: { kind: 'circle', length: 0.6 } },
  ]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 30, scenes, effects: [{ kind: 'grain', start: 1, end: 6 }, { kind: 'leak', start: 5, end: 8 }] }))
  const app = await launch(dir)
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#scrub').evaluate((el) => (Object.assign(el, { step: 'any', value: '4' }), el.dispatchEvent(new Event('input'))))
    await run(page, async (name) => {
      await page.mouse.move(700, 300) // off the tiles, which stand still then
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(out, `${name}.png`) })
      console.log(join(out, `${name}.png`))
    })
  } finally {
    await app.close()
  }
}
await film(1920, 1080, async (page, shoot) => {
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text()))
  const pageOf = (name) => page.locator('#rail').getByRole('tab', { name }).click()
  await page.keyboard.press('e')
  await shoot('transitions')
  await pageOf('Effects')
  await page.locator('#strips > div').first().click({ position: { x: 30, y: 10 } })
  await page.locator('#controls-pages [data-page="effects"]').click()
  await page.locator('#controls .fx-name').first().click()
  await shoot('effects')
  await page.locator('#stretch-lane button').first().click()
  await shoot('over')
  await pageOf('Colour')
  await shoot('colour')
  for (const theme of ['light', 'coffee', 'glass', 'dark']) {
    await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
    if (theme !== 'dark') await shoot(theme)
  }
  await pageOf('Transitions')
  await page.setViewportSize({ width: 1000, height: 600 })
  await shoot('small')
})
await film(1080, 1920, async (page, shoot) => {
  await page.keyboard.press('e')
  await shoot('tall')
})
