// Screenshots of the wide window (docs/design/editor-layout.md) with a 16:9 film at 1440 x 900, to hold beside the prototype.
// Usage: npm run shot:wide -- [outDir]   (default: test-results/wide). Build first. The film is made here, in a temp folder.
// Writes: empty.png (no Project), set-up.png (an empty folder), wide.png and wide-{light,coffee,glass,system}.png,
// playing.png, notes.png (a point and a span), scene-error.png, audio.png (12 Audio files) and audio-end.png (its last
// lanes), library.png (a tile of each kind, one with the mouse on it), scene-drag.png (a Scene dragged: where it lands),
// code-changed.png (a save just marked its lines), code-long.png (a cut line, scrolled down) and code-gone.png (the
// Scene's file deleted), long.png (30 Scenes) and laptop.png (the same at 1280 x 720, both grids scrolled),
// not-connected.png, small.png (1000 x 600), parts-zoom.png (zoomed in, a clip focused), motion.png (a Part's easing on its curve, and the offer to make it editable), parts-hidden.png, parts-odd.png
// (long labels, three rows of Parts that are on together, slivers, 200 Parts), win32.png (the app's own window buttons).
import { _electron as electron } from '@playwright/test'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/wide')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), 'kapecut-wide-'))
const empty = mkdtempSync(join(tmpdir(), 'kapecut-wide-empty-'))
const userData = mkdtempSync(join(tmpdir(), 'kapecut-wide-user-'))

const FILM = [['empty', '#12100e', '#f6f2ea', 1.3], ['key', '#f0a726', '#12100e', 1.2], ['crew', '#f4ecd8', '#12100e', 1.6], ['beat', '#12100e', '#ecc94b', 1.4], ['cup', '#1f5a44', '#f6f2ea', 1.7], ['pages', '#f4ecd8', '#c8502c', 1.5], ['code', '#1b1815', '#7ccf9b', 1.3], ['cut', '#c8502c', '#f6f2ea', 0.9], ['logo', '#12100e', '#f0a726', 2]]
const partsOf = (word, bg, total) => [
  { lane: 'light', label: bg, from: 0, to: total, color: bg },
  { lane: 'type', label: word, from: 0.1, to: total * 0.8, box: { x: 130, y: 280, w: 900, h: 260 }, ease: 'pop' },
  { lane: 'type', label: 'gets to work', from: total * 0.5, to: total - 0.05 },
  ...(total > 1.3 ? [{ lane: 'layout', label: 'keycap', from: 0.3, to: total - 0.1 }, { lane: 'camera', label: 'push in', from: 0, to: total * 0.6, ease: 'settle' }] : []),
]
const scene = (word, bg, ink, total, parts = partsOf(word, bg, total)) => `<!doctype html><canvas id="c" width="1920" height="1080"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = ${total}
window.PARTS = ${JSON.stringify(parts)}
window.EVENTS = [{ name: 'hit', t: 0.1 }, { name: 'out', t: ${total * 0.8} }]
window.renderAt = (t) => {
  g.fillStyle = '${bg}'; g.fillRect(0, 0, 1920, 1080)
  g.fillStyle = '${ink}'; g.font = '900 260px Helvetica'; g.fillText('${word}', 130 + 60 * t, 480)
}
</script>`
for (const [word, ...rest] of FILM) writeFileSync(join(dir, `${word}.html`), scene(word, ...rest))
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
writeFileSync(join(dir, 'beat.wav'), wav(12))
for (const f of ['logo.png', 'mark.png']) copyFileSync(resolve('resources/logo/kapecut-256.png'), join(dir, f))
for (const f of ['brief.pdf', 'Geist-Black.woff2', 'lines.json']) writeFileSync(join(dir, f), f)
const project = (scenes, audio) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w: 1920, h: 1080 }, fps: 60, scenes, audio }))
const SCENES = FILM.map(([word]) => `${word}.html`)
const BEAT = [{ file: 'beat.wav', start: 0 }]
project(SCENES, BEAT)
const connect = () => (mkdirSync(join(dir, '.kapecut'), { recursive: true }), writeFileSync(join(dir, '.kapecut', 'agent.json'), JSON.stringify({ version: 1, connected: new Date().toISOString() })))
const WIDE = { width: 1440, height: 900 }

const shoot = async (page, name) => (await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
const launch = async (folder) => {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: folder } })
  const page = await app.firstWindow()
  await page.setViewportSize(WIDE)
  return { app, page }
}
const closed = async (folder, ready, name) => {
  const { app, page } = await launch(folder)
  try {
    if (folder) await page.locator("#new [data-way='scratch']").click({ timeout: 30_000 }) // past the first screen of a new Project
    if (folder) await page.locator('#pick-blank').click({ timeout: 30_000 }) // past the style screen (shot-style.mjs)
    await page.locator(ready).waitFor({ timeout: 30_000 })
    await page.waitForTimeout(700) // fonts settle
    await shoot(page, name)
  } finally {
    await app.close()
  }
}
const seek = (page, t) => page.locator('#scrub').evaluate((el, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
try {
  await closed('', '#stage .error .model-warning', 'empty')
  await closed(empty, '.set-up', 'set-up')
  const { app, page } = await launch(dir)
  try {
    await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
    await page.locator('#connect').waitFor()
    await page.waitForTimeout(700)
    await shoot(page, 'not-connected')
    connect()
    await page.locator('#connect').waitFor({ state: 'hidden', timeout: 15_000 })
    await seek(page, 2.766)
    await page.waitForTimeout(400)
    await shoot(page, 'wide')
    // Settings' own radio, clicked with the panel shut. System is Dark or Light by the OS.
    const theme = (name) => page.locator(`input[name="theme"][value="${name}"]`).evaluate((el) => el.click())
    for (const name of ['light', 'coffee', 'glass', 'system']) {
      await theme(name)
      await page.waitForTimeout(400)
      await shoot(page, `wide-${name}`)
    }
    await theme('dark')
    await page.keyboard.press('Space')
    await page.waitForTimeout(500)
    await shoot(page, 'playing')
    await page.keyboard.press('Space')

    const [stage, strips] = [await page.locator('#marks').boundingBox(), await page.locator('#strips').boundingBox()]
    await page.keyboard.press('n')
    await page.mouse.click(stage.x + stage.width * 0.4, stage.y + stage.height * 0.3)
    await page.locator('#note-pop textarea').fill('Bigger, and hold it longer')
    await page.keyboard.press('Enter')
    await page.locator('#note-pop').waitFor({ state: 'hidden' })
    await page.keyboard.press('n')
    await page.mouse.move(strips.x + strips.width * 0.5, strips.y + 10)
    await page.mouse.down()
    await page.mouse.move(strips.x + strips.width * 0.65, strips.y + 10, { steps: 4 })
    await page.mouse.up()
    await page.locator('#note-pop textarea').fill('Slower here')
    await page.waitForTimeout(500)
    await shoot(page, 'notes')
    await page.keyboard.press('Enter')
    await page.locator('#note-pop').waitFor({ state: 'hidden' })

    await page.evaluate(() => (document.documentElement.dataset.platform = 'win32'))
    await shoot(page, 'win32')
    await page.setViewportSize({ width: 1000, height: 600 })
    await page.waitForTimeout(300)
    await shoot(page, 'small')
    await page.evaluate((p) => (document.documentElement.dataset.platform = p), process.platform)
    await page.setViewportSize(WIDE)

    for (const f of ['voice.wav', 'not-a-picture.png']) writeFileSync(join(dir, f), f === 'voice.wav' ? wav(4) : f)
    await page.locator('#file-list li[data-file="voice.wav"] .pic path').first().waitFor()
    await page.locator('#file-list li[data-file="beat.wav"]').hover()
    await page.waitForTimeout(500)
    await shoot(page, 'library')
    const [from, to] = [await page.locator('#scene-list > li').nth(1).boundingBox(), await page.locator('#scene-list > li').nth(5).boundingBox()]
    await page.mouse.move(from.x + 10, from.y + 18)
    await page.mouse.down()
    await page.mouse.move(from.x + 18, from.y + 18, { steps: 3 })
    await page.mouse.move(to.x + 8, to.y + 12, { steps: 4 })
    await page.mouse.move(to.x + 9, to.y + 12) // a dragover arrives with the move after it
    await page.locator('#scene-list > .drop-before').waitFor({ state: 'attached' })
    await page.waitForTimeout(100)
    await shoot(page, 'scene-drag')
    await page.keyboard.press('Escape')
    await page.mouse.move(0, 0)
    await page.mouse.up()

    writeFileSync(join(dir, 'crew.html'), '<canvas id="c" width="300" height="300"></canvas><script>window.TOTAL=1.6;window.renderAt=()=>{}</script>')
    await page.locator('#strips .badge').waitFor({ timeout: 15_000 })
    await seek(page, 2.766)
    await page.waitForTimeout(400)
    await shoot(page, 'scene-error')
    writeFileSync(join(dir, 'crew.html'), scene(...FILM[2]))
    await page.locator('#strips .badge').waitFor({ state: 'detached', timeout: 15_000 })

    const crew = scene(...FILM[2])
    await page.locator('#code .changed').first().waitFor({ state: 'detached' }) // the fix above
    writeFileSync(join(dir, 'crew.html'), crew.replace('480)', '520)').replace('900 260px', '900 300px'))
    await page.locator('#code .changed').first().waitFor()
    await page.waitForTimeout(600)
    await shoot(page, 'code-changed')
    writeFileSync(join(dir, 'crew.html'), crew + '\n' + Array.from({ length: 5000 }, (_, i) => `<!-- line ${i} --><p class="${'wide '.repeat(i === 2500 ? 400 : 2)}">`).join('\n'))
    await page.locator('#code .changed').first().waitFor()
    await page.locator('#code .changed').first().waitFor({ state: 'detached' })
    await page.locator('#code-text').evaluate((el) => ((el.scrollTop = 2503 * 17), (el.scrollLeft = el.scrollWidth)))
    await page.waitForTimeout(400)
    await shoot(page, 'code-long')
    rmSync(join(dir, 'crew.html'))
    await page.locator('#code-problem').waitFor()
    await page.waitForTimeout(400)
    await shoot(page, 'code-gone')
    writeFileSync(join(dir, 'crew.html'), crew)
    await page.locator('#strips .badge').waitFor({ state: 'detached', timeout: 15_000 })

    await seek(page, 2.7)
    await page.waitForTimeout(400)
    await shoot(page, 'motion')
    await seek(page, 2.766)
    for (let i = 0; i < 3; i++) await page.locator('#zoom-in').click()
    await page.locator('#part-lanes button[aria-current]').first().focus()
    await shoot(page, 'parts-zoom')
    await page.locator('#zoom-fit').click()
    await page.locator('#part-lanes-toggle').click()
    await shoot(page, 'parts-hidden')
    await page.locator('#part-lanes-toggle').click()
    const odd = [
      ...Array.from({ length: 195 }, (_, i) => ({ lane: 'light', label: `n${i}`, from: i * 0.008, to: i * 0.008 + 0.008 })),
      { lane: 'type', label: '<b>A label that goes on</b> and on well past the end of any clip', from: 0, to: 1.6 },
      { lane: 'type', label: 'over it', from: 0.8, to: 1.2 },
      { lane: 'type', label: 'with it', from: 0.8, to: 1.6 },
      { lane: 'layout', label: 'a sliver', from: 0.5, to: 0.501 },
      { lane: 'camera', label: 'long', from: 0, to: 99 },
    ]
    writeFileSync(join(dir, 'crew.html'), scene(...FILM[2], odd))
    await page.locator('#part-lanes button', { hasText: 'over it' }).waitFor({ timeout: 15_000 })
    await page.waitForTimeout(300)
    await shoot(page, 'parts-odd')
    writeFileSync(join(dir, 'crew.html'), scene(...FILM[2]))
    await page.locator('#part-lanes button', { hasText: 'over it' }).waitFor({ state: 'detached', timeout: 15_000 })

    const sounds = Array.from({ length: 12 }, (_, i) => `sound-${i + 1}.wav`)
    for (const f of sounds) writeFileSync(join(dir, f), wav(2))
    project(SCENES, sounds.map((file, i) => ({ file, start: i })))
    await page.locator('#lanes > div').nth(11).waitFor({ timeout: 15_000 })
    await page.waitForTimeout(500)
    await shoot(page, 'audio')
    await page.locator('#tl-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
    await page.waitForTimeout(200)
    await shoot(page, 'audio-end')

    project(Array.from({ length: 30 }, (_, i) => SCENES[i % SCENES.length]), BEAT)
    await page.locator('#strips > div').nth(29).waitFor({ timeout: 15_000 })
    await page.waitForTimeout(1200)
    await shoot(page, 'long')
    await page.setViewportSize({ width: 1280, height: 720 })
    for (const list of ['#file-list', '#scene-list']) {
      await page.locator(list).hover()
      await page.mouse.wheel(0, 5000)
      await page.waitForTimeout(200)
    }
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    await shoot(page, 'laptop')
  } finally {
    await app.close()
  }
} finally {
  for (const d of [dir, empty, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
