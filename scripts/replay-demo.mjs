// The demo Project behind the README's film, moving preview and still: "Your cut is served", a 14 s film about KapeCut in 16:9.
// Its worlds, figures and fonts are those of the Template built-in-the-dark, here over the whole picture instead of on a laptop. Its
// sound is made from KapeCut's own sounds (src/renderer/crew/sounds.ts). scripts/readme-shot.mjs runs it.
// Usage: node scripts/replay-demo.mjs <outDir>
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { makeSound } from '../src/renderer/crew/sounds.ts'

const FPS = 60
/** The worlds' own Frames in each Scene, and its Parts: [id, lane, words or label, from, to, more], in those Frames. */
const WORD = { size: 250, color: '#fff6e6', ease: 'settle' }
const NAME = { x: 115, y: 690, w: 1150, h: 175, size: 116, color: '#fff3df', ease: 'settle' }
const SCENES = [
  ['opening', 632, 718, [
    ['cup', 'layout', 'the cup', 632, 716], ['beans', 'layout', 'a storm of beans', 632, 716],
    ['push', 'camera', 'push in', 632, 700], ['sweep', 'light', 'first sweep', 636, 712, { color: '#ffb43a' }]]],
  ['hill', 718, 782, [
    ['kape', 'layout', 'KAPE on the hill', 718, 780], ['cup', 'layout', 'the cup lands', 722, 780],
    ['ring', 'light', 'ring sweep', 720, 776, { color: '#ff5a2c' }]]],
  ['doors', 898, 960, [
    ['doors', 'layout', 'four doors', 898, 960], ['into', 'camera', 'into the first', 922, 960],
    ['rings', 'light', 'button rings', 900, 950, { color: '#b7a6ff' }]]],
  ['your', 960, 1056, [
    ['place', 'layout', 'the green hills', 960, 1056], ['kape', 'layout', 'KAPE with a cup', 962, 1050],
    ['word', 'type', 'Your', 965, 1052, { x: 442, y: 389, w: 634, h: 324, ...WORD }], ['sun', 'light', 'morning sun', 962, 1044, { color: '#ffd68c' }]]],
  ['cut', 1056, 1150, [
    ['place', 'layout', 'the red tunnel', 1056, 1150], ['kape', 'layout', 'KAPE jumps', 1060, 1146],
    ['word', 'type', 'Cut', 1058, 1148, { x: 1152, y: 281, w: 710, h: 410, ...WORD }], ['track', 'camera', 'track right', 1060, 1140]]],
  ['is', 1150, 1232, [
    ['place', 'layout', 'the ice blocks', 1150, 1232], ['kape', 'layout', 'KAPE and the cat', 1152, 1228],
    ['word', 'type', 'Is', 1150, 1230, { x: 154, y: 259, w: 1459, h: 540, ...WORD, color: '#fdfdfb' }], ['cross', 'light', 'light cross', 1156, 1222, { color: '#fff1dc' }]]],
  ['served', 1232, 1276, [
    ['place', 'layout', 'the shop', 1232, 1276], ['word', 'type', 'Served', 1234, 1275, { x: 230, y: 184, w: 806, h: 238, ...WORD }],
    ['lamps', 'light', 'warm lamps', 1236, 1274, { color: '#ffb43a' }]]],
  ['shelf', 1276, 1410, [
    ['row', 'layout', 'the shelf', 1280, 1410],
    ['name-1', 'type', 'Kape', 1276, 1311, NAME], ['name-2', 'type', 'Iced', 1311, 1336, NAME], ['name-3', 'type', 'Latte', 1336, 1355, NAME],
    ['name-4', 'type', 'Beans', 1355, 1376, NAME], ['name-5', 'type', 'Matcha', 1376, 1395, NAME],
    ['step', 'camera', 'step right', 1300, 1400], ['cups', 'light', 'cup rings', 1306, 1404, { color: '#b7a6ff' }]]],
  ['logo', 1410, 1584, [
    ['meet', 'layout', 'the doors meet', 1412, 1474], ['mark', 'layout', 'the KapeCut mark', 1475, 1584],
    ['name', 'type', 'KapeCut', 1477, 1584, { x: 576, y: 670, w: 806, h: 151, size: 150, color: '#f6f2ea', ease: 'settle' }],
    ['lines', 'light', 'four lines of light', 1483, 1549, { color: '#ffb43a' }]]],
]
const at = (from, f) => Math.round(((f - from) / FPS) * 1000) / 1000

/** What each Scene calls: draws the worlds over the whole picture, sharp where they stand and blurred where they fly. */
const CUT = String.raw`const cut = (() => {
  const base = document.currentScript.src
  const LATIN = [['Reel Round', 'poppins-semibold', '600'], ['Reel Heavy', 'archivo-black-latin', '400']]
  const faces = LATIN.map(([name, file, weight]) => new FontFace(name, 'url("' + new URL('fonts/' + file + '.woff2', base).href + '")', { weight }))
  faces.forEach((f) => document.fonts.add(f))
  const given = window.FILM
  const film = { ...given, skipParts: true, skipShelf: false, words: given.words.map((w) => ({ ...w })), items: given.items.map((i) => ({ ...i })), logo: { ...given.logo } }
  const c = document.getElementById('c')
  const asked = Number(new URLSearchParams(location.search).get('scale'))
  const scale = asked > 0 ? asked : 1
  const [w, h] = [2 * Math.round((c.width * scale) / 2), 2 * Math.round((c.height * scale) / 2)]
  Object.assign(c, { width: w, height: h })
  const g = c.getContext('2d')
  const sample = shapes.canvas(w, h)
  const small = shapes.canvas(w / 4, h / 4)
  /** Where it goes so fast that a Frame is a blur, and how many drawings make it. */
  const FAST = __FAST__
  /** Where a dark world opens into a bright one, the light comes up over 0.4 s, so that nothing flashes, and so it does as the film begins, where it may follow a dark window: 1 is all of it. */
  const BRIGHT = [961, 1150, 1355]
  const light = (f) => BRIGHT.reduce((k, at) => k - 0.14 * worlds.ss(at - 3, at, f) * (1 - worlds.ss(at + 5, at + 29, f)), 1 - 0.14 * (1 - worlds.ss(636, 666, f)))
  const image = async (path) => { const i = new Image(); i.src = path; await i.decode(); return i }
  const ready = async (from, to) => {
    const files = [...new Set([...Object.values(film.figure), ...Object.values(film.friend)])]
    const [pictures] = await Promise.all([Promise.all(files.map(image)), ...faces.map((f) => f.load())])
    worlds.size(w)
    await worlds.boot(film, files.map((f, i) => [f, pictures[i]]), w, h)
    const list = []
    for (let f = from; f < to; f += 12) list.push(f)
    await worlds.warm(g, list)
  }
  /** A word the user moved, sized, turned, coloured or wrote anew by hand. */
  const take = (thing, p, was) => {
    thing.hand = { dx: ((p.x - was.x) / 1920) * 100, dy: ((p.y - was.y) / 1080) * 100, k: p.size / was.size, turn: p.turn ?? 0, opacity: p.opacity ?? 1, on: p.on, late: (p.from - was.from) * 60, grow: 1 }
    return thing
  }
  const draw = (from, to, parts) => (t, now) => {
    for (const was of parts) {
      const p = now[was.id]
      if (was.lane !== 'type' || !p) continue
      const n = Number(was.id.split('-')[1])
      if (n) Object.assign(take(film.items[n - 1], p, was), { name: p.text, nameColor: p.color })
      else if (was.id === 'name') { take(film.logo, p, was); if (p.text !== was.text || p.color !== was.color) film.logo.name = [{ text: p.text, color: p.color }] }
      else Object.assign(take(film.words[Math.max(0, given.words.findIndex((v) => v.text === was.text))], p, was), { text: p.text, color: p.color })
    }
    const f = Math.min(from + t * 60, to - 0.01)
    // twice as many as on a laptop's small screen; the very first Frame, which the Replay build holds, is one sharp picture
    const many = t === 0 ? 1 : 2 * (FAST.find(([a, b]) => f >= a && f < b)?.[2] ?? 0.5)
    const o = many > 1 ? sample.getContext('2d') : g
    for (let i = 0; i < many; i++) {
      worlds.draw(o, Math.min(to - 0.01, Math.max(from, f + (many > 1 ? (i / (many - 1) - 0.5) * 0.55 : 0))), i > 0)
      if (many === 1) break
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalAlpha = 1 / (i + 1)
      g.drawImage(sample, 0, 0)
      g.globalAlpha = 1
    }
    // a soft light from everything bright
    g.setTransform(1, 0, 0, 1, 0, 0)
    const soft = small.getContext('2d')
    soft.reset()
    soft.filter = 'blur(' + 7 * worlds.q + 'px) brightness(.9)'
    soft.drawImage(c, 0, 0, small.width, small.height)
    g.globalAlpha = 0.14
    g.globalCompositeOperation = 'screen'
    g.drawImage(small, 0, 0, w, h)
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1 - light(f)
    g.fillStyle = '#000'
    g.fillRect(0, 0, w, h)
    g.globalAlpha = 1
  }
  return { ready, draw }
})()
`

/** One Scene's page. */
const page = (name, from, to, parts) => {
  const rows = parts.map(([id, lane, words, a, b, more = {}]) => {
    const p = { id, lane, [lane === 'type' ? 'text' : 'label']: words, from: at(from, a), to: at(from, b), ...more }
    return `  { ${Object.entries(p).map(([k, v]) => `${k}: ${typeof v === 'string' ? `'${v}'` : v}`).join(', ')} },`
  })
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>${name}</title>
    <style>html, body { margin: 0; background: #000 } canvas { display: block }</style>
  </head>
  <body>
    <canvas id="c" width="1920" height="1080"></canvas>
${['kc-parts', 'three', 'shapes', 'moves', 'worlds'].map((f) => `    <script src="style/${f}.js"></script>`).join('\n')}
    <script src="film.js"></script>
    <script src="style/cut.js"></script>
    <script>
const parts = [
${rows.join('\n')}
]
window.TOTAL = ${at(from, to)}
window.ready = cut.ready(${from}, ${to})
window.renderAt = kcParts(parts, cut.draw(${from}, ${to}, parts))
    </script>
  </body>
</html>
`
}

/** The film's sound, on its own beats: [Frame of the worlds, sound, dB, rate]. */
const BEATS = [
  [631, 'splash', -13], [633, 'air', -13, 0.8], [675, 'jug', -14], [694, 'pop', -14], [708, 'air', -13],
  [720, 'jug', -13], [738, 'bubble', -14], [762, 'flit', -14], [898, 'chime', -19], [904, 'click', -15], [916, 'click', -15, 1.1], [928, 'click', -15, 1.2], [944, 'air', -12, 0.8],
  [968, 'pop', -12], [1040, 'air', -13], [1062, 'pop', -12, 1.12], [1130, 'flit', -13], [1147, 'splash', -15], [1158, 'pop', -12, 1.26], [1200, 'tick', -16], [1226, 'shake', -15], [1242, 'pop', -12, 1.5],
  [1282, 'flit', -14], [1306, 'bubble', -13], [1330, 'bubble', -13, 1.06], [1350, 'bubble', -13, 1.12], [1371, 'bubble', -13, 1.19], [1390, 'bubble', -13, 1.26],
  [1420, 'air', -13, 0.7], [1474, 'splash', -14], [1477, 'chime', -17], [1580, 'tick', -30],
]
/** Soft chords under it, a new one with each world: [Frame, semitones above middle C]. */
const CHORDS = [[633, [-7, 0, 4, 9]], [718, [-12, -5, 0, 4]], [898, [-10, -3, 2, 5]], [960, [-7, 0, 5, 9]], [1056, [-5, 2, 7, 11]], [1150, [-3, 4, 9, 12]], [1232, [-7, 0, 5, 9]], [1306, [-10, 2, 5, 9]], [1390, [-5, 2, 5, 11]], [1477, [-12, 0, 4, 7, 12]]]

/** The film's own time of a Frame of the worlds. */
function when(f) {
  let t = 0
  for (const [, a, b] of SCENES) { if (f < b) return t + Math.max(0, f - a) / FPS; t += (b - a) / FPS }
  return t
}
function sound() {
  const rate = 48000
  const all = new Float32Array(Math.round(SCENES.reduce((s, [, a, b]) => s + (b - a) / FPS, 0) * rate))
  const made = {}
  const put = (sfx, s, db, speed = 1) => {
    const x = (made[sfx] ??= makeSound(sfx, rate))
    const [from, gain] = [Math.round(s * rate), 10 ** (db / 20)]
    for (let i = 0; from + i < all.length; i++) {
      const k = Math.floor(i * speed)
      if (k + 1 >= x.length) break
      all[from + i] += (x[k] + (x[k + 1] - x[k]) * (i * speed - k)) * gain
    }
  }
  for (const [f, sfx, db, speed] of BEATS) put(sfx, when(f), db, speed)
  for (const [f, notes] of CHORDS) for (const [i, n] of notes.entries()) put('keys', when(f) + i * 0.012, -23, 2 ** (n / 12))
  const fade = rate * 0.5
  const loud = 0.8 / all.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  const pcm = Buffer.alloc(44 + all.length * 2)
  pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + all.length * 2, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22)
  pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(all.length * 2, 40)
  all.forEach((v, i) => pcm.writeInt16LE(Math.round(v * loud * 32767 * Math.min(1, (all.length - i) / fade)), 44 + i * 2))
  return pcm
}

/** Makes the Project in a folder. */
export function makeDemo(dir) {
  const from = resolve(import.meta.dirname, '../skills/templates/built-in-the-dark')
  mkdirSync(join(dir, 'style'), { recursive: true })
  for (const f of ['kc-parts.js', 'three.js', 'shapes.js', 'moves.js', 'worlds.js', 'fonts/poppins-semibold.woff2', 'fonts/archivo-black-latin.woff2', 'figures']) cpSync(join(from, f), join(dir, 'style', f), { recursive: true })
  const fast = readFileSync(join(from, 'motion.js'), 'utf8').match(/const FAST = (\[\[.*\]\])\n/)?.[1]
  if (!fast) throw new Error('built-in-the-dark/motion.js no longer has its list FAST')
  writeFileSync(join(dir, 'style', 'cut.js'), CUT.replace('__FAST__', fast))
  writeFileSync(join(dir, 'film.js'), readFileSync(join(from, 'examples/film.js'), 'utf8').replaceAll('../', 'style/'))
  for (const [name, a, b, parts] of SCENES) writeFileSync(join(dir, `${name}.html`), page(name, a, b, parts))
  writeFileSync(join(dir, 'sound.wav'), sound())
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Your cut is served', size: { w: 1920, h: 1080 }, fps: FPS, scenes: SCENES.map(([name]) => `${name}.html`), audio: [{ file: 'sound.wav', start: 0, volume: 1 }] }, null, 2))
  writeFileSync(join(dir, 'brief.md'), '# Your cut is served\n\nA short film about KapeCut itself: four words, four worlds, one logo.\n')
  // the file an AI program leaves when it is connected (ADR 0005)
  mkdirSync(join(dir, '.kapecut'), { recursive: true })
  writeFileSync(join(dir, '.kapecut', 'agent.json'), JSON.stringify({ version: 1, connected: new Date().toISOString() }))
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error('Usage: node scripts/replay-demo.mjs <outDir>')
  makeDemo(process.argv[2])
  console.log(process.argv[2])
}
