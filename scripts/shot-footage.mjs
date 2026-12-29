// Screenshots of the user's own clips (#114, ADR 0017). Usage: node scripts/shot-footage.mjs [outDir]   (default: test-results/footage).
// Build first. Writes, each in dark and light: copying (the line with its bar and Stop), making (one KapeCut cannot play is made ready), added (three clips in, one refused by name),
// timeline (their voices in one row under the Scenes, the second one cut in two, and music in its own), mixed (one of two voices in the row muted), picked (a voice picked and moved: why it stays); and small.png
// (1000 x 600, copying). The clips are drawn here.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/footage')
mkdirSync(out, { recursive: true })
const [dir, src, userData] = ['film', 'src', 'user'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-footage-${n}-`)))
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args])
const make = (name, colours) => ffmpeg('-f', 'lavfi', '-i', `gradients=s=360x640:r=30:d=6:${colours}:speed=0.02`, '-f', 'lavfi', '-i', "aevalsrc='0.6*sin(900*t)*pow(abs(sin(2.6*t))\\,3)*(0.4+0.6*abs(sin(0.9*t)))':d=6", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(src, name))
make('morning-coffee.mp4', 'c0=0xf0a726:c1=0x5a2d0c')
make('at-the-counter.mov', 'c0=0x2f6f6a:c1=0xf4ecd8')
writeFileSync(join(src, 'half-sent.mp4'), Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(900)]))
ffmpeg('-i', join(src, 'morning-coffee.mp4'), '-an', '-c:v', 'mpeg2video', join(src, 'old-camera.mov'))
const page = (clip) => `<!doctype html><canvas id="c" width="1080" height="1920"></canvas><script src="/kc-video.js"></script><script>
const g = document.getElementById('c').getContext('2d')
const me = kcVideo('footage/${clip}')
window.TOTAL = 6
window.ready = me.ready
window.PARTS = [{ lane: 'layout', label: 'clip', from: 0, to: 6 }]
window.renderAt = async (t) => g.drawImage(await me.frameAt(t), 0, 0, 1080, 1920)
</script>`
const save = (more) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'my_shop', size: { w: 1080, h: 1920 }, fps: 30, platforms: ['tiktok'], ...more }))
writeFileSync(join(dir, 'plain.html'), '<!doctype html><canvas id="c" width="1080" height="1920"></canvas><script>window.TOTAL = 2; window.renderAt = () => { const g = document.getElementById("c").getContext("2d"); g.fillStyle = "#2a211b"; g.fillRect(0, 0, 1080, 1920) }</script>')
save({ scenes: ['plain.html'] })
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
try {
  const win = await app.firstWindow()
  await win.setViewportSize({ width: 1440, height: 900 })
  await win.locator('#export:enabled').waitFor({ timeout: 30_000 })
  const shoot = async (name) => (await win.waitForTimeout(300), await win.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
  const both = async (name) => {
    for (const theme of ['light', 'dark']) {
      await win.locator(`input[name="theme"][value="${theme}"]`).evaluate((el) => el.click())
      await shoot(`${name}-${theme}`)
    }
  }
  // As main tells it: a real copy is over too soon for a picture.
  const progress = (p) => app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('footage:progress', p), p)
  await progress({ name: 'at-the-counter.mov', at: 2, of: 5, done: 0.37 })
  await both('copying')
  await progress({ name: 'at-the-counter.mov', at: 2, of: 5, done: 0.52, making: true })
  await both('making')
  await win.setViewportSize({ width: 1000, height: 600 })
  await shoot('small')
  await win.setViewportSize({ width: 1440, height: 900 })
  await progress(null)

  await app.evaluate(({ dialog }, filePaths) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths })), ['morning-coffee.mp4', 'half-sent.mp4', 'old-camera.mov', 'at-the-counter.mov'].map((f) => join(src, f)))
  await win.locator('#files-add').click()
  await win.locator('#files-status', { hasText: 'Not added' }).waitFor({ timeout: 60_000 })
  await both('added')

  for (const [f, clip] of [['a.html', 'morning-coffee.mp4'], ['b.html', 'at-the-counter.mov']]) writeFileSync(join(dir, f), page(clip))
  const voice = (name, scene) => ({ file: `footage/${name}.voice.flac`, scene, start: 0, volume: 1 })
  ffmpeg('-f', 'lavfi', '-i', "aevalsrc='0.3*sin(440*t)*(0.6+0.4*sin(3*t))':d=9", join(dir, 'music.wav'))
  const cut = (muted) => save({ scenes: ['a.html', { file: 'b.html', to: 2.4 }, { file: 'b.html', from: 3.6 }], audio: [voice('morning-coffee', 'a.html'), { ...voice('at-the-counter', 'b.html'), ...(muted && { muted }) }, { file: 'music.wav', start: 0, volume: 0.4 }] })
  cut(false)
  await win.locator('#strips > div').nth(2).waitFor({ timeout: 30_000 })
  await win.locator('#lanes .voice .lane > svg').nth(2).waitFor({ timeout: 30_000 })
  await both('timeline')
  cut(true)
  await win.locator('#tl-labels [aria-pressed="mixed"]').waitFor()
  await both('mixed')
  cut(false)
  await win.locator('#tl-labels [aria-pressed="mixed"]').waitFor({ state: 'detached' })
  await win.locator('#lanes .lane').nth(1).click({ position: { x: 60, y: 8 } })
  await win.keyboard.press('ArrowRight')
  await both('picked')
} finally {
  await app.close()
  for (const d of [dir, src, userData]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
