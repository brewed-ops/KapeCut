// Screenshots of both windows (docs/design/editor-layout.md) at 1440 x 900, 1280 x 720 and 1000 x 600: a 9:16 and a 16:9
// film with Parts, a sound and two Notes. Usage: npm run shot:sizes -- [outDir]   (default: test-results/sizes). Build first.
// Writes: {tall,wide}-{1440,1280,1000}.png, -1000-motion.png and -1000-notes.png (those tabs), -1000-note.png (a Note being typed),
// -1000-not-connected.png, and tall-1440-{light,coffee,glass}.png.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/sizes')
mkdirSync(out, { recursive: true })

const FILM = [['empty', '#12100e', '#f6f2ea', 1.3], ['return', '#f0a726', '#12100e', 1.2], ['crew', '#f4ecd8', '#12100e', 1.6], ['beat', '#12100e', '#ecc94b', 1.4], ['cup', '#1f5a44', '#f6f2ea', 1.7], ['pages', '#f4ecd8', '#c8502c', 1.5], ['cut', '#c8502c', '#f6f2ea', 0.9]]
const scene = ([word, bg, ink, total], w, h) => `<!doctype html>
<canvas id="c" width="${w}" height="${h}"></canvas>
<script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = ${total}
window.PARTS = [
  { lane: 'light', label: '${bg}', from: 0, to: ${total}, color: '${bg}' },
  { lane: 'type', label: '${word}', from: 0.1, to: ${total * 0.8}, ease: 'pop' },
  { lane: 'layout', label: 'keycap', from: 0.3, to: ${total - 0.1} },
  { lane: 'camera', label: 'push in', from: 0, to: ${total * 0.6}, ease: 'settle' },
]
window.EVENTS = [{ name: 'hit', t: 0.1 }, { name: 'out', t: ${total * 0.8} }]
window.renderAt = (t) => {
  g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h})
  g.fillStyle = '${ink}'; g.font = '900 ${Math.round(w / 5)}px Helvetica'; g.fillText('${word}', ${w / 10} + 40 * t, ${h / 2})
}
</script>
`
// A click on every half second, as a 16-bit mono WAV.
const wav = (seconds) => {
  const n = seconds * 8000
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(26000 * Math.exp(-(i % 4000) / 500) * Math.sin(i / 3)), 44 + i * 2)
  return b
}
const note = (n, text, more) => ({ n, text, done: false, scene: 'return.html', sceneTime: 0.7, time: 2, frame: 120, created: '2026-01-01T00:00:00.000Z', updated: '2026-01-01T00:00:00.000Z', ...more })

async function shootFilm(shape, w, h) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-sizes-'))
  const userData = mkdtempSync(join(tmpdir(), 'kapecut-sizes-user-'))
  for (const s of FILM) writeFileSync(join(dir, `${s[0]}.html`), scene(s, w, h))
  writeFileSync(join(dir, 'beat.wav'), wav(9))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 60, scenes: FILM.map(([word]) => `${word}.html`), audio: [{ file: 'beat.wav', start: 0 }] }))
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ version: 1, next: 3, notes: [note(1, 'Bigger, and hold it longer', { point: { x: w * 0.4, y: h * 0.3 } }), note(2, 'Slower here', { range: { start: 2, end: 3.5 } })] }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    const shoot = async (name) => (await page.waitForTimeout(400), await page.screenshot({ path: join(out, `${shape}-${name}.png`) }), console.log(join(out, `${shape}-${name}.png`)))
    await page.setViewportSize({ width: 1000, height: 600 })
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#connect').waitFor()
    await page.locator('#scrub').evaluate((el) => ((el.value = '2'), el.dispatchEvent(new Event('input'))))
    await shoot('1000-not-connected')
    mkdirSync(join(dir, '.kapecut'))
    writeFileSync(join(dir, '.kapecut', 'agent.json'), JSON.stringify({ version: 1, connected: new Date().toISOString() }))
    await page.locator('#connect').waitFor({ state: 'hidden', timeout: 15_000 })
    for (const [width, height] of [[1440, 900], [1280, 720], [1000, 600]]) {
      await page.setViewportSize({ width, height })
      await shoot(width)
    }
    await page.getByRole('tab', { name: 'Motion' }).click()
    await shoot('1000-motion')
    await page.getByRole('tab', { name: 'Notes' }).click()
    await shoot('1000-notes')
    await page.keyboard.press('n')
    const marks = await page.locator('#marks').boundingBox()
    await page.mouse.click(marks.x + marks.width * 0.8, marks.y + marks.height * 0.7)
    await page.locator('#note-pop textarea').fill('Lands here')
    await shoot('1000-note')
    await page.keyboard.press('Escape')
    if (shape === 'tall') {
      await page.setViewportSize({ width: 1440, height: 900 })
      for (const theme of ['light', 'coffee', 'glass']) {
        await page.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
        await shoot(`1440-${theme}`)
      }
    }
  } finally {
    await app.close()
    for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
try {
  await shootFilm('tall', 1080, 1920)
  await shootFilm('wide', 1920, 1080)
} finally {
  dropEnv()
}
