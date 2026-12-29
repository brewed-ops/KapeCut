// The editor follows the user's AI (ADR 0022): the stand-in AI makes a film of three Scenes, the first and the last written letter by letter as Claude does, the
// second saved whole as ChatGPT does, then an Edit, a command and KapeCut's check. A clip of the window, and pictures of it. About a minute.
// Usage: node scripts/shot-live-follow.mjs [outDir]   (default: test-results/live-follow). Build first. Writes: live.mp4, sheet-*.jpg (a picture a second), check.jpg (its end)
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/live-follow')
mkdirSync(out, { recursive: true })
const root = mkdtempSync(join(tmpdir(), 'kapecut-live-follow-'))
const [dir, bin, streams, user, video] = ['Coffee film', 'bin', 'streams', 'user', 'video'].map((n) => join(root, n))
for (const d of [dir, bin, streams, video]) mkdirSync(d)

const scene = (words, ground, ink, cup) => `<!doctype html>
<canvas id="c" width="1080" height="1920"></canvas>
<script>
// ${words.join(' ')}
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 3
window.PARTS = [
  { lane: 'light', label: 'warm wall', from: 0, to: 3, color: '${ground}' },
  { lane: 'layout', label: 'cup', from: 0.3, to: 3, box: { x: 290, y: 980, w: 560, h: 440 } },
${words.map((w, i) => `  { lane: 'type', label: '${w}', from: ${(0.8 + i * 0.5).toFixed(1)}, to: 3, box: { x: 120, y: ${330 + i * 190}, w: 840, h: 170 } },`).join('\n')}
  { lane: 'camera', label: 'push in', from: 0, to: 3, ease: 'settle' },
]
const ease = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3
const word = (text, y, t) => {
  if (t <= 0) return
  g.globalAlpha = ease(t * 3)
  g.fillStyle = '${ink}'
  g.fillText(text, 130, y + 60 * (1 - ease(t * 2)))
  g.globalAlpha = 1
}
window.renderAt = (t) => {
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.fillStyle = '${ground}'
  g.fillRect(0, 0, 1080, 1920)
  const near = 1 + 0.05 * ease(t / 3)
  g.setTransform(near, 0, 0, near, 540 * (1 - near), 960 * (1 - near))
  if (t > 0.3) {
    const up = 900 * (1 - ease((t - 0.3) * 2.2))
    g.fillStyle = '${cup}'
    g.beginPath()
    g.roundRect(300, 990 + up, 420, 420, [20, 20, 170, 170])
    g.fill()
    g.lineWidth = 46
    g.strokeStyle = '${cup}'
    g.beginPath()
    g.arc(720, 1160 + up, 100, -1.3, 1.5)
    g.stroke()
  }
  g.font = '900 168px "Archivo Black", Helvetica'
${words.map((w, i) => `  word('${w}', ${480 + i * 190}, t - ${(0.8 + i * 0.5).toFixed(1)})`).join('\n')}
}
</script>
`
const film = (...scenes) => JSON.stringify({ name: 'Coffee', size: { w: 1080, h: 1920 }, fps: 30, scenes }, null, 2)
const plan = { version: 1, scenes: [['first-pour.html', 'The first cup'], ['open-early.html', 'We open early'], ['come-by.html', 'Come by']].map(([file, says]) => ({ file, seconds: 3, says })) }
writeFileSync(join(streams, 'live.json'), JSON.stringify([
  { reads: '.kapecut/brief.json', wait: 900 },
  { write: '.kapecut/plan.json', text: JSON.stringify(plan), wait: 300 },
  { write: 'first-pour.html', text: scene(['FRESH', 'EVERY', 'DAY'], '#6b2f1f', '#f3e3c8', '#f0a726'), ms: 5000 },
  { write: 'project.json', text: film('first-pour.html'), wait: 6500 },
  { write: 'open-early.html', text: scene(['OPEN', 'AT', 'SEVEN'], '#27443c', '#f6f2ea', '#d98c4a') },
  { write: 'project.json', text: film('first-pour.html', 'open-early.html'), wait: 6000 },
  { write: 'come-by.html', text: scene(['COME', 'BY', 'TODAY'], '#e0b04a', '#2a1c12', '#f6f2ea'), ms: 4500 },
  { write: 'project.json', text: film('first-pour.html', 'open-early.html', 'come-by.html'), wait: 6000 },
  { edit: 'come-by.html', from: "{ lane: 'type', label: 'TODAY', from: 1.8, to: 3,", to: "{ lane: 'type', label: 'TODAY', from: 2.2, to: 3,", ms: 1200, wait: 3500 },
  { runs: 'ls', wait: 1500 },
]))
const stand = resolve('src/main/stand-in-agent.mjs')
writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${stand}" "$@"\n`)
chmodSync(join(bin, 'claude'), 0o755)

const [W, H] = (process.env.SIZE ?? '1440x900').split('x').map(Number)
const app = await electron.launch({
  args: ['.', `--user-data-dir=${user}`],
  env: { ...process.env, KAPECUT_PROJECT: dir, PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams },
})
// A hung run gives the queue back instead of holding every other e2e and shot.
setTimeout(() => (console.error('shot-live-follow: 2 min deadline'), app.process().kill('SIGKILL'), dropEnv?.(), process.exit(1)), 120_000).unref()
const shots = [] // each picture and when it was painted, s. Not Playwright's recordVideo: with it the page never answers
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text()))
  await page.setViewportSize({ width: W, height: H })
  page.setDefaultTimeout(20_000)
  await page.getByRole('button', { name: /^From scratch/ }).click()
  await page.locator('#brief-notes').fill('Our coffee shop opens at seven.')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const cdp = await page.context().newCDPSession(page)
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = join(video, `${shots.length}.jpg`)
    writeFileSync(file, Buffer.from(data, 'base64'))
    shots.push({ file, at: metadata.timestamp })
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H })
  await page.locator('#run-text').filter({ hasText: /^Your film is ready/ }).waitFor({ timeout: 90_000 })
  await page.waitForTimeout(1500)
} catch (e) {
  await app.windows()[0]?.screenshot({ path: join(out, 'stuck.png'), timeout: 5000 }).catch(() => {})
  throw e
} finally {
  await app.close()
  dropEnv?.()
}
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
writeFileSync(join(video, 'list.txt'), shots.map(({ file, at }, i) => `file '${file}'\nduration ${Math.max(0.001, (shots[i + 1]?.at ?? at + 0.5) - at).toFixed(4)}`).join('\n'))
ff('-f', 'concat', '-safe', '0', '-i', join(video, 'list.txt'), '-vf', `fps=30,scale=${W}:${H}`, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', join(out, 'live.mp4'))
ff('-i', join(out, 'live.mp4'), '-vf', 'fps=1,scale=960:-1,tile=2x3', join(out, 'sheet-%02d.jpg'))
ff('-sseof', '-4', '-i', join(out, 'live.mp4'), '-vf', 'fps=8,scale=640:-1,tile=4x8', '-frames:v', '1', join(out, 'check.jpg')) // the check, closely
rmSync(root, { recursive: true, force: true, maxRetries: 10 })
console.log(`${shots.length} pictures,`, readdirSync(out).join(' '))
