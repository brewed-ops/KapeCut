// Captions: the words KapeCut heard in the user's clips and voice recordings, as Parts of the Scenes the voice is heard in (#120, ADR 0023). KapeCut and
// check-scenes.mjs both run this file. kc-parts.js draws them. Its types are in src/renderer/captions/captions.ts.
import { PLATFORMS, freeArea, isNineSixteen } from './safe-zones.mjs'
import { isVoiceOf } from './sounds.mjs'

/** Where KapeCut writes what it heard. */
export const WORDS = '.kapecut/words.json'

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
export const hex = (v) => (typeof v !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? undefined : (v.length === 4 ? v.replace(/[0-9a-f]/gi, '$&$&') : v).toLowerCase())

const light = (color) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** How far two colours are apart in light, 1 to 21 (WCAG). */
export const contrast = (a, b) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}
export const READS = 4.5 // to one: WCAG AA
/** How much of the picture the ground hides: the drawing of kc-parts.js. */
const HIDES = 0.86
/** The least contrast there is on that ground, whatever lies under it. */
const least = (color, ground) =>
  Math.min(...[0, 255].map((under) => contrast(color, '#' + [1, 3, 5].map((i) => Math.round(parseInt(ground.slice(i, i + 2), 16) * HIDES + under * (1 - HIDES)).toString(16).padStart(2, '0')).join(''))))

const PLACES = ['low', 'middle', 'high']
const FONT = 'system-ui, "Segoe UI", sans-serif'

/** Ready looks, besides the plate a film without one has (ADR 0031): what each has where the film says nothing else. Drawn by kc-parts.js. */
export const LOOKS = {
  box: { size: 1, color: '#ffffff', ground: '#111111', accent: '#ffffff', font: 'Archivo', weight: 700, reads: true },
  outline: { size: 1.15, color: '#ffffff', ground: '#111111', accent: '#ffffff', font: 'Archivo Black', weight: 400 },
  word: { size: 1.9, color: '#ffffff', ground: '#111111', accent: '#ffffff', font: 'Archivo Black', weight: 400 },
  lit: { size: 1.15, color: '#ffffff', ground: '#111111', accent: '#ffd23f', font: 'Archivo', weight: 800 },
  tile: { size: 1.15, color: '#ffffff', ground: '#111111', accent: '#ff5a36', font: 'Archivo', weight: 800 },
  big: { size: 1.75, color: '#ffffff', ground: '#111111', accent: '#ffd23f', font: 'League Gothic', weight: 400, at: 'middle' },
}

/** project.json's `captions`: an object is on, with the film's own colours, font and place. Anything it cannot read has a value that works. */
export function readStyle(captions) {
  if (!isObject(captions)) return null
  const look = Object.hasOwn(LOOKS, captions.look) ? captions.look : undefined
  const own = LOOKS[look]
  const scale = Number.isFinite(captions.size) ? Math.min(2, Math.max(0.5, captions.size)) : 1
  const font = typeof captions.font === 'string' && /^[\p{L}\p{N} ,'"_-]{1,120}$/u.test(captions.font) ? captions.font : (own?.font ?? FONT)
  const at = PLACES.find((p) => p === captions.at) ?? own?.at
  const scenes = isObject(captions.scenes) ? captions.scenes : {}
  const lines = isObject(captions.lines) ? captions.lines : {}
  // Letters with an edge around them read on any picture, so their colours are the user's to choose.
  if (own && !own.reads) return { look, scale, color: hex(captions.color) ?? own.color, ground: hex(captions.ground) ?? own.ground, accent: hex(captions.accent) ?? own.accent, font, weight: captions.font ? 700 : own.weight, at, scenes, lines }
  const ground = hex(captions.ground) ?? '#111111'
  const best = least('#ffffff', ground) > least('#000000', ground) ? '#ffffff' : '#000000'
  const reads = (color, or) => (color && least(color, ground) >= READS ? color : or)
  const color = reads(hex(captions.color), best)
  return { ...(look && { look, weight: own.weight }), scale, color, ground, accent: reads(hex(captions.accent), color), font, at, scenes, lines }
}

/** The text of words.json, checked: { file: [[text, from, to], ...] }. */
export function readWords(text) {
  let json
  try {
    json = JSON.parse(text)
  } catch {}
  if (json?.version !== 1 || !isObject(json.clips)) return {}
  const clean = (list) => {
    let last = 0
    return list.slice(0, 50_000).flatMap((w) => {
      if (!Array.isArray(w) || typeof w[0] !== 'string' || !Number.isFinite(w[1]) || !Number.isFinite(w[2]) || w[1] < last || w[2] <= w[1]) return []
      const word = w[0].replace(/[\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 60)
      return word ? ((last = w[1]), [[word, w[1], w[2]]]) : []
    })
  }
  return Object.fromEntries(Object.entries(json.clips).flatMap(([file, c]) => (Array.isArray(c?.words) ? [[file, clean(c.words)]] : [])))
}

const PAUSE = 0.6 // seconds of silence that end a line
const long = (words) => words.reduce((n, [w]) => n + w.length + 1, -1)
/** A word by when it begins, in thousandths of a second of its file: what a line is found by. */
export const wordAt = (word) => Math.round(word[1] * 1000)
/**
 * The words that stand on screen together. By the shape of the film, so a line keeps its id whatever is edited, and by what the user changed of
 * them: `breaks` says by its first word that a line begins there (true) or no more does (false), `gone` which lines were taken out.
 */
export function linesOfWords(words, size, fix) {
  const lines = wrapWords(words, size)
  if (!isObject(fix)) return lines
  const breaks = isObject(fix.breaks) ? fix.breaks : {}
  const begins = new Set(lines.map((line) => wordAt(line[0])))
  const made = []
  for (const word of words) {
    const at = wordAt(word)
    if (!made.length || (typeof breaks[at] === 'boolean' ? breaks[at] : begins.has(at))) made.push([])
    made.at(-1).push(word)
  }
  const gone = Array.isArray(fix.gone) ? fix.gone : []
  return made.filter((line) => !gone.includes(wordAt(line[0])))
}
function wrapWords(words, { w, h }) {
  const most = w > h ? 64 : 34 // letters of two rows
  const phrases = []
  for (const word of words) {
    const last = phrases.at(-1)?.at(-1)
    if (!last || word[1] - last[2] > PAUSE || /[.?!…]["'”’)]?$/.test(last[0])) phrases.push([])
    phrases.at(-1).push(word)
  }
  // One that is too long is cut in pieces about as long as each other, after a comma when one is near.
  const cut = (phrase) => {
    if (long(phrase) <= most || phrase.length < 2) return [phrase]
    const want = long(phrase) / Math.ceil(long(phrase) / (most * 0.9))
    let [best, at] = [Infinity, 1]
    for (let i = 1; i < phrase.length; i++) {
      const has = long(phrase.slice(0, i))
      if (has > most && i > 1) break
      const off = Math.abs(has - want) - (/[,;:]$/.test(phrase[i - 1][0]) ? most * 0.2 : 0)
      if (off < best) [best, at] = [off, i]
    }
    return [phrase.slice(0, at), ...cut(phrase.slice(at))]
  }
  return phrases.flatMap(cut)
}

/** What the captions may cover: the lowest box the platforms leave free, and the highest. */
function rowsOf(size, platforms, scale = 1) {
  const tall = isNineSixteen(size)
  // A tall film nobody chose an app for may go to any of them.
  const free = freeArea(platforms, size)
  const boxes = free.length ? free : tall ? freeArea(PLATFORMS.map((p) => p.id), size) : [{ x: size.w * 0.1, y: size.h * 0.07, w: size.w * 0.8, h: size.h * 0.86 }]
  const letters = Math.round(Math.min(size.w, size.h) * 0.058 * scale)
  const h = Math.ceil(letters * 3)
  // As wide as the narrowest of them, so they stand in one column wherever they are.
  const [left, right] = [Math.max(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.x + b.w))]
  const w = Math.min(right - left, letters * 24)
  const [top, bottom] = [boxes[0].y, boxes.at(-1).y + boxes.at(-1).h]
  const y = { low: bottom - h, middle: (top + bottom - h) / 2, high: top }
  return { box: { x: Math.ceil(left + (right - left - w) / 2), w: Math.floor(w), h }, size: letters, y: Object.fromEntries(Object.entries(y).map(([k, v]) => [k, k === 'high' ? Math.ceil(v) : Math.floor(v)])) }
}

const STAYS = 0.6 // seconds a line stays after its last word, when no other one comes
/** What a line is called: by its sound file and when its first word is said there, in seconds. */
export const idOf = (file, from) => `says-${file.replace(/.*\//, '').replace(/(\.voice)?\.\w+$/, '').replace(/[^\w-]/g, '-').slice(0, 36)}-${Math.round(from * 1000)}`

const EPS = 1e-6
/** The Scene times two Strips both show, or a hold shows in the middle of the other. */
const meet = (a, b) => Math.min(a.end, b.end) - Math.max(a.from, b.from) > EPS || (!b.speed && b.from > a.from + EPS && b.from < a.end - EPS)
/**
 * The pieces of a sound heard while the Scene `file` is on screen: from Scene time `start` on, seconds `from` to `to` of the sound file, `rate`
 * seconds of the Scene to one of the sound. One that names its Scene is in Scene time already (ADR 0017). Any other has its place in the film, so it is
 * worked out from what each Strip shows. None on a hold, where no Scene time passes, and none in a Strip whose moments the film shows twice: a Scene
 * has one caption at a time, and the voice says other words there each time.
 */
function piecesIn(a, file, strips) {
  const [start, from, to] = [a.start ?? 0, a.from ?? 0, a.to ?? Infinity]
  if (a.scene !== undefined) return typeof a.scene === 'string' && isVoiceOf(a, file) ? [{ start, from, to, rate: 1 }] : []
  const own = strips.filter((s) => s.play && isVoiceOf({ scene: s.file }, file))
  const pieces = []
  for (const s of own) {
    const { play } = s
    if (!play.speed || own.some((o) => o !== s && meet(play, o.play))) continue
    const [a, b] = [Math.max(s.start, start), Math.min(s.start + (play.end - play.from) / play.speed, start + to - from)]
    if (b - a < EPS) continue
    // The Frame of a hold there is the last of what was said before it.
    const late = own.some((o) => !o.play.speed && Math.abs(o.play.from - play.from) < EPS) ? 1e-3 : 0
    const piece = { start: play.from + (a - s.start) * play.speed + late, from: from + a - start, to: from + b - start, rate: play.speed }
    const last = pieces.at(-1)
    // A Scene that was split and is still in one piece is one, so no line is cut there.
    const on = last && last.rate === piece.rate && Math.abs(last.to - piece.from) < EPS && Math.abs(last.start + (last.to - last.from) * last.rate - piece.start) < EPS
    if (on) last.to = piece.to
    else pieces.push(piece)
  }
  return pieces
}

/**
 * The captions of the Scene `file`, as Parts for kcParts, in Scene time: a line is where its voice is, whatever the Strips show of the Scene.
 * audio: project.json's. words: by sound file. captions: project.json's. strips: the film's, as placedSounds takes them. The Scene's length is not known here: kcParts cuts them at it.
 */
export const captionParts = (given) => captionLines(given).map(({ of: _, ...part }) => part)
/** The same, each also with the sound it is `of`: which file, the word its line begins with there, and all of its words, by wordAt. */
export function captionLines({ file, audio, words, size, platforms, captions, strips = [] }) {
  const style = readStyle(captions)
  if (!style || !Array.isArray(audio)) return []
  const lines = audio.flatMap((a) => {
    if (!isObject(a) || a.muted || a.volume === 0 || !Object.hasOwn(words, a.file)) return []
    const pieces = piecesIn(a, file, strips)
    if (!pieces.length) return []
    return linesOfWords(words[a.file], size, style.lines[a.file]).flatMap((line) => pieces.flatMap(({ start, from, to, rate }) => {
      // By its middle, and one right on a cut goes with what comes after it: in one Scene, never in both or in none.
      const heard = line.filter(([, b, e]) => (b + e) / 2 > from - EPS && (b + e) / 2 < to - EPS)
      if (!heard.length) return []
      const at = (t) => start + (Math.min(Math.max(t, from), to) - from) * rate
      return [{ id: idOf(a.file, line[0][1]), of: { voice: a.file, first: wordAt(line[0]), starts: heard.map(wordAt) }, text: heard.map(([w]) => w).join(' '), from: at(heard[0][1]), to: at(heard.at(-1)[2] + STAYS), words: heard.map(([, b, e]) => [at(b), at(e)]) }]
    }))
  }).sort((a, b) => a.from - b.from)
  const place = rowsOf(size, platforms ?? [], style.scale * (LOOKS[style.look]?.size ?? 1))
  const own = Object.entries(style.scenes).find(([name]) => isVoiceOf({ scene: name }, file))?.[1]
  const at = PLACES.find((p) => p === own) ?? style.at
  // With no place given: low, else high where the Scene has words of its own. The middle is where a face is.
  const rows = at ? [place.y[at]] : [place.y.low, place.y.high]
  const count = new Map()
  return lines.flatMap(({ id, of, text, from, to, words }, i) => {
    const end = Math.min(to, lines[i + 1]?.from ?? Infinity)
    if (end - from < 1e-3) return []
    const n = (count.get(id) ?? 0) + 1
    count.set(id, n)
    const { color, ground, accent, font, look, weight } = style
    return [{ id: n > 1 ? `${id}-${n}` : id, of, lane: 'type', text, from, to: end, ...place.box, y: rows[0], size: place.size, turn: 0, opacity: 1, color, ground, accent, font, rows, words, ...(look && { look, weight }) }]
  })
}
