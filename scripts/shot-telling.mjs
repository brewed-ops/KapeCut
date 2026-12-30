// What the user's AI does, as KapeCut says it (ADR 0027): the stand-in AI reads, thinks, plans, thinks again, writes a Scene, looks at a picture, runs a command, and KapeCut
// checks the film. Stills of each, and a clip of the window. Under a minute.
// Usage: [SIZE=1440x900] node scripts/shot-telling.mjs [wide|tall] [dark|light|coffee|glass] [outDir] [--clip]   (default: tall dark test-results/telling). Build first.
// Writes <shape>-<theme>-{thinking,writing,looking,command,checking,done}.png, and telling.mp4 with --clip.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const [shape = 'tall', theme = 'dark', to = 'test-results/telling'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const clip = process.argv.includes('--clip')
const dropEnv = readyEnv()
const out = resolve(to)
const root = mkdtempSync(join(tmpdir(), 'kapecut-telling-'))
const [dir, bin, streams, user, video] = ['Coffee film', 'bin', 'streams', 'user', 'video'].map((n) => join(root, n))
for (const d of [out, dir, bin, streams, user, video]) mkdirSync(d, { recursive: true })
const [w, h] = shape === 'tall' ? [1080, 1920] : [1920, 1080]
writeFileSync(join(user, 'settings.json'), JSON.stringify({ version: 2, theme }))

const WORDS = [['FRESH', 'EVERY', 'DAY'], ['OPEN', 'AT', 'SEVEN']]
const steam = Array.from({ length: 140 }, (_, i) => '// steam ' + i + ': a line that rises ' + (10 + i) + ' px').join('\n')
const comes = (i) => (0.8 + i * 0.5).toFixed(1)
const parts = (words) => words.map((word, i) => "  { lane: 'type', label: '" + word + "', from: " + comes(i) + ', to: 3 },').join('\n')
const draws = (words) => words.map((word, i) => '  if (t > ' + comes(i) + ") g.fillText('" + word + "', " + w * 0.12 + ', ' + (h * 0.3 + i * 210) + ')').join('\n')
const scene = (words, ground, ink) => `<!doctype html>
<canvas id="c" width="${w}" height="${h}"></canvas>
<script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 3
window.PARTS = [
  { lane: 'light', label: 'warm wall', from: 0, to: 3, color: '${ground}' },
  { lane: 'layout', label: 'cup', from: 0.3, to: 3 },
${parts(words)}
]
window.renderAt = (t) => {
  for (const end = performance.now() + 20; performance.now() < end; ); // so that the check takes long enough to be seen
  g.fillStyle = '${ground}'
  g.fillRect(0, 0, ${w}, ${h})
  g.fillStyle = '${ink}'
  g.font = '900 190px "Archivo Black", Helvetica'
${draws(words)}
  if (t > 0.3) g.fillRect(${w * 0.62}, ${h * 0.68}, 260, 260)
}
${steam}
</script>
`
const film = (...scenes) => JSON.stringify({ name: 'Coffee', size: { w, h }, fps: 30, scenes })
const lines = (file, words) => [['light', 'placed', 'warm wall', 0], ['layout', 'placed', 'cup', 0.3], ...words.map((l, i) => ['type', 'placed', l, 0.8 + i * 0.5])].map(([agent, action, label, at]) => JSON.stringify({ agent, action, label, scene: file, at })).join('\n') + '\n'
const plan = { version: 1, scenes: [{ file: 'first-pour.html', seconds: 3, says: 'The first cup' }, { file: 'open-early.html', seconds: 3, says: 'We open early' }] }
writeFileSync(join(streams, 'live.json'), JSON.stringify([
  { reads: '.kapecut/brief.json' }, { reads: 'project.json', wait: 900 },
  { thinks: 4000, words: 'The film is about a coffee shop that opens early.\n\nI am settling on two short Scenes: the first cup being poured, then the opening hour in large type. Each word gets its own moment, so nothing lies over anything else.' },
  { write: '.kapecut/plan.json', text: JSON.stringify(plan) },
  { thinks: 8000, words: 'I am working out the timing of the first Scene: the cup comes in at 0.3 s, then the three words half a second apart, all at rest before 2 s.' },
  { write: 'first-pour.html', text: scene(WORDS[0], '#6b2f1f', '#f3e3c8'), ms: 6000 },
  { write: 'project.json', text: film('first-pour.html') },
  { write: '.kapecut/activity.jsonl', text: lines('first-pour.html', WORDS[0]), wait: 4500 },
  { reads: 'footage/shop.png', wait: 2500 },
  { runs: 'node x', why: 'Check that every word fits its box', wait: 2500 },
  { write: 'open-early.html', text: scene(WORDS[1], '#27443c', '#f6f2ea'), ms: 2500 },
  { write: 'project.json', text: film('first-pour.html', 'open-early.html') },
  { write: '.kapecut/activity.jsonl', text: lines('first-pour.html', WORDS[0]) + lines('open-early.html', WORDS[1]), wait: 2500 },
]))
writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${resolve('src/main/stand-in-agent.mjs')}" "$@"\n`)
chmodSync(join(bin, 'claude'), 0o755)
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
mkdirSync(join(dir, 'footage'))
ff('-f', 'lavfi', '-i', 'testsrc2=size=640x400', '-frames:v', '1', join(dir, 'footage', 'shop.png'))

const [W, H] = (process.env.SIZE ?? '1440x900').split('x').map(Number)
const app = await electron.launch({
  args: ['.', `--user-data-dir=${user}`],
  env: { ...process.env, KAPECUT_PROJECT: dir, PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams },
})
// A hung run gives the queue back instead of holding every other e2e and shot.
setTimeout(() => (console.error('shot-telling: deadline'), app.process().kill('SIGKILL'), dropEnv?.(), process.exit(1)), 100_000).unref()
const shots = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  await page.setViewportSize({ width: W, height: H })
  page.setDefaultTimeout(25_000)
  if (shape === 'wide') await page.getByRole('radiogroup', { name: 'Size' }).getByRole('radio', { name: /16:9/ }).click()
  await page.getByRole('button', { name: /^From scratch/ }).click()
  await page.locator('#brief-notes').fill('Our coffee shop opens at seven.')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  if (clip) {
    const cdp = await page.context().newCDPSession(page)
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = join(video, `${shots.length}.jpg`)
      writeFileSync(file, Buffer.from(data, 'base64'))
      shots.push({ file, at: metadata.timestamp })
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H })
  }
  const now = page.locator('#tells-now')
  const shoot = async (name, says, after = 0) => {
    await now.filter({ hasText: says }).waitFor()
    await page.waitForTimeout(after)
    if (!clip) await page.screenshot({ path: join(out, `${shape}-${theme}-${name}.png`) })
    console.log(name, '|', await now.textContent(), '|', await page.locator('#run-did').textContent())
  }
  await page.locator('#crew-list').getByText('Planned your film').waitFor()
  await shoot('thinking', /Thinking/, 6000)
  await shoot('writing', /^Writing Scene 1: 1\d\d/)
  await shoot('looking', /^Looking/, 700)
  await shoot('command', /^Running/, 1200)
  await shoot('checking', /^Checking Scene/)
  await page.locator('#run-text').filter({ hasText: /^Your film is ready/ }).waitFor({ timeout: 40_000 })
  await page.waitForTimeout(300)
  if (!clip) await page.screenshot({ path: join(out, `${shape}-${theme}-done.png`) })
} catch (e) {
  await app.windows()[0]?.screenshot({ path: join(out, 'stuck.png'), timeout: 5000 }).catch(() => {})
  throw e
} finally {
  await app.close()
  dropEnv?.()
}
if (clip) {
  writeFileSync(join(video, 'list.txt'), shots.map(({ file, at }, i) => `file '${file}'\nduration ${Math.max(0.001, (shots[i + 1]?.at ?? at + 0.5) - at).toFixed(4)}`).join('\n'))
  ff('-f', 'concat', '-safe', '0', '-i', join(video, 'list.txt'), '-vf', `fps=30,scale=${W}:${H}`, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', join(out, 'telling.mp4'))
}
rmSync(root, { recursive: true, force: true, maxRetries: 10 })
