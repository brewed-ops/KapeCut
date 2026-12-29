// Screenshots of captions (#120). Usage: npm run build && node scripts/shot-captions.mjs [outDir] [follow, scratch or film]   (default: test-results/captions, all)
// Writes, each in dark and light, at 1280 x 900 and at 1000 x 600 (-min): follow and scratch (the question, open), each with -yes, -no, -ready (what it needs is there) and -asked (in the row of its button); film (captions on the Stage, one picked);
// need, getting, stopped, hearing, silent, offline and both (with the video tools' line) under the header; settings. Main says each state here: nothing is fetched, nothing is heard.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/captions')
mkdirSync(out, { recursive: true })
const only = process.argv[3]
const dropEnv = readyEnv()
const root = mkdtempSync(join(tmpdir(), 'kapecut-captions-shot-'))
const [empty, film] = ['new', 'Lumen'].map((n) => join(root, n))
for (const d of [empty, join(film, 'footage'), join(film, '.kapecut')]) mkdirSync(d, { recursive: true })
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
const clip = join(root, 'candle-talk.mp4')
ffmpeg('-f', 'lavfi', '-i', 'gradients=s=540x960:r=30:d=8:c0=0x27443c:c1=0xd98c4a:speed=0.015', '-f', 'lavfi', '-i', 'sine=d=8:f=200', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip)
const VOICE = 'footage/candle-talk.voice.flac'
cpSync(clip, join(film, 'footage/candle-talk.mp4'))
ffmpeg('-i', clip, '-vn', join(film, VOICE))
cpSync('skills/kapecut/kc-parts.js', join(film, 'kc-parts.js'))
writeFileSync(join(film, 'talk.html'), `<canvas id="c"></canvas><script src="kc-parts.js"></script><script>
  const k = Number(new URLSearchParams(location.search).get('scale')) || 1, c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(540 * k), height: 2 * Math.round(960 * k) }), g = c.getContext('2d'); g.scale(k, k)
  window.TOTAL = 8
  window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0 }], () => { const f = g.createLinearGradient(0, 0, 1080, 1920); f.addColorStop(0, '#27443c'); f.addColorStop(1, '#d98c4a'); g.fillStyle = f; g.fillRect(0, 0, 1080, 1920) })
</script>`)
const words = 'Hi, I am Mia, and this is Lumen. I pour every candle by hand.'.split(' ').map((w, i) => [w, 0.4 + i * 0.4, 0.75 + i * 0.4])
const { size: bytes } = statSync(join(film, VOICE))
writeFileSync(join(film, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { bytes, words } } }))
writeFileSync(join(film, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/candle-talk.mp4', voice: VOICE, name: 'candle-talk.mp4', seconds: 8, width: 540, height: 960 }] }))
writeFileSync(join(film, 'project.json'), JSON.stringify({ name: 'Lumen', size: { w: 1080, h: 1920 }, fps: 30, platforms: ['tiktok', 'instagram-reels'], scenes: ['talk.html'], audio: [{ file: VOICE, scene: 'talk.html', start: 0, from: 0, to: 8, volume: 1 }], captions: { accent: '#ffc65c', ground: '#1d1410' } }))

async function withApp(project, run) {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${mkdtempSync(join(root, 'user-'))}`], env: { ...process.env, KAPECUT_PROJECT: project } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1280, height: 900 })
    let states = []
    const send = () => app.evaluate(({ BrowserWindow }, states) => states.forEach(([channel, news]) => BrowserWindow.getAllWindows()[0].webContents.send(channel, news)), states)
    const all = async (name) => {
      for (const [size, width, height] of [['-min', 1000, 600], ['', 1280, 900]]) {
        await page.setViewportSize({ width, height })
        for (const theme of ['light', 'dark']) {
          await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
          await page.waitForTimeout(400)
          await send() // main says how it really is now and then
          await page.waitForTimeout(100)
          await page.screenshot({ path: join(out, `${name}-${theme}${size}.png`) })
        }
      }
      console.log(name)
    }
    const says = (more, tools) => {
      states = [['captions:news', { tools: { kind: 'missing' }, size: 584, wanted: true, film: true, waits: true, hearing: null, failed: false, silent: false, ...more }], ...(tools ? [['video-tools:news', tools]] : [])]
      return send()
    }
    await run({ app, page, all, says })
  } finally {
    await app.close()
  }
}
try {
  for (const [name, way] of [['follow', /^Follow a video/], ['scratch', /^From scratch/]]) {
    if (only && only !== name) continue
    await withApp(empty, async ({ app, page, all, says }) => {
      await page.getByRole('button', { name: way }).click({ timeout: 30_000 })
      await app.evaluate(({ dialog }, clip) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [clip] })), clip)
      for (const box of name === 'follow' ? ['follow', 'footage'] : ['footage']) {
        await page.locator(`[data-box="${box}"] .drop`).click()
        await page.locator(`[data-box="${box}"].has:not(.busy)`).waitFor({ timeout: 60_000 })
      }
      const answer = (text) => page.locator('.captions-ask button').filter({ hasText: text }).click()
      const none = { film: false, wanted: false }
      await page.locator('.captions-ask').waitFor()
      if (name === 'scratch') await page.locator('#brief-notes').fill('My candle shop')
      await says(none)
      await all(name)
      await page.locator(name === 'follow' ? '#follow-study' : '#scratch-start').click()
      await page.locator('.foot .captions-ask').waitFor()
      await all(`${name}-asked`)
      await page.locator('#follow .back').click()
      await page.getByRole('button', { name: way }).click()
      await page.locator('.tell .captions-ask').waitFor()
      await says({ ...none, tools: { kind: 'ready' } })
      await all(`${name}-ready`)
      await answer('Yes')
      await says({ told: true, wanted: true, film: false, tools: { kind: 'getting', done: 0.37 } })
      await all(`${name}-yes`)
      await answer('No')
      await says({ ...none, told: false, tools: { kind: 'stopped' } })
      await all(`${name}-no`)
    })
    rmSync(empty, { recursive: true, force: true })
    mkdirSync(empty)
  }
  if (!only || only === 'film') await withApp(film, async ({ page, all, says }) => {
    await page.locator('#export:not([disabled])').waitFor({ timeout: 30_000 })
    await page.locator('#part-lanes button').filter({ hasText: 'this is Lumen' }).click()
    await all('film')
    await page.keyboard.press('Escape')
    await says({})
    await all('need')
    await says({ tools: { kind: 'getting', done: 0.37 } })
    await all('getting')
    await says({ tools: { kind: 'stopped' } })
    await all('stopped')
    await says({ tools: { kind: 'getting', done: 0.37 } }, { kind: 'getting', done: 0.6 })
    await all('both')
    await says({ tools: { kind: 'ready' }, hearing: 0.4 }, { kind: 'ready' })
    await all('hearing')
    await says({ tools: { kind: 'ready' }, waits: false, silent: true })
    await all('silent')
    await says({ tools: { kind: 'problem', why: 'offline' } })
    await all('offline')
    await says({ wanted: false })
    await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Settings...', exact: true }).click()
    await page.locator('#settings-panel nav button[data-section="setup"]').click()
    await page.locator('#settings-panel').getByText('Captions', { exact: true }).scrollIntoViewIfNeeded()
    await all('settings')
  })
} finally {
  dropEnv()
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
}
