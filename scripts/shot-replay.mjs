// A Replay build (#78) Frame by Frame on the Crew's own clock, at 1440 x 900, in the wide and the 9:16 window.
// Usage: node scripts/shot-replay.mjs [outDir] [wide|tall|both] [--clip] [--looks]   (default: test-results/replay both). Build first.
// --looks: a few moments in the smallest window (1000 x 700) and in Light, Coffee and Glass, as {wide,tall}-{small,light,coffee,glass}-<s>.png.
// Writes: {wide,tall}-<seconds since the key>.png, and with --clip {wide,tall}.mp4 at 30 fps (needs ffmpeg). Prints the script time.
import { _electron as electron } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const [clip, looks] = ['--clip', '--looks'].map((a) => process.argv.includes(a))
const out = resolve(args[0] ?? 'test-results/replay')
mkdirSync(out, { recursive: true })

const FILM = [['empty', '#12100e', '#f6f2ea', 1.3], ['return', '#f0a726', '#12100e', 1.2], ['crew', '#f4ecd8', '#12100e', 1.6], ['beat', '#12100e', '#ecc94b', 1.4], ['cup', '#1f5a44', '#f6f2ea', 1.7], ['pages', '#f4ecd8', '#c8502c', 1.5], ['cut', '#c8502c', '#f6f2ea', 0.9]]
const scene = ([word, bg, ink, total], w, h) => `<!doctype html>
<canvas id="c" width="${w}" height="${h}"></canvas>
<script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = ${total}
window.PARTS = [
  { lane: 'light', label: '${bg}', from: 0, to: ${total}, color: '${bg}' },
  { lane: 'type', label: '${word}', from: 0.1, to: ${total * 0.8}, ease: 'pop', box: { x: ${w * 0.09}, y: ${h / 2 - w * 0.14}, w: ${w * 0.72}, h: ${w * 0.19} } },
  { lane: 'type', label: 'second line', from: ${total * 0.45}, to: ${total}, box: { x: ${w * 0.1}, y: ${h * 0.6}, w: ${w * 0.4}, h: ${h * 0.1} } },
  { lane: 'layout', label: 'keycap', from: 0.3, to: ${total - 0.1}, box: { x: ${w * 0.6}, y: ${h * 0.6}, w: ${w * 0.3}, h: ${h * 0.25} } },
  { lane: 'camera', label: 'push in', from: 0, to: ${total * 0.6}, ease: 'settle' },
]
window.EVENTS = [{ name: 'hit', t: 0.1 }, { name: 'out', t: ${total * 0.8} }]
window.renderAt = (t) => {
  g.fillStyle = '${bg}'; g.fillRect(0, 0, ${w}, ${h})
  g.fillStyle = '${ink}'; g.font = '900 ${Math.round(w / 6)}px Helvetica'; g.fillText('${word}', ${w / 10} + 40 * t, ${h / 2})
  g.font = '500 ${Math.round(w / 20)}px Helvetica'; g.fillText('second line', ${w / 10}, ${h * 0.68}); g.fillRect(${w * 0.6}, ${h * 0.6}, ${w * 0.3}, ${h * 0.25})
}
</script>
`
const wav = (seconds) => { // a click on every half second
  const n = Math.round(seconds * 8000)
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(26000 * Math.exp(-(i % 4000) / 500) * Math.sin(i / 3)), 44 + i * 2)
  return b
}
const STILLS = [0, 0.2, 0.45, 0.7, 0.8, 1.5, 2.6, 2.7, 2.8, 4, 6.5, 6.9, 7.2, 7.35, 7.45, 7.55, 7.7, 8.1]
const LOOKS = [0, 0.45, 2.7, 4.1, 7.45, 8.1]
const END = 9 // s: past the start of the film, with the last ones home

async function shootFilm(shape, w, h) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-replay-'))
  const userData = mkdtempSync(join(tmpdir(), 'kapecut-replay-user-'))
  const frames = mkdtempSync(join(tmpdir(), 'kapecut-replay-frames-'))
  for (const s of FILM) writeFileSync(join(dir, `${s[0]}.html`), scene(s, w, h))
  writeFileSync(join(dir, 'beat.wav'), wav(9.5))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'one_key', size: { w, h }, fps: 60, scenes: FILM.map(([word]) => `${word}.html`), audio: [{ file: 'beat.wav', start: 0 }] }))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#replay:enabled').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(700) // fonts settle
    await page.evaluate(() => {
      window.kapecutCrew.hold(true)
      window.scenesMs = 0 // what the film's own renderAt takes, so the replay's part can be told apart
      for (const { contentWindow: w } of document.querySelectorAll('#stage iframe')) {
        const draw = w.renderAt
        w.renderAt = (t) => {
          const from = performance.now()
          draw(t)
          window.scenesMs += performance.now() - from
        }
      }
    })
    await page.locator('#replay').click()
    await page.locator('#replay-stage .key').waitFor() // the pictures are made
    const took = []
    const pass = async (n) => took.push(...(await page.evaluate(async (n) => {
      const ms = []
      // One a real Frame, so each starts from a page that is laid out, as in use
      for (let i = 0; i < n; i++) {
        await new Promise(requestAnimationFrame)
        window.scenesMs = 0
        window.kapecutCrew.frame(1 / 60)
        ms.push(window.kapecutCrew.stats().scriptMs - window.scenesMs)
      }
      return ms
    }, n)))
    await pass(20)
    took.length = 0
    let at = 0
    const to = async (s) => {
      const n = Math.round(s * 60) - at
      at += n
      if (n) await pass(n)
    }
    await page.locator('#replay-stage .key').click()
    let shots = 0
    if (looks) {
      for (const look of ['small', 'light', 'coffee', 'glass']) {
        await page.setViewportSize(look === 'small' ? { width: 1000, height: 700 } : { width: 1440, height: 900 })
        await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), look === 'small' ? 'dark' : look)
        await page.waitForTimeout(300)
        await page.keyboard.press('Escape')
        await page.evaluate(() => { for (let i = 0; i < 300; i++) window.kapecutCrew.frame(1 / 60) }) // the last cursors go home
        if (look === 'small') {
          // One Scene slow to draw: the Stage says it is getting ready
          await page.evaluate(() => {
            const w = document.querySelectorAll('#stage iframe')[3].contentWindow
            const draw = w.renderAt
            w.renderAt = async (t) => (await new Promise((r) => setTimeout(r, 1500)), (w.renderAt = draw)(t))
          })
          await page.keyboard.press('r')
          await page.waitForTimeout(700)
          await page.screenshot({ path: join(out, `${shape}-getting-ready.png`) })
        } else await page.keyboard.press('r')
        await page.locator('#replay-stage .key').waitFor()
        await page.screenshot({ path: join(out, `${shape}-${look}-key.png`) })
        at = 0
        await page.locator('#replay-stage .key').click()
        for (const s of LOOKS) (await to(s), await page.screenshot({ path: join(out, `${shape}-${look}-${s.toFixed(2)}.png`) }))
      }
    } else if (clip) for (let i = 0; i <= END * 30; i++) (await to(i / 30), await page.screenshot({ path: join(frames, `${String(shots++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 90 }))
    else for (const s of STILLS) (await to(s), await page.screenshot({ path: join(out, `${shape}-${s.toFixed(2)}.png`) }))
    took.sort((a, b) => a - b)
    console.log(`${shape}: script a Frame, less the Scenes' own drawing: median ${took[took.length >> 1].toFixed(2)} ms, 95% ${took[Math.floor(took.length * 0.95)].toFixed(2)} ms, most ${took.at(-1).toFixed(2)} ms`)
    if (clip) {
      const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(frames, '%04d.jpg'), '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', join(out, `${shape}.mp4`)], { stdio: 'inherit' })
      if (made.status !== 0) throw new Error('ffmpeg could not make the clip')
    }
  } finally {
    await app.close()
    for (const d of [dir, userData, frames]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
try {
  if (args[1] !== 'tall') await shootFilm('wide', 1920, 1080)
  if (args[1] !== 'wide') await shootFilm('tall', 1080, 1920)
} finally {
  dropEnv()
}
