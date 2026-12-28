// The Crew live (#76): an Agent's real saves on disk fly the right cursors, in the wide window at 1440 x 900. The saves,
// the watcher and the page are the app's own; only the Crew's clock is held, so each picture is a known moment.
// Usage: node scripts/shot-live.mjs [outDir]   (default: test-results/live). Build first. The film is made in a temp folder.
// Writes: idle.png, scene-{0.15,0.35,0.60,2.00}.png (a Scene saved: scenes and code), sound.png, library.png, note.png
// (a Note marked done), burst.png (14 saves at once), lines-{0.4,1.0,3.0}.png (the Agent's own lines, #77: two Parts that are
// there, and one still to come, which its cursor waits for), home-*.png (after the quiet spell), log-{light,coffee,glass}.png and
// small.png (1000 x 600).
import { _electron as electron } from '@playwright/test'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const dropEnv = readyEnv()
const out = resolve(process.argv[2] ?? 'test-results/live')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), 'kapecut-live-'))
const userData = mkdtempSync(join(tmpdir(), 'kapecut-live-user-'))

const scene = (word, bg, ink, total) => `<!doctype html>
<canvas id="c" width="1920" height="1080"></canvas>
<script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = ${total}
window.PARTS = [
  { lane: 'light', label: '${bg}', from: 0, to: ${total}, color: '${bg}' },
  { lane: 'type', label: '${word}', from: 0.2, to: ${total * 0.8} },
  { lane: 'camera', label: 'push in', from: 0, to: ${total * 0.6}, ease: 'settle' },
]
window.renderAt = (t) => {
  g.fillStyle = '${bg}'
  g.fillRect(0, 0, 1920, 1080)
  g.fillStyle = '${ink}'
  g.font = '900 260px Helvetica'
  g.fillText('${word}', 130 + 60 * t, 620)
}
</script>
`
const save = (file, text) => writeFileSync(join(dir, file), text)
const FILM = [['press', '#12100e', '#f6f2ea', 1.6], ['build', '#f4ecd8', '#12100e', 1.8], ['cut', '#1f5a44', '#f6f2ea', 1.4], ['ship', '#c8502c', '#f6f2ea', 2]]
FILM.forEach(([word, ...rest], i) => save(`scene-${i + 1}.html`, scene(word, ...rest)))
copyFileSync(resolve('examples/three-scenes/click.wav'), join(dir, 'voice.wav'))
mkdirSync(join(dir, 'img'))
for (const [i, c] of ['#f0a726', '#1f5a44', '#c8502c', '#8a7d6b'].entries()) save(`img/shape-${i + 1}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><rect width="90" height="90" fill="${c}"/><circle cx="45" cy="45" r="${14 + i * 6}" fill="#f6f2ea"/></svg>`)
save('project.json', JSON.stringify({ name: 'Live', size: { w: 1920, h: 1080 }, fps: 30, scenes: FILM.map((_, i) => `scene-${i + 1}.html`), audio: [{ file: 'voice.wav', start: 0.4 }] }))
const T = '2026-12-29T10:00:00.000Z'
const notes = (done) => JSON.stringify({ version: 1, next: 3, notes: [1, 2].map((n) => ({ n, text: ['Hold the word longer', 'More room on the left'][n - 1], done: n === 2 && done, scene: 'scene-1.html', sceneTime: 0, time: 0, frame: 0, point: { x: 400 * n, y: 300 }, created: T, updated: T })) })
save('notes.json', notes(false))
mkdirSync(join(dir, '.kapecut'))
save('.kapecut/agent.json', JSON.stringify({ version: 1, connected: T }))

const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(700) // fonts settle
  const shoot = async (name) => (await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
  const pass = (seconds) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.kapecutCrew.frame(1 / 60) }, Math.round(seconds * 60))
  const tab = (name) => page.getByRole('tab', { name, exact: true })
  const logged = (n) => page.waitForFunction((n) => document.querySelectorAll('#crew-log li').length >= n, n)
  await tab('Crew log').click()
  await page.evaluate(() => window.kapecutCrew.hold(true))
  await pass(0.5)
  await shoot('idle')

  save('scene-1.html', scene('press', '#12100e', '#f0a726', 1.6))
  await logged(1)
  let now = 0
  for (const t of [0.15, 0.35, 0.6, 2]) {
    await pass(t - now)
    now = t
    await shoot(`scene-${t.toFixed(2)}`)
  }
  save('scene-3.html', scene('cut it', '#1f5a44', '#f6f2ea', 1.4)) // not on screen: code goes to its tile
  await logged(2)
  await pass(2)
  await shoot('scene-other')
  copyFileSync(resolve('examples/three-scenes/click.wav'), join(dir, 'voice.wav'))
  await logged(3)
  await pass(2)
  await shoot('sound')
  save('img/shape-2.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><rect width="90" height="90" fill="#7ccf9b"/></svg>')
  await logged(4)
  await pass(2)
  await shoot('library')
  await tab('Notes').click()
  save('notes.json', notes(true))
  await logged(5)
  await pass(2)
  await shoot('note')
  await tab('Crew log').click()
  for (let i = 0; i < 12; i++) save(`data-${i}.json`, '{}')
  save('scene-1.html', scene('press', '#12100e', '#f6f2ea', 1.6))
  save('scene-2.html', scene('build', '#f4ecd8', '#c8502c', 1.8))
  await logged(19)
  await pass(2)
  await shoot('burst')
  const say = (agent, label, scene, at) => JSON.stringify({ agent, action: 'placed', scene, lane: agent, label, at }) + '\n'
  appendFileSync(join(dir, '.kapecut/activity.jsonl'), say('type', 'ship', 'scene-4.html', 0.2) + say('camera', 'push in', 'scene-4.html', 0) + say('layout', 'stamp', 'scene-4.html', 0.8))
  await logged(22)
  for (const [t, step] of [[0.4, 0.4], [1, 0.6], [3, 2]]) {
    await pass(step)
    await shoot(`lines-${t.toFixed(1)}`)
  }
  for (const name of ['light', 'coffee', 'glass', 'dark']) {
    await page.locator(`input[name="theme"][value="${name}"]`).evaluate((el) => el.click())
    await page.waitForTimeout(300)
    await pass(1 / 60)
    if (name !== 'dark') await shoot(`log-${name}`)
  }
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.waitForTimeout(300)
  await pass(1.5)
  await shoot('small')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#agent-status:not([data-working])').waitFor({ timeout: 15_000 }) // the quiet spell, in real time
  for (const t of [0.4, 0.7, 3]) {
    await pass(t)
    await shoot(`home-${t.toFixed(1)}`)
  }
} finally {
  await app.close()
  for (const d of [dir, userData]) rmSync(d, { recursive: true, force: true })
  dropEnv()
}
