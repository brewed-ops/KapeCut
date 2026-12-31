#!/usr/bin/env node
// The skill's final check: node check-scenes.mjs <project folder> [<stills folder>] [--at=<t>,<t>...] [--same-as=<original folder>] [--only=<scene>]
// Loads each Scene of project.json once, by itself in a headless Chrome or Edge, as KapeCut would, and prints PASS or FAIL
// per Scene with its errors, and a warning per type Part under what a chosen platform covers. Exits 1 when any Scene fails, 2 on a usage error, an unreadable Project or no browser.
// With Playwright it also writes start, middle and end stills of each Scene to the stills folder (default: a new temp
// folder), the same of what each Strip shows that plays only a part of its Scene, one of the middle of each join between two
// Strips and of what has effects or a colour, and one at each --at Scene time. Without it, it prints how to install it and runs the still check
// fallback, which catches less.
// --same-as: a Scene also fails when any Frame, its length, times or beats are not those of the same Scene in that copy of the
// Project, and each value of its Parts is tried (same-film.mjs). Needs Playwright.
// --only: looks at that one Scene, while you work on it. The last run is without it.
import { execSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import './kc-parts.js' // puts kcParts on globalThis
import { captionParts, readStyle, readWords, WORDS } from './captions.mjs'
import { covered, readPlatforms } from './safe-zones.mjs'
import { checkEffects, colours, flashTimes, placeEffects, tooManyFlashes } from './effects.mjs'
import { sameFilm, tryParts } from './same-film.mjs'
import { brandFaults, brandIn, logoMissing, watchBrand } from './brand.mjs'
import { OVER, readOver } from './over.mjs'
import { isSoftSound, isVoiceOf, outOfStep, playSound, readCut } from './sounds.mjs'
import { joinFrames, joinProgress, momentAt, momentPast, plainEntry, playStrip, readStrip } from './strips.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const STAND_IN = join(HERE, 'kc-video-stand-in.js')
// KapeCut's own reader of window.PARTS (ADR 0009), run inside the Scene's page, where the list is.
const READ_PARTS = readFileSync(join(HERE, 'read-parts.mjs'), 'utf8').replace(/^export /gm, '')
// What gives a Scene's Parts their values (ADR 0015): this copy runs in the check, as KapeCut runs its own.
const HELPER = join(HERE, 'kc-parts.js')
// What draws a join (ADR 0013), effects and colour (ADR 0032), run in a page of the check.
const [JOINS, MIXER] = ['joins.mjs', 'mixer.mjs'].map((f) => readFileSync(join(HERE, f), 'utf8').replace(/^export /gm, ''))
const PLAIN = ['fade', 'dip', 'push', 'wipe'] // the joins a plain canvas draws, as in KapeCut (viewer/joins.ts)
const LIMIT = 15_000 // KapeCut waits this long for window.ready
// Where KapeCut keeps the ffmpeg and ffprobe it fetched (src/main/video-tools.ts): not on the PATH of an Agent started outside it.
const DATA = { win32: process.env.APPDATA, darwin: join(homedir(), 'Library', 'Application Support') }[process.platform] ?? process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config')
const OWN_TOOLS = join(DATA, 'KapeCut', 'video-tools')

const quit = (message) => {
  writeSync(2, `${message}\n`) // sync: process.exit can cut off an async write to a pipe (macOS)
  process.exit(2)
}

const USAGE = 'Usage: node check-scenes.mjs <project folder> [<stills folder>] [--at=<t>,<t>...] [--same-as=<original folder>] [--only=<scene>]'
const argv = process.argv.slice(2)
const [dirArg, outArg] = argv.filter((a) => !a.startsWith('--'))
const atArg = argv.find((a) => a.startsWith('--at='))
// Extra still times (the beats a Scene animates), in Scene seconds.
const at = atArg ? atArg.slice(5).split(',').map(Number) : []
if (!dirArg || at.some((t) => !Number.isFinite(t) || t < 0)) quit(USAGE)
const dir = resolve(dirArg)
const readProject = (folder) => {
  try {
    return JSON.parse(readFileSync(join(folder, 'project.json'), 'utf8'))
  } catch (e) {
    quit(`Cannot read ${join(folder, 'project.json')}: ${e.message}`)
  }
}
const project = readProject(dir)
// The Project as it was before the Scenes were rewritten.
const sameArg = argv.find((a) => a.startsWith('--same-as='))?.slice(10)
if (sameArg === '') quit(USAGE)
const original = sameArg && resolve(sameArg)
if (original) readProject(original)
if (original === dir) quit('--same-as must be a copy made before the edits, not the Project itself')
const { size, fps, scenes } = project ?? {}
if (!size || !fps || !Array.isArray(scenes) || !scenes.length) quit('project.json needs size, fps and scenes')
// The Strips (ADR 0013) and the cuts of the sounds. KapeCut refuses the whole file for a bad one, so nothing else is worth checking first.
let strips = []
try {
  strips = scenes.map(readStrip)
  if (Array.isArray(project.audio)) project.audio.forEach((a, i) => a && readCut(a, `project.json: audio[${i}]`))
  if (project.effects !== undefined) checkEffects(project.effects, (why) => { throw new Error(`project.json: ${why}`) }, ['start', 'end'], true)
} catch (e) {
  quit(e.message)
}
const files = [...new Set(strips.map((s) => s.file))]
const only = argv.find((a) => a.startsWith('--only='))?.slice(7)
if (only !== undefined && !files.includes(only)) quit(`--only: project.json has no Scene ${only}`)
// Where it will be posted (ADR 0012). None picked: nothing to warn about.
let platforms = []
try {
  if (project.platforms !== undefined) platforms = readPlatforms(project.platforms)
} catch (e) {
  quit(e.message)
}
/** A warning per type Part that reaches into what a platform covers. Never a failure: the numbers are a guide. */
const zoneWarnings = (parts) =>
  parts.flatMap(({ lane, label, box, places }) => {
    const all = lane !== 'type' || !box ? [] : places ?? [box]
    const by = all.map((b) => covered(b, platforms, size)).find((by) => by.length) ?? []
    const names = by.map((p) => `${p.name} (${p.sides.join(', ')})`).join(' and ')
    return by.length ? [`type Part "${label}" reaches into what ${names} cover${by.length > 1 ? '' : 's'}`] : []
  })
// The values the user changed by hand in KapeCut. What is wrong there is the user's or KapeCut's, so it never fails a Scene.
const editsFile = join(dir, 'edits.json')
const { scenes: edits, problems: editProblems } = globalThis.kcParts.readEdits(existsSync(editsFile) ? readFileSync(editsFile, 'utf8') : '')
/** A Scene's path as edits.json has it. */
const editKey = (file) => String(file).split('/').filter((p) => p && p !== '.').join('/')
// What KapeCut heard in the user's clips and voice recordings (#120): it puts the captions in the Scenes, here as there.
const wordsFile = join(dir, WORDS)
const words = readWords(existsSync(wordsFile) ? readFileSync(wordsFile, 'utf8') : '')
const captionsOf = (file) => captionParts({ file, audio: project.audio, words, size, platforms, captions: project.captions, strips: placed() })
/** Each Strip with its place in the film, up to the first whose Scene did not open yet. */
function placed() {
  let at = 0
  return strips.map((strip) => {
    const total = totals.get(strip.file)
    const play = strip.off || total === undefined ? undefined : playStrip(strip, total, fps)
    const start = at
    if (!strip.off) at += play ? play.frames / fps : NaN
    return { file: strip.file, start, ...(play && Number.isFinite(start) && { play }) }
  })
}
// The film's Brand (ADR 0041), and which files of a logo the film shows.
const brandFile = join(dir, 'brand', 'brand.json')
let brand = null
try {
  if (existsSync(brandFile)) brand = brandIn(JSON.parse(readFileSync(brandFile, 'utf8')))
} catch {} // KapeCut tells the user
const logos = (Array.isArray(project.over) ? project.over : []).map((o) => String(o?.file ?? ''))
const lost = (id, file) => `edits.json: "${id}" in ${file} changes nothing, as its Part is gone. It is kept`
/** Is each kc-parts.js the Scene loads there, and the one of this folder? Without it the page cannot be opened alone. */
function checkHelper(urls, errors, warnings) {
  const text = (path) => readFileSync(path, 'utf8').replaceAll('\r', '')
  for (const url of urls) {
    const path = fileURLToPath(url)
    const name = relative(dir, path).replaceAll('\\', '/')
    if (!existsSync(path)) errors.push(`${name} is missing: copy kc-parts.js from this skill's folder there`)
    else if (text(path) !== text(HELPER)) warnings.push(`${name} is not the copy in this skill's folder, which KapeCut uses: copy it again`)
  }
}
// KapeCut's rule (parseProject): every file project.json names stays inside the Project folder.
const outside = (f) => typeof f !== 'string' || !f || f.startsWith('/') || f.includes('\\') || f.split('/').includes('..')

// Playwright from the Project, the current folder, this skill's folder, then the global npm folder.
function findPlaywright() {
  const from = (folder) => {
    try {
      return createRequire(join(folder, 'x.js'))('playwright')
    } catch {
      return null
    }
  }
  for (const folder of [dir, process.cwd(), HERE]) {
    const pw = from(folder)
    if (pw) return pw
  }
  try {
    return from(execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15_000 }).trim())
  } catch {
    return null
  }
}

/** The edits of a Scene. */
const editsOf = (file) => (Object.hasOwn(edits, editKey(file)) ? edits[editKey(file)] : {})
/** A page set up as KapeCut's, no Scene in it yet. */
async function newPage(browser, file) {
  const page = await browser.newPage()
  // KapeCut's /kc-video.js is not there outside KapeCut: the stand-in draws the video, and the load error is expected.
  await page.addInitScript({ path: STAND_IN })
  await page.addInitScript({ path: HELPER })
  if (brand) await page.addInitScript(`window.kapecutBrand = (${watchBrand})(window)`)
  await page.addInitScript((given) => void (window.kapecutEdits = () => given), { size, edits: editsOf(file), captions: captionsOf(file) })
  return page
}

/** A Scene of the Project in `folder`, in a page of its own, ready to draw. */
async function openScene(browser, folder, file) {
  const page = await newPage(browser, file)
  await page.goto(pathToFileURL(join(folder, file)).href)
  await page.evaluate((limit) => {
    const late = new Promise((_, no) => setTimeout(() => no(new Error('window.ready never resolved')), limit))
    return Promise.race([Promise.resolve(window.ready ?? document.fonts.ready).then(() => {}), late])
  }, LIMIT)
  if (!(await page.evaluate(() => typeof window.renderAt === 'function' && typeof window.TOTAL === 'number' && !!document.getElementById('c')))) throw new Error('the original does not draw, so there is nothing to compare with')
  return page
}

const totals = new Map() // the length of each Scene that opened, by file
/** Scene time t of a Scene as a picture (a data URL). */
async function pictureOf(browser, file, t) {
  const page = await openScene(browser, dir, file)
  await page.evaluate(({ t, limit }) => Promise.race([window.renderAt(t), new Promise((_, no) => setTimeout(() => no(new Error(`renderAt(${t}) never returned`)), limit))]).then(() => {}), { t, limit: LIMIT })
  const png = await page.locator('#c').screenshot()
  await page.close()
  return `data:image/png;base64,${png.toString('base64')}`
}
/** Two pictures, or the one, as KapeCut makes them the film's: a PNG. `drawn` as in viewer/scene-layout.ts, less the files; pictures: data URLs. */
async function mixed(browser, drawn, pictures) {
  const { mix, over } = drawn
  const plain = mix && PLAIN.includes(mix.join.kind) && !over.length && !Object.values(drawn.pictures).some((d) => d.color || d.effects.length)
  const page = await browser.newPage()
  const url = await page.evaluate(`(async () => {
    const { drawn, pictures, w, h } = ${JSON.stringify({ drawn, pictures, ...size })}
    const load = async (src) => { const picture = Object.assign(new Image(), { src }); await picture.decode(); return picture }
    if (${!!plain}) {
      ${JOINS}
      const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')
      for (const step of joinSteps(drawn.mix.join, drawn.mix.p)) paintStep(g, w, h, await load(pictures[step.side]), step)
      return g.canvas.toDataURL()
    }
    const painter = (() => { ${MIXER}
      return createPainter() })()
    if (!painter) return ''
    for (const side in pictures) painter.take(side, await load(pictures[side]))
    painter.paint(drawn, { w, h, film: { w, h } })
    return painter.canvas.toDataURL()
  })()`)
  await page.close()
  if (!url) throw new Error('this browser has no graphics card for it; KapeCut draws it')
  return Buffer.from(url.split(',')[1], 'base64')
}
/** A still of the middle of each join and of all that has effects or a colour, as KapeCut draws it, and what is wrong there. Never a failure: the film plays. */
async function checkMixed(browser, out) {
  const over = project.effects ?? []
  if (over.length || strips.some((s) => s.join || s.effects?.length || colours(s.color))) mkdirSync(out, { recursive: true })
  const plays = strips.map((s) => (s.off || !totals.has(s.file) ? undefined : playStrip(s, totals.get(s.file), fps)))
  let frames = 0
  const starts = plays.map((p) => (frames += p?.frames ?? 0) - (p?.frames ?? 0))
  /** What Strip i shows `into` Frames after it starts, before it and past its end too, and what is done to it. */
  const moment = (i, into) => {
    const [play, strip] = [plays[i], strips[i]]
    const at = momentPast(play, totals.get(strip.file), into / fps, fps)
    const clock = play.speed ? { now: play.from + (into / fps) * play.speed, start: play.from, end: play.end, speed: play.speed } : { now: into / fps, start: 0, end: play.len, speed: 0 }
    return { file: strip.file, at, dressed: { ...(colours(strip.color) && { color: strip.color }), effects: placeEffects(strip.effects, clock) } }
  }
  const overAt = (f) => over.filter((e) => e.start <= f / fps + 1e-6 && f / fps < e.end - 1e-6).flatMap((e) => placeEffects([e], { now: f / fps, start: -Infinity, end: Infinity, speed: 1 }, ['start', 'end']))
  const still = async (name, say, mix, sides, f) => {
    try {
      const pictures = {}
      for (const side in sides) pictures[side] = await pictureOf(browser, sides[side].file, sides[side].at)
      writeFileSync(join(out, name), await mixed(browser, { mix, pictures: Object.fromEntries(Object.entries(sides).map(([k, { dressed }]) => [k, dressed])), over: overAt(f) }, pictures))
    } catch (e) {
      say(`no still of it could be made (${String(e.message).split('\n')[0]})`)
    }
  }
  const flashes = over.flatMap((e) => flashTimes(e, e.start, e.end))
  for (const [i, { file, join: joined, effects = [], color }] of strips.entries()) {
    const play = plays[i]
    if (!play?.frames) continue
    for (const e of effects) {
      const [from, to] = play.speed ? [e.from ?? play.from, e.to ?? play.end].map((t) => (t - play.from) / play.speed) : [e.from ?? 0, e.to ?? play.len]
      flashes.push(...flashTimes(e, from, Math.min(to, play.len)).filter((t) => t >= 0).map((t) => starts[i] / fps + t))
    }
    if (effects.length || colours(color)) {
      const half = Math.floor(play.frames / 2)
      await still(`strip-${i + 1}-effects.png`, (text) => console.log(`warning: the effects of ${file}, number ${i + 1} in the film: ${text}`), undefined, { in: moment(i, half) }, starts[i] + half)
    }
    if (!joined) continue
    const say = (text) => console.log(`warning: the join into ${file}, number ${i + 1} in the film: ${text}`)
    const before = strips.slice(0, i).reduce((last, s, j) => (s.off || plays[j]?.frames === 0 ? last : j), -1)
    if (before < 0) say('no Scene comes before it, so nothing is drawn')
    if (before < 0 || !plays[before]) continue
    const at = joinFrames(joined.length, plays[before].frames, play.frames, fps)
    const has = at.before + at.after
    if (!has) say('one of the two Scenes has a single Frame there, so nothing is drawn')
    else if (joined.length > (has + 1) / fps) say(`it is ${(has / fps).toFixed(2)}s long and not ${joined.length.toFixed(2)}s, as it takes at most half of each Scene`)
    if (!has) continue
    if (joined.kind === 'flash') flashes.push(starts[i] / fps)
    await still(`join-${i + 1}-middle.png`, say, { join: joined, p: joinProgress(at, 0, fps), step: 1 / (has + 1) }, { out: moment(before, plays[before].frames), in: moment(i, 0) }, starts[i])
  }
  for (const [n, e] of over.entries()) {
    const f = Math.min(Math.floor(((e.start + e.end) / 2) * fps), frames - 1)
    const i = plays.findLastIndex((p, j) => p?.frames && starts[j] <= f)
    const say = (text) => console.log(`warning: the effect ${n + 1} over the film, ${e.kind}: ${text}`)
    if (e.start * fps >= frames) say('it begins after the film ends, so nothing is drawn')
    else if (i >= 0) await still(`effect-${n + 1}-middle.png`, say, undefined, { in: moment(i, f - starts[i]) }, f)
  }
  const fast = tooManyFlashes(flashes)
  if (fast !== undefined) console.log(`warning: more than three flashes within a second from ${fast.toFixed(2)}s on: that can set off a seizure in people with photosensitive epilepsy. Take one out`)
}

/** The voices of clips that this Scene shows (ADR 0017). */
const voicesOf = (file) => (Array.isArray(project.audio) ? project.audio : []).filter((a) => a && isVoiceOf(a, file))

let parts = 0
let editable = 0
/** own: the Strips of this Scene that say more than its name, as { n, strip }, n counted from 1. */
async function checkScene(browser, url, out, own, warnings, file, lines) {
  const page = await newPage(browser, file)
  const mine = editsOf(file)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/\/kc-(video|parts)\.js$/.test(m.location().url) && errors.push(m.text()))
  // KapeCut gives a Scene no internet (ADR 0024), so what works here because of it would be broken there.
  const outside = new Set()
  page.on('request', (r) => {
    if (!/^(https?|wss?):/.test(r.url()) || outside.has(r.url())) return
    outside.add(r.url())
    errors.push(`it needs something from the internet (${new URL(r.url()).host}): save it in the Project and use that file`)
  })
  // Each runs in the page, so each builds its own timeout: page.evaluate takes no closures.
  try {
    await page.goto(url)
    checkHelper(await page.evaluate(() => [...document.scripts].map((s) => s.src.replace(/[?#].*/, '')).filter((src) => /^file:.*\/kc-parts\.js$/.test(src))), errors, warnings)
    // What KapeCut checks before the first Frame.
    const total = await page.evaluate(
      async ({ w, h, limit }) => {
        const late = new Promise((_, reject) => setTimeout(() => reject(new Error(`window.ready never resolved (waited ${limit / 1000}s)`)), limit))
        await Promise.race([window.ready ?? document.fonts.ready, late])
        const c = document.getElementById('c')
        if (typeof window.renderAt !== 'function') throw new Error('no window.renderAt(t)')
        if (!c || c.width !== w || c.height !== h) throw new Error(`no <canvas id="c"> of ${w}x${h}`)
        const T = window.TOTAL
        if (typeof T !== 'number' || !(T >= 0) || T === Infinity) throw new Error('no window.TOTAL length in seconds')
        return T
      },
      { ...size, limit: LIMIT },
    )
    totals.set(file, total)
    // A voice with a place of its own in the film: what it says here is known once this Scene's length is.
    if (readStyle(project.captions)) await page.evaluate((given) => window.kcParts?.live?.captions(given), captionsOf(file))
    // KapeCut skips a bad Part and plays the Scene; here it fails, so it gets fixed.
    const { parts: listed, problems } = await page.evaluate(`(() => {
      ${READ_PARTS}
      try {
        return readParts(window.PARTS, { ...${JSON.stringify({ total, size })}, ids: !!window.kcParts?.live })
      } catch {
        return { parts: [], problems: ['PARTS could not be read'] } // reading window.PARTS itself threw
      }
    })()`)
    errors.push(...problems)
    const live = await page.evaluate(() => window.kcParts?.live && { problems: window.kcParts.live.problems, gone: window.kcParts.live.gone })
    warnings.push(...(live?.problems ?? []).map((p) => `edits.json: ${p}`), ...(live?.gone ?? Object.keys(mine)).map((id) => lost(id, file)))
    // One with points is looked at where it is in each Frame: its box in the list is all it goes over.
    const isMoving = (id) => ['x', 'y', 'w', 'h'].some((n) => typeof mine[id]?.[n] === 'object')
    for (const part of platforms.length ? listed.filter((p) => p.id && isMoving(p.id)) : []) {
      const count = Math.ceil((part.to - part.from) * fps)
      part.places = await page.evaluate(({ id, from, count, fps }) => Array.from({ length: count }, (_, f) => window.kcParts.live.at(id, from + f / fps)).map(({ x, y, w, h }) => ({ x, y, w, h })), { id: part.id, from: part.from, count, fps })
    }
    warnings.push(...zoneWarnings(listed))
    const end = Math.max(0, total - 1 / fps)
    const stills = [['start', 0], ['middle', total / 2], ['end', end], ...at.map((t) => [`t${t}`, t])].map(([name, t]) => [`${out}-${name}`, t])
    for (const { n, strip } of own) {
      const play = playStrip(strip, total, fps)
      if (play.problem) warnings.push(`its Strip, number ${n} in the film: ${play.problem}`)
      const last = play.frames - 1
      const shown = [['start', 0], ['middle', Math.floor(last / 2)], ['end', last]].map(([name, f]) => [name, momentAt(play, f / fps, fps)])
      if (!strip.off) stills.push(...shown.map(([name, t]) => [join(dirname(out), `strip-${n}-${name}`), t]))
    }
    const voices = voicesOf(file).map((voice) => ({ voice, length: lengthOf(join(dir, voice.file)) }))
    // Drawn to compare them with the voice, no still kept: near each end of a voice and in its middle.
    for (const { voice: v, length = 0 } of voices) {
      const long = Math.min(v.to ?? length, length || Infinity) - (v.from ?? 0)
      if (long > 0) stills.push(...[2 / fps, long / 2, long - 3 / fps].map((s) => [undefined, v.start + s]).filter(([, t]) => t >= 0 && t < total))
    }
    const parted = new Set()
    for (const [path, t] of stills) {
      const draw = ({ t, limit }) => {
        const late = new Promise((_, reject) => setTimeout(() => reject(new Error(`renderAt(${t}) never returned (waited ${limit / 1000}s)`)), limit))
        return Promise.race([window.renderAt(t), late])
      }
      await page.evaluate(() => void (window.kcVideoAsked = []))
      await page.evaluate(draw, { t, limit: LIMIT })
      if (path) await page.locator('#c').screenshot({ path: `${path}.png` })
      const asked = voices.length ? await page.evaluate(() => window.kcVideoAsked) : []
      for (const { voice, length } of voices) {
        const wrong = !parted.has(voice) && outOfStep(voice, t, asked, fps, length)
        if (wrong) parted.add(voice), errors.push(wrong)
      }
    }
    if (brand) {
      // More moments than the stills: what comes and goes between them is looked at too
      for (let i = 0; i < 12; i++) await page.evaluate((t) => Promise.race([window.renderAt(t), new Promise((r) => setTimeout(r, 2000))]).then(() => {}), (total * i) / 12)
      const drawn = await page.evaluate(() => window.kapecutBrand.take())
      logos.push(...drawn.logos.map((l) => l.file))
      const theirs = [...Object.values(mine), ...captionsOf(file)].flatMap((v) => (typeof v.font === 'string' ? [v.font] : []))
      errors.push(...brandFaults(brand, drawn, listed, theirs))
    }
    if (original && !existsSync(join(original, file))) errors.push('is not in the original, so there is nothing to compare with')
    else if (original) {
      const now = await openScene(steady, dir, file)
      const same = await sameFilm({ page: now, open: () => openScene(steady, original, file), fps, limit: LIMIT })
      const tried = await tryParts({ page: now, fps, size, edits: mine })
      await now.close()
      errors.push(...same.errors, ...tried.errors)
      lines.push(...same.lines, ...tried.lines)
      warnings.push(...tried.warnings)
      parts += tried.parts
      editable += tried.editable
    }
  } catch (e) {
    // A window.ready that rejects or hangs, a contract check, a renderAt that throws or hangs.
    errors.push(e.message.split('\n')[0].replace(/^page\.evaluate: (Error: )?/, ''))
  }
  await page.close()
  return errors
}

// The places KapeCut's Setup looks (src/main/setup-checks.ts findBrowser), so a browser Setup found is found here.
function findBrowser() {
  const env = process.env
  if (process.platform === 'win32')
    return [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA]
      .filter(Boolean)
      .flatMap((root) => ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].map((b) => join(root, b)))
      .find((p) => existsSync(p))
  if (process.platform === 'darwin')
    return ['/Applications', join(homedir(), 'Applications')]
      .flatMap((apps) => ['Google Chrome', 'Microsoft Edge', 'Chromium'].map((b) => `${apps}/${b}.app/Contents/MacOS/${b}`))
      .find((p) => existsSync(p))
  // Flatpak puts its launchers (named by app id) on PATH too.
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'com.google.Chrome', 'org.chromium.Chromium', 'com.microsoft.Edge']
  return (env.PATH ?? '').split(delimiter).flatMap((d) => names.map((b) => join(d, b))).find((p) => existsSync(p))
}

// The still check with logging: a Scene fails on an uncaught error from its own files or a failed window.ready.
function stillCheck(exe, url) {
  const profile = mkdtempSync(join(tmpdir(), 'kapecut-check-'))
  const args = ['--headless', '--disable-gpu', '--allow-file-access-from-files', `--user-data-dir=${profile}`, '--enable-logging=stderr', '--virtual-time-budget=3000', '--dump-dom', `${url}?t=0`]
  const r = spawnSync(exe, args, { encoding: 'utf8', timeout: 2 * LIMIT, maxBuffer: 64 << 20 })
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  } catch {}
  // A browser killed by the timeout or failing to run never drew the Scene: not a pass.
  if (r.error || r.signal) return [`the browser did not finish the Scene (${r.error?.message ?? r.signal}): it may hang`]
  // dump-dom on stdout, console lines on stderr: read both.
  const log = `${r.stdout ?? ''}${r.stderr ?? ''}`
  const uncaught = log.split(/\r?\n/).filter((l) => /CONSOLE.*"Uncaught/.test(l) && l.includes('source: file:')).map((l) => /"(.*)", source/.exec(l)?.[1] ?? l)
  // The video stand-in needs Playwright's init script: such a Scene cannot run here, so it is not a pass.
  if (uncaught.some((e) => e.includes('kcVideo is not defined'))) return ['draws a video (kcVideo): install Playwright to check it']
  const ready = /window\.ready failed[^<]*/.exec(log)
  return ready ? [...uncaught, ready[0]] : uncaught
}

const pw = findPlaywright()
let browser = null
let steady = null // draws without the graphics card, which gives the same Scene a level apart from one page to the next
let exe = null
let out = null
if (pw) {
  // Chrome, then Edge, then Playwright's own Chromium (npx playwright install chromium).
  const launch = (...more) => {
    const on = (channel) => () => pw.chromium.launch({ args: ['--allow-file-access-from-files', ...more], channel })
    return on('chrome')().catch(on('msedge')).catch(on(undefined)).catch(() => null)
  }
  browser = await launch()
  if (browser && original) steady = await launch('--disable-gpu', '--disable-accelerated-2d-canvas', '--use-angle=swiftshader', '--enable-unsafe-swiftshader')
  if (!browser) quit('Playwright found no browser to launch: install Google Chrome, or run npx playwright install chromium')
  out = outArg ? resolve(outArg) : mkdtempSync(join(tmpdir(), 'kapecut-stills-'))
} else {
  if (original) quit('--same-as needs Playwright: npm install playwright, in the Project folder or with -g, then run this again')
  console.log('Playwright is not installed, so this runs the still check fallback. It catches less: no console.error, Scene contract, PARTS, safe zone, renderAt or hanging window.ready checks.')
  console.log('For the full check: npm install playwright, in the Project folder or with -g, then run this again. It uses your Chrome or Edge.')
  exe = findBrowser()
  if (!exe) quit('No Chrome or Edge found for the still check: install Google Chrome or Microsoft Edge')
}

let failed = 0
for (const file of files) {
  if (only !== undefined && file !== only) continue
  const i = strips.findIndex((s) => s.file === file)
  const own = strips.flatMap((strip, k) => (strip.file === file && typeof plainEntry(strip) !== 'string' ? [{ n: k + 1, strip }] : []))
  const path = join(dir, file)
  const warnings = []
  const lines = []
  // One Scene per page, a new page each time, so one Scene's globals never hide another's missing function.
  const errors = outside(file) ? [`${file} must be a file inside the Project folder`] : !existsSync(path) ? [`${file} is missing`] : browser ? await checkScene(browser, pathToFileURL(path).href, join(out, `scene-${i + 1}`), own, warnings, file, lines) : stillCheck(exe, pathToFileURL(path).href)
  if (errors.length) failed++
  console.log(`${errors.length ? 'FAIL' : 'PASS'} ${file}`)
  for (const line of [...errors, ...lines]) console.log(`  ${line}`)
  for (const w of warnings) console.log(`  warning: ${w}`)
}
if (browser && only === undefined) await checkMixed(browser, out)
const noLogo = brand && browser && only === undefined && !failed && logoMissing(brand, logos)
if (noLogo) {
  failed++
  console.log(`FAIL brand\n  ${noLogo}`)
}
await browser?.close()
await steady?.close()
for (const p of editProblems) console.log(`warning: ${p}`)
for (const problem of readOver(project.over).problems) console.log(`warning: ${problem}`)
const overThere = new Set((Array.isArray(project.over) ? project.over : []).map((o) => o?.id)) // what lies over the film (ADR 0031) has its edits under `over`
for (const file of Object.keys(edits)) if (file === OVER) { for (const id of Object.keys(edits[file])) if (!overThere.has(id)) console.log(`warning: ${lost(id, file)}`) } else if (!files.some((f) => editKey(f) === file)) for (const id of Object.keys(edits[file])) console.log(`warning: ${lost(id, file)}`)
/** Seconds a sound file lasts, by the ffprobe on PATH or KapeCut's own; undefined without one. */
function lengthOf(path) {
  const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]
  for (const ffprobe of ['ffprobe', join(OWN_TOOLS, 'ffprobe')]) {
    const r = spawnSync(ffprobe, args, { encoding: 'utf8', timeout: 15_000, windowsHide: true })
    if (Number(r.stdout)) return Number(r.stdout)
  }
}
// A listed Audio file that is missing stops the Export. One that got shorter than its cut plays less, or nothing.
for (const a of Array.isArray(project.audio) ? project.audio : []) {
  const file = a?.file
  if (a?.scene !== undefined) {
    const own = strips.filter((s) => !s.off && isVoiceOf(a, s.file))
    if (!own.length) console.log(`warning: audio ${file}: the film does not show its Scene ${a.scene}, so it is not heard`)
    else if (!a.paced && !isSoftSound(a) && own.some((s) => (s.speed ?? 1) !== 1)) console.log(`warning: audio ${file}: it is silent where ${a.scene} plays at another speed`)
  }
  const problem = outside(file) ? 'must be a file inside the Project folder' : !existsSync(join(dir, file)) ? 'is missing' : null
  if (problem) failed++, console.log(`FAIL audio ${file}\n  ${file} ${problem}`)
  else if (a.from || a.to !== undefined) {
    const length = lengthOf(join(dir, file))
    const short = length && playSound(a, length).problem
    if (short) console.log(`warning: audio ${file}: ${short}`)
  }
}
if (original) console.log(`${editable} of ${parts} Parts can be edited`)
if (browser) console.log(`Stills (start, middle, end of each Scene): ${out}`)
console.log(failed ? `${failed} failed` : only !== undefined ? `${only} passes. The other Scenes were not looked at` : `All ${files.length} Scenes pass`)
process.exitCode = failed ? 1 : 0
