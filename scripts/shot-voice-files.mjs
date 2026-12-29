// Screenshots of a voice recording added as a sound file (ADR 0023). Usage: npm run build && node scripts/shot-voice-files.mjs [outDir]   (default: test-results/voice-files)
// Writes, each at 1280 x 900 and at 1000 x 600 (-min): files (the box From scratch, a voice and music), question (the captions question), film (captions in a Scene), library and library-over (its tile, and under the pointer).
// Prints where the Library tile's buttons are. The words are written here: nothing is fetched, nothing is heard.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE
const out = resolve(process.argv[2] ?? 'test-results/voice-files')
mkdirSync(out, { recursive: true })
const dropEnv = readyEnv()
const root = mkdtempSync(join(tmpdir(), 'kapecut-voice-shot-'))
const [empty, film] = ['new', 'Lumen'].map((n) => join(root, n))
for (const d of [empty, join(film, 'footage'), join(film, '.kapecut')]) mkdirSync(d, { recursive: true })
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
const [voice, music] = ['my-voice.m4a', 'soft-music.mp3'].map((f) => join(root, f))
// A pitch that glides in syllables, as a voice has, and two notes that stay.
ffmpeg('-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*(150*t+9*sin(5*t)))*gt(sin(9*t)+0.6*sin(5.3*t),0)':d=6:s=44100", voice)
ffmpeg('-f', 'lavfi', '-i', 'sine=d=12:f=220', '-f', 'lavfi', '-i', 'sine=d=12:f=277', '-filter_complex', 'amix', music)
const REC = 'footage/my-voice.m4a'
cpSync(voice, join(film, REC))
cpSync(music, join(film, 'footage/soft-music.mp3'))
cpSync('skills/kapecut/kc-parts.js', join(film, 'kc-parts.js'))
const scenes = ['hello.html', 'shop.html', 'close.html']
for (const [i, name] of scenes.entries()) writeFileSync(join(film, name), `<canvas id="c"></canvas><script src="kc-parts.js"></script><script>
  const k = Number(new URLSearchParams(location.search).get('scale')) || 1, c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(540 * k), height: 2 * Math.round(960 * k) }), g = c.getContext('2d'); g.scale(k, k)
  window.TOTAL = 2
  window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0 }], () => { const f = g.createLinearGradient(0, 0, 1080, 1920); f.addColorStop(0, '${['#27443c', '#3a2c4d', '#4a2a22'][i]}'); f.addColorStop(1, '#d98c4a'); g.fillStyle = f; g.fillRect(0, 0, 1080, 1920) })
</script>`)
const words = 'Hi, I am Mia, and this is Lumen. I pour every candle by hand.'.split(' ').map((w, i) => [w, 0.2 + i * 0.4, 0.55 + i * 0.4])
const { size: bytes } = statSync(join(film, REC))
writeFileSync(join(film, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [REC]: { bytes, words } } }))
writeFileSync(join(film, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [], files: [{ file: REC, kind: 'sound', name: 'my-voice.m4a', seconds: 6, voice: true }, { file: 'footage/soft-music.mp3', kind: 'sound', name: 'soft-music.mp3', seconds: 12, voice: false }] }))
writeFileSync(join(film, 'project.json'), JSON.stringify({ name: 'Lumen', size: { w: 1080, h: 1920 }, fps: 30, platforms: ['tiktok'], scenes, audio: [{ file: REC, start: 0, volume: 1 }, { file: 'footage/soft-music.mp3', start: 0, volume: 0.18 }], captions: { accent: '#ffc65c', ground: '#1d1410' } }))

async function withApp(project, run) {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${mkdtempSync(join(root, 'user-'))}`], env: { ...process.env, KAPECUT_PROJECT: project } })
  try {
    const page = await app.firstWindow()
    const all = async (name, before = async () => {}) => {
      for (const [size, width, height] of [['-min', 1000, 600], ['', 1280, 900]]) {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(500)
        await before()
        await page.screenshot({ path: join(out, `${name}${size}.png`) })
      }
      console.log(name)
    }
    await run({ app, page, all })
  } finally {
    await app.close()
  }
}
try {
  await withApp(empty, async ({ app, page, all }) => {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 30_000 })
    await page.locator('#brief-notes').fill('My candle shop. Put the words I say on screen.')
    await app.evaluate(({ dialog }, filePaths) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths })), [voice, music])
    await page.locator('[data-box="footage"] .drop').click()
    await page.locator('[data-box="footage"].has:not(.busy)').waitFor({ timeout: 60_000 })
    await all('files', () => page.locator('[data-box="footage"]').scrollIntoViewIfNeeded())
    await all('question', () => page.locator('.captions-ask').scrollIntoViewIfNeeded())
  })
  await withApp(film, async ({ page, all }) => {
    await page.locator('#export:not([disabled])').waitFor({ timeout: 30_000 })
    await page.locator('#part-lanes button').filter({ hasText: 'Mia' }).first().click()
    await all('film')
    await page.keyboard.press('Escape')
    const tile = page.locator(`#file-list li[data-file="${REC}"]`)
    await all('library', () => page.mouse.move(600, 300))
    await all('library-over', async () => {
      await tile.hover({ position: { x: 20, y: 55 }, force: true }).catch(() => tile.hover({ force: true }))
      await page.waitForTimeout(200)
      console.log(await tile.evaluate((li) => [li, ...li.querySelectorAll('button')].map((e) => { const r = e.getBoundingClientRect(); return `${e.className || e.tagName} ${[r.x, r.y, r.width, r.height].map(Math.round)}` })))
    })
  })
} finally {
  dropEnv()
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
}
