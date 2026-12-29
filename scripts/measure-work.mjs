// How light KapeCut is while the user's AI works: a stand-in for it writes a long Scene letter by letter, which comes into the film and is gone through
// (ADR 0022), then saves six Scenes, and KapeCut checks the film. A hidden window, about a minute.
// Usage: node scripts/measure-work.mjs [projectDir] [--slow=4] [--profile=out.cpuprofile] [--json] [--whole] [--saves=200]   Build first.
// projectDir is copied, never changed; without one a film of six Scenes is made. --slow: the pages' processor that many times slower, as many laptops are.
// The check is measured for its first 12 seconds; --whole: until it is done, which can take a minute more.
// --saves: instead of all this, that many saves in a row, a Scene each, and the memory after every quarter of them.
// Prints for each phase: Frames a second, the time between two Frames (middle, 95th of 100, longest), tasks over 50 ms on the editor's thread, and CPU
// (100% is one core) and memory of all of KapeCut's processes, with the largest of them.
import { _electron as electron } from '@playwright/test'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg, tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const args = process.argv.slice(2)
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]
const given = args.find((a) => !a.startsWith('--'))
const slow = Number(option('slow') ?? 1)
const profile = option('profile')

const dropEnv = readyEnv()
const root = mkdtempSync(join(tmpdir(), 'kapecut-work-'))
const [dir, bin, userData] = ['film', 'bin', 'user'].map((n) => join(root, n))
for (const d of [dir, bin]) mkdirSync(d)
if (given) cpSync(resolve(given), dir, { recursive: true })
else {
  const [w, h] = [1080, 1920]
  const names = Array.from({ length: 6 }, (_, i) => `scene-${i + 1}.html`)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  names.forEach((f, n) => writeFileSync(join(dir, f), `<!doctype html><canvas id="c"></canvas><script src="kc-parts.js"></script><script>
const c = document.getElementById('c'), k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
c.width = 2 * Math.round(${w} * k / 2); c.height = 2 * Math.round(${h} * k / 2)
const g = c.getContext('2d'); g.scale(k, k)
window.TOTAL = 4
window.renderAt = kcParts([
  { id: 'words', lane: 'type', from: 0.2, to: 3.8, x: 120, y: 700, w: 840, h: 200, text: 'Scene ${n + 1} of six', size: 96, color: '#f3e3c8' },
  { id: 'block', lane: 'layout', label: 'block', from: 0.5, to: 3.5, x: 240, y: 1000, w: 600, h: 300, color: '#d98e2b' },
], (t, parts) => {
  const sky = g.createLinearGradient(0, 0, 0, ${h}); sky.addColorStop(0, 'hsl(${n * 50} 40% 22%)'); sky.addColorStop(1, '#141210'); g.fillStyle = sky; g.fillRect(0, 0, ${w}, ${h})
  g.shadowBlur = 40; g.shadowColor = '#000'
  for (let i = 0; i < 60; i++) { g.fillStyle = 'hsl(' + i * 6 + ' 50% 50% / 0.35)'; g.beginPath(); g.arc(540 + 430 * Math.sin(i + t), 960 + 860 * Math.cos(i * 1.7 + t / 2), 60, 0, 7); g.fill() }
  g.shadowBlur = 0
  for (const p of Object.values(parts)) if (p.on) { g.fillStyle = p.color; if (p.text === undefined) g.fillRect(p.x, p.y, p.w, p.h); else { g.font = '700 ' + p.size + 'px sans-serif'; g.fillText(p.text, p.x, p.y + p.h * 0.7) } }
})
</script>`))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Work', size: { w, h }, fps: 30, platforms: ['tiktok'], scenes: names }))
}
mkdirSync(join(dir, '.kapecut'), { recursive: true })
if (!existsSync(join(dir, '.kapecut/brief.json'))) writeFileSync(join(dir, '.kapecut/brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: 'six Scenes' }))

// The AI: it saves each Scene once, a longer page every time, then says it is done.
const GAP = 2000
writeFileSync(join(bin, 'ai.mjs'), `
import { readFileSync, writeFileSync } from 'node:fs'
const say = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
if (process.argv.at(-1) === 'status') { say({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro' }); process.exit(0) }
let text = ''
for await (const c of process.stdin.setEncoding('utf8')) text += c
say({ type: 'system', subtype: 'init' })
const { scenes } = JSON.parse(readFileSync('project.json', 'utf8'))
const files = [...new Set(scenes.map((s) => s.file ?? s))]
if (text.startsWith('# One change')) {
  const mark = (name) => writeFileSync(${JSON.stringify(root)} + '/' + name, '')
  // A page of 40,000 letters, twenty pieces of it a second: the longest Scene, with its own code again as text that does nothing
  const long = files.map((f) => readFileSync(f, 'utf8')).sort((a, b) => b.length - a.length)[0]
  const code = [...long.matchAll(/<script>([^]*?)<\\/script>/g)].map((m) => m[1]).join('\\n')
  const page = long + '\\n<script type="text/plain">\\n' + code.repeat(Math.ceil(Math.max(1, 40000 - long.length) / code.length)).slice(0, 40000) + '\\n</script>\\n'
  const input = { file_path: process.cwd() + '/typed.html', content: page }
  const event = (event) => say({ type: 'stream_event', event })
  event({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', name: 'Write', input: {} } })
  mark('typing')
  const json = JSON.stringify(input)
  for (let i = 0, size = Math.ceil(json.length / 160); i < json.length; i += size) {
    event({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: json.slice(i, i + size) } })
    await new Promise((r) => setTimeout(r, 50))
  }
  event({ type: 'content_block_stop', index: 1 })
  mark('typed')
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input }] } })
  writeFileSync('typed.html', page)
  const film = JSON.parse(readFileSync('project.json', 'utf8'))
  writeFileSync('project.json', JSON.stringify({ ...film, scenes: [...film.scenes, 'typed.html'] }))
  await new Promise((r) => setTimeout(r, 7000))
  mark('begun')
  for (const [i, file] of files.slice(0, 6).entries()) {
    await new Promise((r) => setTimeout(r, i ? ${GAP} : 300))
    say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: process.cwd() + '/' + file } }] } })
    writeFileSync(file, readFileSync(file, 'utf8') + '\\n<!-- saved again -->')
  }
  await new Promise((r) => setTimeout(r, ${GAP}))
}
say({ type: 'assistant', message: { content: [{ type: 'text', text: 'Saved six Scenes.' }] } })
say({ type: 'result', subtype: 'success', is_error: false })
writeFileSync(${JSON.stringify(join(root, 'ended'))}, '')
`)
if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${join(bin, 'ai.mjs')}" %*\r\n`)
else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'ai.mjs')}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (yes, what, most = 40_000) => {
  for (const end = Date.now() + most; !(await yes()); await wait(20)) if (Date.now() > end) throw new Error(`Waited too long for ${what}`)
}
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: dir, KAPECUT_HIDDEN: '1', PATH: bin + delimiter + process.env.PATH } })
const rows = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message))
  // Every window is as slow, one that opens later too.
  const slowDown = async (p) => void (slow > 1 && (await (await app.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: slow }).catch(() => {})))
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 60_000 })
  app.on('window', slowDown)
  await slowDown(page)
  await wait(2500)
  await page.evaluate(() => {
    const m = (window.meter = { gaps: [], tasks: [], on: false, last: 0 })
    new PerformanceObserver((l) => m.on && m.tasks.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask' })
    const tick = (run) => (t) => {
      if (run !== m.run) return // of the measure before
      if (m.on && m.last) m.gaps.push(t - m.last)
      m.last = m.on ? t : 0
      if (m.on) requestAnimationFrame(tick(run))
    }
    // At rest the meter's own Frames would be all there is: it only counts the Crew's then.
    m.start = (frames) => (Object.assign(m, { gaps: [], tasks: [], on: true, last: 0, crew: window.kapecutCrew.stats().frames }), frames && requestAnimationFrame(tick((m.run = {}))))
    m.stop = () => ((m.on = false), { gaps: m.gaps, tasks: m.tasks, crew: window.kapecutCrew.stats().frames - m.crew })
  })
  const usage = () => app.evaluate(({ app }) => app.getAppMetrics().map((p) => ({ type: p.name ?? p.type, pid: p.pid, cpu: p.cpu.cumulativeCPUUsage ?? 0, mb: p.memory.workingSetSize / 1024 })))
  const measure = async (name, during, frames = true) => {
    const before = new Map((await usage()).map((p) => [p.pid, p.cpu]))
    await page.evaluate((f) => window.meter.start(f), frames)
    const from = Date.now()
    await during()
    const s = (Date.now() - from) / 1000
    const { gaps, tasks, crew } = await page.evaluate(() => window.meter.stop())
    const after = await usage()
    const sorted = [...gaps].sort((a, b) => a - b)
    const of = (k) => Math.round(10 * (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * k))] ?? 0)) / 10
    const procs = after.map((p) => ({ type: p.type, cpu: Math.round((100 * (p.cpu - (before.get(p.pid) ?? 0))) / s), mb: Math.round(p.mb) }))
    const sum = (k) => procs.reduce((a, p) => a + p[k], 0)
    const row = { name, seconds: +s.toFixed(1), fps: gaps.length ? +((1000 * gaps.length) / gaps.reduce((a, b) => a + b, 0)).toFixed(1) : null, frame: [of(0.5), of(0.95), of(1)], tasks: tasks.length, longest: Math.round(Math.max(0, ...tasks)), blocked: Math.round(tasks.reduce((a, t) => a + t - 50, 0)), crew, cpu: sum('cpu'), mb: sum('mb'), procs }
    rows.push(row)
    if (args.includes('--json')) return
    console.log(`${name} (${row.seconds} s): ${row.fps === null ? '' : `${row.fps} Frames/s, ${row.frame.join(' / ')} ms, `}Crew ${crew} Frames, ${row.tasks} tasks over 50 ms, longest ${row.longest} ms, blocked ${row.blocked} ms, CPU ${row.cpu}%, ${row.mb} MB`)
    console.log(`   ${procs.map((p) => `${p.type} ${p.cpu}% ${p.mb} MB`).join(', ')}`)
  }
  const saves = Number(option('saves') ?? 0)
  if (saves) {
    const cdp = await app.context().newCDPSession(page)
    const say = async (n) => {
      await wait(1500)
      await cdp.send('HeapProfiler.collectGarbage')
      await wait(500)
      const { usedSize } = await cdp.send('Runtime.getHeapUsage')
      const { nodes, documents } = await cdp.send('Memory.getDOMCounters')
      const all = await usage()
      console.log(`${n} saves: ${Math.round(all.reduce((a, p) => a + p.mb, 0))} MB (${all.map((p) => `${p.type} ${Math.round(p.mb)}`).join(', ')}), script ${(usedSize / 1e6).toFixed(1)} MB, ${documents} pages, ${nodes} nodes`)
    }
    const files = [...new Set(JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).scenes.map((s) => s.file ?? s))]
    const first = files.map((f) => readFileSync(join(dir, f), 'utf8'))
    await say(0)
    for (let i = 1; i <= saves; i++) {
      writeFileSync(join(dir, files[i % files.length]), `${first[i % files.length]}\n<!-- ${i} -->`)
      await wait(150)
      if (i % Math.ceil(saves / 4) === 0) await say(i)
    }
  } else {
    const cdp = profile ? await app.context().newCDPSession(page) : null
    await measure('at rest', () => wait(4000), false)
    if (cdp) await cdp.send('Profiler.enable').then(() => cdp.send('Profiler.start'))
    const box = page.getByRole('textbox', { name: 'Ask for a change' })
    await box.fill('save them all')
    await box.press('Enter')
    const come = (name) => until(() => existsSync(join(root, name)), name)
    await come('typing')
    await measure('a Scene is typed', () => come('typed'))
    await measure('it comes in', () => come('begun'))
    await measure('six Scenes land', () => until(() => existsSync(join(root, 'ended')), 'the AI to end'))
    const done = async () => /^Done/.test((await page.locator('#run-text').textContent()) ?? '')
    await wait(500) // the AI's program ends
    const most = args.includes('--whole') ? 120_000 : 12_000
    const from = Date.now()
    await measure('the check', async () => {
      while (!(await done()) && Date.now() - from < most) await wait(100)
    })
    console.error(`the check ${(await done()) ? `took ${((Date.now() - from) / 1000).toFixed(1)} s` : 'goes on'}`)
    if (cdp) writeFileSync(profile, JSON.stringify((await cdp.send('Profiler.stop')).profile))
    if (await done()) await wait(3000).then(() => measure('at rest again', () => wait(4000), false))
    if (args.includes('--json')) console.log(JSON.stringify(rows))
    else console.log(`load of the machine ${loadavg()[0].toFixed(1)}, windows ${app.windows().length}`)
  }
} finally {
  await app.close()
  dropEnv()
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
}
