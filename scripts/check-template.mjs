// Says if a Template folder (ADR 0011) is ready to ship: npm run template:check -- <template folder> [still at, seconds]
// One line per problem, FAIL <file>: <why>. When there is none it makes clip.mp4 and still.jpg from the example Scenes
// (template-clip.mjs), then plays it in the app (measure-play.mjs). Exits 0 when ready, 1 when not, 2 when it could not check.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { closeSync, cpSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { brotliDecompressSync } from 'node:zlib'
import { FILES, readTemplate } from '../skills/kapecut/read-template.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
/** The Design size of each format, as SKILL.md has them. */
const SIZES = { '9:16': { w: 1080, h: 1920 }, '16:9': { w: 1920, h: 1080 }, '1:1': { w: 1080, h: 1080 } }
const MADE = ['clip.mp4', 'still.jpg'] // by this checker
const LICENCE = 'LICENSE.txt' // of a look somebody else made
const MAX_FILES = 500 // what the app reads of one Template (src/main/templates.ts)
const MAX_CARD = 64 * 1024
const VIDEO = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.gif', '.mpg', '.mpeg', '.ts', '.wmv', '.flv']
const SOUND = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus']
const FONT = ['.woff2', '.woff', '.ttf', '.otf', '.ttc', '.eot']
const PICTURE = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.svg', '.bmp']

const [folder, stillAt] = process.argv.slice(2)
const dir = resolve(folder ?? '')
if (!folder || !statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(folder ? `${dir} is not a folder` : 'Usage: npm run template:check -- <template folder> [still at, seconds]')
  process.exit(2)
}

const problems = new Set()
const fail = (file, why) => problems.add(`${file}: ${why}`)
const read = (file) => readFileSync(join(dir, file), 'utf8')
const readJson = (file) => {
  try {
    return JSON.parse(read(file))
  } catch (e) {
    if (e.code !== 'ENOENT') fail(file, `is not valid JSON (${e.message})`)
    return null
  }
}

/** Every file, hidden ones too: a source video must not hide in one. Links are left out by the app, so they fail. */
function filesIn(at = '') {
  return readdirSync(join(dir, at), { withFileTypes: true }).flatMap((d) => {
    const path = at + d.name
    if (d.name === '.DS_Store') return []
    if (d.isDirectory()) return filesIn(`${path}/`)
    if (d.isFile()) return [path]
    fail(path, 'is a link: KapeCut leaves links out, so put the file itself there')
    return []
  })
}

/** A video by its first bytes, whatever its name is. */
function looksLikeVideo(file) {
  const head = Buffer.alloc(12)
  const fd = openSync(join(dir, file), 'r')
  readSync(fd, head, 0, 12, 0)
  closeSync(fd)
  const text = head.toString('latin1')
  return (text.slice(4, 8) === 'ftyp' && text.slice(8, 12) !== 'avif') || head.readUInt32BE(0) === 0x1a45dfa3 || (text.startsWith('RIFF') && text.slice(8, 11) === 'AVI') || text.startsWith('GIF8')
}

const OPEN = [/SIL OPEN FONT LICENSE[\s\S]*PERMISSION (&|AND) CONDITIONS[\s\S]*TERMINATION/i, /Apache License[\s\S]*Version 2\.0[\s\S]*TERMS AND CONDITIONS[\s\S]*Grant of Copyright License/i]
const OPEN_NAMED = /openfontlicense\.org|scripts\.sil\.org\/ofl|open font license|apache\.org\/licenses|apache license/i

/** What a .woff2 says about itself: its family, its licence, and if its maker forbids passing it on. */
function readFont(file) {
  const b = readFileSync(join(dir, file))
  if (b.toString('latin1', 0, 4) !== 'wOF2') throw new Error('not a woff2')
  // The table directory (W3C WOFF2, 4.1): known tags by number, lengths of 7 bits a byte.
  const TAGS = 'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
  let at = 48
  const number = () => {
    for (let n = 0; ; ) {
      const byte = b[at++]
      n = n * 128 + (byte & 127)
      if (!(byte & 128)) return n
    }
  }
  const tables = {}
  let offset = 0
  for (let i = b.readUInt16BE(12); i > 0; i--) {
    const flags = b[at++]
    const known = flags & 63
    const tag = known === 63 ? b.toString('latin1', at, (at += 4)) : TAGS.slice(known * 5, known * 5 + 4)
    const whole = number()
    const changed = tag === 'glyf' || tag === 'loca' ? flags >> 6 !== 3 : flags >> 6 !== 0
    const length = changed ? number() : whole
    tables[tag] = [offset, length]
    offset += length
  }
  const data = brotliDecompressSync(b.subarray(at, at + b.readUInt32BE(20)))
  const table = (tag) => data.subarray(tables[tag][0], tables[tag][0] + tables[tag][1])
  const name = table('name')
  const texts = {}
  for (let i = 0; i < name.readUInt16BE(2); i++) {
    const r = 6 + i * 12
    const [platform, id, length, from] = [0, 6, 8, 10].map((k) => name.readUInt16BE(r + k))
    const raw = name.subarray(name.readUInt16BE(4) + from, name.readUInt16BE(4) + from + length)
    texts[id] ??= platform === 1 ? raw.toString('latin1') : Buffer.from(raw).swap16().toString('utf16le')
  }
  return { family: texts[16] ?? texts[1] ?? '', licence: `${texts[13] ?? ''} ${texts[14] ?? ''}`.trim(), closed: (table('OS/2').readUInt16BE(8) & 2) !== 0 }
}

function checkFonts(files) {
  const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
  const licences = files.filter((f) => /^fonts\/[^/]+\.(txt|md)$/i.test(f)).map((f) => ({ f, text: read(f) }))
  const open = licences.filter(({ text }) => OPEN.some((o) => o.test(text)))
  for (const l of licences) if (!open.includes(l)) fail(l.f, 'is not the full text of an open licence (SIL Open Font License 1.1 or Apache 2.0)')
  for (const f of files.filter((f) => FONT.includes(extname(f).toLowerCase()))) {
    if (!f.startsWith('fonts/')) fail(f, 'a font belongs in fonts/, with its licence')
    if (extname(f).toLowerCase() !== '.woff2') {
      fail(f, 'must be a .woff2: that is what KapeCut ships, and what this checker can read the licence of')
      continue
    }
    let font
    try {
      font = readFont(f)
    } catch {
      fail(f, 'cannot be read as a .woff2 font')
      continue
    }
    if (font.closed) fail(f, 'its maker marked it as not to be passed on')
    if (!OPEN_NAMED.test(font.licence)) fail(f, `cannot be shipped: the font itself names ${font.licence ? `another licence ("${font.licence.slice(0, 80)}")` : 'no open licence'}`)
    if (!open.some((l) => plain(l.f + l.text).includes(plain(font.family)))) fail(f, `no licence for "${font.family}" in fonts/: put the full text of its open licence there, as OFL-${plain(font.family)}.txt`)
  }
  for (const f of files.filter((f) => /\.(html|js|css)$/i.test(f))) {
    const text = read(f)
    if (/\blocal\(\s*\\?["'][^)]*\)/.test(text)) fail(f, 'uses a font from the computer (local(...)): the next computer may not have it')
    if (/data:(application\/(x-)?font|font\/)/i.test(text)) fail(f, 'holds a font as text (data:): put the file in fonts/, with its licence')
  }
}

function checkGuide(files) {
  if (!files.includes('style.md')) return // readTemplate says so
  const text = read('style.md')
  for (const [heading, needs] of [['Colours', /#[0-9a-f]{3,6}\b/i], ['Type', /\d/], ['Layout', /\d/], ['Motion', /\d/], ['Pace', /\d/], ['Avoid', /\S/]]) {
    const name = heading === 'Colours' ? 'Colou?rs' : heading
    const part = new RegExp(`^#+ *${name}\\b[^\\n]*\\n([\\s\\S]*?)(?=^#|(?![\\s\\S]))`, 'im').exec(text)?.[1]
    if (part === undefined) fail('style.md', `has no "${heading}" heading`)
    else if (!needs.test(part)) fail('style.md', heading === 'Colours' ? '"Colours" holds no hex colour' : heading === 'Avoid' ? '"Avoid" is empty' : `"${heading}" holds no number: say how long, how big, how fast`)
  }
}

/** Runs a script of this repo; its output and exit code. */
const run = (script, ...args) =>
  new Promise((done) => {
    const p = spawn(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (out += d))
    p.on('error', (e) => done({ code: 2, out: e.message })).on('close', (code) => done({ code, out }))
  })

/** The Template as a film of another shape: a copy, its Scenes' canvas at that size, as an Agent does with an example (SKILL.md, Style). */
function inFormat(format, project, work) {
  const copy = join(work, format.replace(':', 'x'))
  cpSync(dir, copy, { recursive: true })
  const { w, h } = SIZES[format]
  writeFileSync(join(copy, 'project.json'), JSON.stringify({ ...project, size: { w, h } }))
  for (const scene of project.scenes) {
    const file = join(copy, scene)
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue
    writeFileSync(file, readFileSync(file, 'utf8').replace(/<canvas\b[^>]*>/gi, (tag) => (/\bid=["']?c["'\s>]/i.test(tag) ? tag.replace(/\bwidth=["']?\d+["']?/i, `width="${w}"`).replace(/\bheight=["']?\d+["']?/i, `height="${h}"`) : tag)))
  }
  return copy
}

/** Runs in the page before the Scene: keeps what is written on the canvas, where and in which font. */
function watchWords() {
  window.__words = []
  for (const draw of ['fillText', 'strokeText']) {
    const real = CanvasRenderingContext2D.prototype[draw]
    CanvasRenderingContext2D.prototype[draw] = function (text, x, y, ...max) {
      real.call(this, text, x, y, ...max)
      if (!String(text).trim() || this.globalAlpha < 0.05) return
      const m = this.measureText(text)
      const at = this.getTransform()
      const corners = [[-m.actualBoundingBoxLeft, -m.actualBoundingBoxAscent], [m.actualBoundingBoxRight, -m.actualBoundingBoxAscent], [-m.actualBoundingBoxLeft, m.actualBoundingBoxDescent], [m.actualBoundingBoxRight, m.actualBoundingBoxDescent]].map(([dx, dy]) => at.transformPoint({ x: x + dx, y: y + dy }))
      const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)]
      window.__words.push({ text: String(text).slice(0, 60), font: this.font, onScene: this.canvas.id === 'c', left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) })
    }
  }
}

/** What the final check does not look at: Parts there at all, words inside the picture, fonts from fonts/, nothing from the web. */
async function lookCloser(browser, copy, scene, { w, h }) {
  const page = await browser.newPage()
  const out = { all: [], shape: [], loaded: [] }
  const web = new Set()
  page.on('request', (r) => {
    if (/^(https?|wss?):/.test(r.url())) web.add(r.url())
    else if (r.url().startsWith('file:')) out.loaded.push(fileURLToPath(r.url().split(/[?#]/)[0]))
  })
  await page.addInitScript(watchWords)
  try {
    await page.goto(pathToFileURL(join(copy, scene)).href, { timeout: 90_000 }) // the browser's first page took a slow Windows more than 30 s
    const seen = await page.evaluate(async () => {
      await (window.ready ?? document.fonts.ready)
      const parts = [...(window.PARTS ?? [])].map(({ lane, label, from, to, box }) => ({ lane, label, from, to, box: box && { x: box.x, y: box.y, w: box.w, h: box.h } }))
      // Every Part is drawn halfway through its time, when it is at rest.
      for (const p of parts) {
        window.__words.length = 0
        await window.renderAt((p.from + Math.min(p.to, window.TOTAL)) / 2)
        p.words = [...window.__words]
      }
      return { draws: typeof window.renderAt === 'function', parts, fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')) }
    })
    if (seen.draws && !seen.parts.length) out.all.push('has no Parts: list what is in it in window.PARTS (SKILL.md, Parts)')
    const families = new Set()
    for (const { lane, label, box, words } of seen.parts) {
      for (const word of words) families.add(/(?:^|\s)[\d.]+px(?:\/\S+)?\s+("[^"]+"|'[^']+'|[^,]+)/.exec(word.font)?.[1].replace(/["']/g, '').trim() ?? word.font)
      if (lane !== 'type' || !box) continue
      const slack = 0.01 * Math.min(w, h)
      if (box.x < -slack || box.y < -slack || box.x + box.w > w + slack || box.y + box.h > h + slack) {
        out.shape.push(`the Part "${label}" is partly outside the ${w}x${h} picture`)
        continue
      }
      // Words that belong to another Part, such as huge ones cropped on purpose (a layout Part), are not looked at.
      for (const t of words) {
        const [x, y] = [(Math.max(0, t.left) + Math.min(w, t.right)) / 2, (t.top + t.bottom) / 2]
        const mine = x >= box.x && x <= box.x + box.w && y >= box.y - slack && y <= box.y + box.h + slack
        if (t.onScene && mine && (t.left < -slack || t.top < -slack || t.right > w + slack || t.bottom > h + slack)) out.shape.push(`the words "${t.text}" are cut off by the edge of the ${w}x${h} picture`)
      }
    }
    for (const f of families) if (!seen.fonts.includes(f)) out.all.push(`draws words in "${f}", which is not in fonts/: another computer shows another font`)
  } catch (e) {
    out.all.push(e.message.split('\n')[0]) // the final check has most likely said so too
  }
  for (const url of web) out.all.push(`loads ${url} from the web: a Template must work offline, with every file in its folder`)
  await page.close()
  return out
}

const files = filesIn()
if (files.length > MAX_FILES) fail(dir, `holds over ${MAX_FILES} files: KapeCut skips it`)
if (files.includes('template.json') && statSync(join(dir, 'template.json')).size > MAX_CARD) fail('template.json', 'is over 64 KB: KapeCut skips it')
const sizes = () => Object.fromEntries(files.filter((f) => !f.split('/').some((p) => p.startsWith('.'))).map((f) => [f, statSync(join(dir, f)).size]))
/** The one reader's own words (ADR 0011), each with the file it is about. */
const readCard = (card, sizes) => {
  const { template, problems } = readTemplate(card, sizes)
  for (const p of problems) {
    const file = [...FILES, 'template.json', 'examples/'].find((f) => p.startsWith(`${f} `))
    fail(file ?? 'template.json', file ? p.slice(file.length + 1) : p)
  }
  return template
}

const card = files.includes('template.json') ? readJson('template.json') : null
if (!files.includes('template.json')) fail('template.json', 'is missing')
// clip.mp4 and still.jpg are made at the end: what stands there now does not count. An unread card has said so already.
const made = Object.fromEntries(MADE.map((f) => [f, 1]))
if (card !== null) readCard(card, { ...sizes(), ...made })
else for (const f of FILES) if (!MADE.includes(f) && !files.includes(f)) fail(f, 'is missing')
if (card?.credit && !files.includes(LICENCE)) fail(LICENCE, 'is missing: the card credits somebody, so the licence they gave goes along')
checkGuide(files)
checkFonts(files)

const project = files.includes('project.json') ? readJson('project.json') : null
const scenes = Array.isArray(project?.scenes) ? project.scenes : []
const formats = Array.isArray(card?.formats) ? [...new Set(card.formats)].filter((f) => Object.hasOwn(SIZES, f)) : []
const examples = files.filter((f) => /^examples\/.+\.html$/.test(f))
if (project) {
  if (!scenes.length) fail('project.json', 'lists no Scenes')
  for (const f of examples) if (!scenes.includes(f)) fail(f, 'is not in project.json, so it is not in the clip')
  for (const s of scenes) if (!examples.includes(s)) fail('project.json', `lists ${JSON.stringify(s)}, which is not a Scene in examples/`)
  const first = SIZES[formats[0]]
  if (first && (project.size?.w !== first.w || project.size?.h !== first.h)) fail('project.json', `is ${project.size?.w}x${project.size?.h}, but the first format in template.json is ${formats[0]} (${first.w}x${first.h})`)
}

const work = mkdtempSync(join(tmpdir(), 'kapecut-template-'))
const stills = mkdtempSync(join(tmpdir(), 'kapecut-template-stills-'))
const used = new Set()
let cannot = ''
let allRan = false // every Scene ran in every format, so a file none of them loaded is one none of them needs
const good = scenes.filter((s) => examples.includes(s)) // the others are named above
if (good.length && formats.length) {
  const launch = (channel) => () => chromium.launch({ channel, args: ['--allow-file-access-from-files'] })
  const browser = await launch('chrome')().catch(launch('msedge')).catch(launch(undefined)).catch(() => null)
  if (!browser) cannot = 'No browser to check the Scenes in: install Google Chrome or Microsoft Edge'
  else {
    // Each format by itself, side by side: the final check as an Agent runs it, then a closer look.
    const results = await Promise.all(
      formats.map(async (format) => {
        const copy = inFormat(format, { ...project, scenes: good }, work)
        const { code, out } = await run('skills/kapecut/check-scenes.mjs', copy, join(stills, format.replace(':', 'x')))
        const failed = {}
        let scene = ''
        for (const line of out.split(/\r?\n/)) {
          scene = /^FAIL (.+)/.exec(line)?.[1] ?? (line.startsWith('  ') ? scene : '')
          if (scene && line.startsWith('  ')) (failed[scene] ??= []).push(line.trim())
        }
        const closer = {}
        for (const s of good) {
          const seen = await lookCloser(browser, copy, s, SIZES[format])
          closer[s] = seen
          for (const path of seen.loaded) used.add(path.slice(copy.length + 1).replaceAll('\\', '/'))
        }
        return { format, code, out, failed, closer }
      }),
    )
    await browser.close()
    allRan = results.every((r) => r.code === 0)
    for (const { code, out, format } of results) if (code !== 0 && code !== 1) cannot ||= `The final check could not run in ${format}: ${out.trim()}`
    for (const scene of [...good, ...new Set(results.flatMap((r) => Object.keys(r.failed)).filter((s) => !good.includes(s)))]) {
      const where = scene.replace(/^audio .*/, 'project.json')
      // What is wrong in every format is said once; the rest names the format it is wrong in.
      const said = results.map((r) => ({ format: r.format, why: [...new Set([...(r.failed[scene] ?? []), ...(r.closer[scene]?.all ?? [])])], shape: r.closer[scene]?.shape ?? [] }))
      for (const { format, why, shape } of said) {
        for (const p of why) fail(where, said.every((s) => s.why.includes(p)) ? p : `in ${format}, ${p}`)
        for (const p of shape) fail(where, `in ${format}, ${p}`)
      }
    }
  }
}
rmSync(work, { recursive: true, force: true, maxRetries: 10 })

// The folder holds what a Template needs and nothing else: a source video, or stills of it, never ships.
const pictures = []
for (const f of files) {
  const ext = extname(f).toLowerCase()
  if (['template.json', LICENCE, ...FILES].includes(f) || examples.includes(f) || /^fonts\/[^/]+\.(txt|md)$/i.test(f)) continue
  if (VIDEO.includes(ext) || looksLikeVideo(f)) fail(f, 'is a video: a Template holds none but its own clip.mp4. Keep the source outside the repo')
  else if (SOUND.includes(ext)) fail(f, 'is a sound: a Template holds none')
  else if (FONT.includes(ext) && ext !== '.woff2') continue // named above
  else if (f.split('/').some((p) => p.startsWith('.'))) fail(f, 'is hidden: KapeCut leaves it out, so take it away')
  else if (!used.has(f)) {
    if (allRan) fail(f, PICTURE.includes(ext) ? 'no example Scene loads it: a still of the source must not be here' : 'no example Scene loads it: take it away')
  } else if (PICTURE.includes(ext)) pictures.push(f)
}

if (cannot) {
  console.error(cannot)
  process.exit(2)
}
if (!problems.size) {
  console.log('No problems found. Making clip.mp4 and still.jpg from the example Scenes...')
  const { code, out } = await run('scripts/template-clip.mjs', dir, ...(stillAt ? [stillAt] : []))
  if (code !== 0) fail('clip.mp4', `could not be made: ${out.trim().split('\n').slice(0, 5).join(' ')}`)
  else {
    files.push(...MADE.filter((f) => !files.includes(f)))
    readCard(card, sizes())
    // CI's computers have no graphics card to speak of, so what they measure says nothing of a user's.
    if (!process.env.CI) {
      console.log('Playing it in the app, to see that it is smooth...')
      const { code, out } = await run('scripts/measure-play.mjs', dir)
      for (const [, file, why] of out.matchAll(/^SLOW (.+?): (.+)$/gm)) fail(file, `plays too slowly on this computer: ${why}. SKILL.md says what makes a Scene heavy`)
      if (code === 2) cannot = `Could not play it in the app: ${out.trim()}`
    }
  }
}

if (cannot) {
  console.error(cannot)
  process.exit(2)
}
for (const p of [...problems].sort()) console.log(`FAIL ${p}`)
if (formats.length && good.length) console.log(`Stills of every Scene in ${formats.join(', ')}, to look at: ${stills}`)
if (pictures.length) console.log(`Look at the pictures it ships, which must be your own and never from the source: ${pictures.join(', ')}`)
console.log(problems.size ? `NOT READY: ${problems.size} problem${problems.size > 1 ? 's' : ''}` : `READY: ${dir}`)
process.exitCode = problems.size ? 1 : 0
