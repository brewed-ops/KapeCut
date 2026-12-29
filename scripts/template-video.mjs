// Reads a source video for a new Template: docs/agents/template-from-video.md says when to use which. What it writes
// comes from somebody's video, so it never goes inside a git repository.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { probe as probeWith } from '../src/main/study/frames.ts'
import { measure as measureWith } from '../src/main/study/measure.ts'

const USAGE = `Usage: node scripts/template-video.mjs <what> ...
  measure <video> [--box=x,y,w,h] [--json]              cuts, camera, moves with their timing and curve, colours, sounds
  stills <video> [folder] [--from=s] [--to=s] [--every=Frames]
                                                        numbered stills and sheets of them. Without --from or --to: the
                                                        whole video, about 10 a second. With one: every Frame
  compare <source> <result> [folder] [--at=s,s:s,...]   both at the same moments, side by side, and what differs.
                                                        2:2.4 puts second 2 of the source beside second 2.4 of the result`
const MAX_STILLS = 900

const args = process.argv.slice(3).filter((a) => !a.startsWith('--'))
const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const seconds = (name) => {
  const text = option(name)
  if (text === undefined) return undefined
  if (!text || !(Number(text) >= 0)) throw new Error(`--${name} must be a number, 0 or more`)
  return Number(text)
}

const never = new AbortController().signal
/** Throws in plain words what is wrong with a file. */
async function reading(file, read) {
  if (!existsSync(file)) throw new Error(`${file} is not there`)
  const found = await read().catch((e) => {
    if (/^(the box|Could not run)/.test(e.message)) throw e
    return null
  })
  if (!found) throw new Error(`${file} is not a video ffmpeg can read`)
  return found
}
const probe = (file) => reading(file, () => probeWith({ file }, never))
const measure = (file, { box } = {}) => reading(file, () => measureWith({ file }, { stop: never, box, keep: 600, steps: true }))

/** A new or empty folder for stills, outside every git repository. */
function outFolder(given) {
  if (!given) return mkdtempSync(join(tmpdir(), 'kapecut-source-'))
  const out = resolve(given)
  let at = out
  while (!existsSync(at)) at = dirname(at)
  for (at = realpathSync(at); ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) throw new Error(`${out} is inside a git repository (${at}). Pictures of a source video stay out of every repository: give another folder, or none for a new temp folder`)
    if (at === dirname(at)) break
  }
  mkdirSync(out, { recursive: true })
  if (readdirSync(out).length) throw new Error(`${out} is not empty: give a new folder`)
  return out
}

const stamp = (f, fps) => `f${String(f).padStart(5, '0')}-${(f / fps).toFixed(3)}s`

/** Writes the given Frames as pictures, 960 at most on the long side. Returns [{ f, file }]. */
function takeStills(video, { fps, fpsText }, frames, out) {
  const wanted = [...new Set(frames)].sort((a, b) => a - b)
  const step = wanted[1] - wanted[0]
  const even = wanted.every((f, i) => f === wanted[0] + i * step)
  const pick = even && wanted.length > 1 ? `between(n,${wanted[0]},${wanted.at(-1)})*not(mod(n-${wanted[0]},${step}))` : wanted.map((f) => `eq(n,${f})`).join('+')
  const tmp = mkdtempSync(join(out, 'taking-'))
  execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-map', '0:V:0', '-vf', `fps=${fpsText}:start_time=0,select='${pick}',scale='if(gt(iw,ih),min(iw,960),-2)':'if(gt(iw,ih),-2,min(ih,960))'`, '-fps_mode', 'passthrough', '-frames:v', String(wanted.length), '-q:v', '2', join(tmp, '%05d.jpg')], { timeout: 600_000 })
  const taken = readdirSync(tmp).sort().map((name, i) => {
    const file = join(out, `${stamp(wanted[i], fps)}.jpg`)
    renameSync(join(tmp, name), file)
    return { f: wanted[i], file }
  })
  rmSync(tmp, { recursive: true })
  return taken
}

// Many builds of ffmpeg cannot write text, so a browser lays out the sheets: Chrome, Edge, or Playwright's own.
async function withBrowser(use) {
  const launch = (channel) => () => chromium.launch({ channel })
  const browser = await launch('chrome')().catch(launch('msedge')).catch(launch(undefined)).catch(() => null)
  if (!browser) throw new Error('No browser to make the sheets with: install Google Chrome or Microsoft Edge')
  try {
    return await use(browser)
  } finally {
    await browser.close()
  }
}

/** One picture of many: rows of [{ file, label }]. */
async function sheet(browser, rows, out) {
  const cell = ({ file, label }) => `<figure><img src="data:image/jpeg;base64,${readFileSync(file, 'base64')}"><figcaption>${label}</figcaption></figure>`
  const page = await browser.newPage({ viewport: { width: 1800, height: 800 } })
  await page.setContent(`<style>body{margin:0;background:#222;color:#fff;font:600 15px sans-serif;display:inline-block}div{display:flex}figure{margin:6px}img{display:block;max-width:300px;max-height:420px}figcaption{padding:4px 0}</style>${rows.map((r) => `<div>${r.map(cell).join('')}</div>`).join('')}`)
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())))
  await page.locator('body').screenshot({ path: out })
  await page.close()
}

const s3 = (n) => `${n.toFixed(3)} s`

/** One move in words. */
function moveLine(m, { fps }) {
  const by = Object.entries(m.by).map(([k, v]) => `${{ x: 'sideways', y: 'up or down', w: 'width', h: 'height' }[k]} ${Math.abs(v)} px`).join(', ')
  const time = `Frame ${String(m.start).padEnd(7)} ${s3(m.start / fps)}  long ${m.long} (${s3(m.long / fps)})`
  const place = `at ${m.box.x},${m.box.y} ${m.box.w}x${m.box.h}`
  const held = m.drawn < 0.7 * (m.last - m.first + 1) && m.last - m.first > 5 ? `, new picture in only ${m.drawn} of ${m.last - m.first + 1} Frames` : ''
  const way = { in: 'comes in', out: 'leaves', moves: 'changes', changes: 'changes' }[m.way]
  const curve = m.curve === null ? 'over footage, so only when and where' : m.off > 0.03 ? `not clear: more than one thing moves here, or no plain curve. Look closer with --box=${m.box.x},${m.box.y},${m.box.w},${m.box.h} or a smaller part` : m.curve
  return `  ${time}  ${way}, ${m.how}${by ? ` (${by})` : ''}, ${curve}${held}  ${place}`
}

/** What the camera does in one Scene, a line for each move. */
function cameraLines({ state, moves, shake }, { fps }) {
  if (state === 'unsure') return ['cannot be told']
  const by = ({ kind, size }) => (kind === 'zoom' ? `${size} times as large` : kind === 'turn' ? `${size} degrees` : `${(size * 100).toFixed(1)}% of the picture's ${kind === 'pan' ? 'width' : 'height'}`)
  const lines = moves.map((v) => `${v.kind} ${v.way} from ${s3(v.start / fps)}, long ${s3(v.long / fps)}, ${by(v)}, ${v.curve ?? 'uneven'}${v.whip ? ', a whip' : ''}`)
  if (shake) lines.push(`by hand: shakes ${(shake.size * 100).toFixed(2)}% of the short side, ${shake.perSecond} times a second`)
  return lines.length ? lines : ['still']
}

function report(m) {
  const lines = [`${m.width}x${m.height}, ${m.fps.toFixed(2)} Frames a second, ${m.frames} Frames, ${s3(m.frames / m.fps)}`]
  if (!m.steady) lines.push('Its Frames are not evenly spaced (a phone or screen recording): they are counted at a steady rate, so a time can be one Frame off')
  lines.push('', `Cuts: ${m.cuts.length}`, ...m.cuts.map((c) => `  Frame ${String(c.frame).padEnd(7)} ${s3(c.time)}`))
  lines.push('', `Scenes: ${m.scenes.length}`, ...m.scenes.map((s) => `  Frame ${s.from} to ${s.to}  ${s3((s.to - s.from) / m.fps)}  ends on ${s.colors.map((c) => `${c.color} ${(c.share * 100).toFixed(1)}%`).join(', ')}`))
  lines.push('', 'Camera:', ...m.scenes.flatMap((s) => cameraLines(s.camera, m).map((line) => `  Frame ${String(s.from).padEnd(7)} ${line}`)))
  lines.push('', `Moves: ${m.moves.length}`, ...m.moves.map((v) => moveLine(v, m)))
  const events = [...m.cuts.map((c) => ({ f: c.frame, what: 'cut' })), ...m.moves.map((v) => ({ f: v.start, what: 'move' }))]
  lines.push('', m.sound ? `Sounds that start: ${m.sounds.length}` : 'No sound')
  for (const s of m.sounds) {
    const near = events.filter((e) => Math.abs(e.f - s.frame) <= 3).sort((a, b) => Math.abs(a.f - s.frame) - Math.abs(b.f - s.frame))[0]
    lines.push(`  Frame ${String(s.frame).padEnd(7)} ${s3(s.time)}  ${near ? `on the ${near.what} at Frame ${near.f}` : 'on nothing seen'}`)
  }
  return lines.join('\n')
}

async function stills([video, folder]) {
  const info = await probe(video)
  const [from, to, every] = [seconds('from'), seconds('to'), seconds('every')]
  const step = every ?? (from === undefined && to === undefined ? Math.max(1, Math.round(info.fps / 10)) : 1)
  if (!Number.isInteger(step) || step < 1) throw new Error('--every must be a whole number of Frames, 1 or more')
  const last = Math.min(Math.ceil(info.duration * info.fps) - 1, Math.floor((to ?? Infinity) * info.fps + 1e-6))
  const frames = []
  for (let f = Math.ceil((from ?? 0) * info.fps - 1e-6); f <= last; f += step) frames.push(f)
  if (!frames.length) throw new Error(`there is no Frame from ${from ?? 0} s to ${to ?? info.duration} s: the video is ${info.duration} s long`)
  if (frames.length > MAX_STILLS) throw new Error(`that is ${frames.length} stills, over ${MAX_STILLS}: give a shorter --from and --to, or a larger --every`)
  const out = outFolder(folder)
  const taken = takeStills(video, info, frames, out)
  const perSheet = 24
  await withBrowser(async (browser) => {
    for (let i = 0; i * perSheet < taken.length; i++) {
      const some = taken.slice(i * perSheet, (i + 1) * perSheet).map(({ f, file }) => ({ file, label: `Frame ${f}, ${s3(f / info.fps)}` }))
      const rows = []
      while (some.length) rows.push(some.splice(0, 6))
      await sheet(browser, rows, join(out, `sheet-${String(i + 1).padStart(2, '0')}.png`))
    }
  })
  console.log(`${taken.length} stills, one every ${step} Frame${step > 1 ? 's' : ''}, and ${Math.ceil(taken.length / perSheet)} sheets: ${out}`)
}

/** What the numbers of two videos say differs, one line each. */
function differences(a, b) {
  const out = []
  const [la, lb] = [a.frames / a.fps, b.frames / b.fps]
  if (Math.abs(a.width / a.height - b.width / b.height) > 0.02) out.push(`Shape: source ${a.width}x${a.height}, result ${b.width}x${b.height}`)
  if (Math.abs(la - lb) > 1.5 / a.fps) out.push(`Length: source ${s3(la)}, result ${s3(lb)}`)
  if (a.cuts.length !== b.cuts.length) out.push(`Cuts: source ${a.cuts.length}, result ${b.cuts.length}`)
  const apart = (x, y) => `${((y - x) * a.fps).toFixed(1)} Frames of the source`
  a.scenes.forEach((s, i) => {
    const t = b.scenes[i]
    if (!t) return
    const [ls, lt] = [(s.to - s.from) / a.fps, (t.to - t.from) / b.fps]
    if (Math.abs(ls - lt) > 1.5 / a.fps) out.push(`Scene ${i + 1} is ${s3(ls)} in the source, ${s3(lt)} in the result (${apart(ls, lt)})`)
    if (s.colors[0].color !== t.colors[0].color) {
      const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16))
      const far = Math.max(...rgb(s.colors[0].color).map((v, k) => Math.abs(v - rgb(t.colors[0].color)[k])))
      if (far > 8) out.push(`Scene ${i + 1} ends on ${s.colors[0].color} in the source, ${t.colors[0].color} in the result`)
    }
    // Moves of one Scene in the order they start, by their time in that Scene.
    const inScene = (m, scene) => m.moves.filter((v) => v.first >= scene.from && v.first < scene.to).map((v) => ({ ...v, at: (v.start - scene.from) / m.fps, takes: v.long / m.fps }))
    const [ma, mb] = [inScene(a, s), inScene(b, t)]
    if (ma.length !== mb.length) out.push(`Scene ${i + 1} has ${ma.length} moves in the source, ${mb.length} in the result`)
    ma.slice(0, mb.length).forEach((v, k) => {
      const u = mb[k]
      const name = `Scene ${i + 1}, move ${k + 1}`
      if (Math.abs(v.at - u.at) > 1.01 / a.fps) out.push(`${name} starts at ${s3(v.at)} in the source, ${s3(u.at)} in the result (${apart(v.at, u.at)})`)
      if (Math.abs(v.takes - u.takes) > 1.5 / a.fps) out.push(`${name} takes ${s3(v.takes)} in the source, ${s3(u.takes)} in the result (${apart(v.takes, u.takes)})`)
      if (v.curve !== u.curve && v.off <= 0.03 && u.off <= 0.03) out.push(`${name} eases ${v.curve} in the source, ${u.curve} in the result`)
      if (v.how !== u.how) out.push(`${name} ${v.how} in the source, ${u.how} in the result`)
    })
  })
  return out
}

async function compare([source, result, folder]) {
  if (!result) throw new Error('compare needs the source and the result')
  const [a, b] = [await probe(source), await probe(result)]
  const end = Math.min(a.duration, b.duration)
  // Not given: twelve moments, spread evenly, none on the very first or last Frame.
  const asked = option('at')?.split(',') ?? Array.from({ length: 12 }, (_, i) => String((end * (i + 0.5)) / 12))
  const pairs = asked.map((text) => {
    const [x, y = x] = text.split(':').map((v) => (v.trim() ? Number(v) : NaN))
    if (!(x >= 0 && y >= 0)) throw new Error(`--at must be seconds, like 0.5,1.2 or 2:2.4 (not "${text}")`)
    const [fx, fy] = [Math.round(x * a.fps), Math.round(y * b.fps)]
    if (x >= a.duration || y >= b.duration) throw new Error(`"${text}" is past the end: the source is ${s3(a.duration)} long, the result ${s3(b.duration)}`)
    return [Math.min(fx, Math.ceil(a.duration * a.fps) - 1), Math.min(fy, Math.ceil(b.duration * b.fps) - 1)]
  })
  const out = outFolder(folder)
  const shots = [[source, a, 0, 'source'], [result, b, 1, 'result']].map(([video, info, k, name]) => {
    mkdirSync(join(out, name))
    return new Map(takeStills(video, info, pairs.map((p) => p[k]), join(out, name)).map(({ f, file }) => [f, { file, label: `${name}, ${s3(f / info.fps)}` }]))
  })
  for (const [f, g] of pairs) if (!shots[0].has(f) || !shots[1].has(g)) throw new Error(`there is no picture at ${s3(f / a.fps)} of the source or ${s3(g / b.fps)} of the result: pick an earlier moment`)
  await withBrowser(async (browser) => {
    for (let i = 0; i * 6 < pairs.length; i++) {
      const some = pairs.slice(i * 6, (i + 1) * 6)
      await sheet(browser, [some.map(([f]) => shots[0].get(f)), some.map(([, f]) => shots[1].get(f))], join(out, `side-by-side-${String(i + 1).padStart(2, '0')}.png`))
    }
  })
  const found = differences(await measure(source), await measure(result))
  const text = `# Differences: ${basename(source)} and ${basename(result)}

## Measured

${found.map((d) => `- ${d}`).join('\n') || '- None'}

## Seen on the stills

For each moment: type, sizes, colours, layout, empty room, what is on its way in or out. Write "none" where there is none.

${pairs.map(([x, y]) => `- ${s3(x / a.fps)} of the source, ${s3(y / b.fps)} of the result:`).join('\n')}
`
  writeFileSync(join(out, 'differences.md'), text)
  console.log(`${text}\nStills side by side, and this list to fill in: ${out}`)
}

const what = process.argv[2]
try {
  if (!args[0] || !['measure', 'stills', 'compare'].includes(what)) throw new Error(USAGE)
  if (what === 'stills') await stills(args)
  else if (what === 'compare') await compare(args)
  else {
    const m = await measure(args[0], { box: option('box')?.split(',').map(Number) })
    console.log(process.argv.includes('--json') ? JSON.stringify(m) : report(m))
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 2
}
