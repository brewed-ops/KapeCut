// The things over the whole film (ADR 0031): project.json's `over`, a list of words, pictures, clips and shapes in Project time, the last one in front.
// KapeCut and check-scenes.mjs both run this file. kc-parts.js draws them. Its types are in src/renderer/over/over.ts.
import './kc-parts.js' // puts kcParts on globalThis

const { VALUES, KINDS, merge } = globalThis.kcParts
/** What their hand edits are kept under in edits.json, where a Scene has its file. */
export const OVER = 'over'
/** Seconds: longer than any film, as the page that draws them does not know how long the film is. */
export const OVER_TOTAL = 36_000
export const MAX_OVER = 200

const LANES = { words: 'type', picture: 'layout', clip: 'layout', shape: 'light' }
const ALL = { turn: 0, opacity: 1, shadow: 0, edge: '', edgew: 0, in: 'none', out: 'none', inlen: 0.5, outlen: 0.4 }
const WORDS = { size: 80, color: '#ffffff', accent: '#ffd84d', ground: '', font: 'Archivo Black', weight: 400, caps: false, align: 'center', form: 'plain', round: 0.25 }
const FILE = { zoom: 1, panx: 0, pany: 0, flip: '', round: 0 }
/** What a thing of each kind has where its entry says nothing, so that all of it can be changed by hand. */
export const DEFAULTS = {
  words: { ...ALL, ...WORDS },
  picture: { ...ALL, ...FILE },
  clip: { ...ALL, ...FILE },
  shape: { ...ALL, color: '#ffffff', ground: '', shape: 'box', round: 0 },
}
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (n) => typeof n === 'number' && Number.isFinite(n)
const outside = (f) => f.startsWith('/') || f.includes('\\') || f.split('/').includes('..')

/** The good ones of `over`, each with every value it can have, and a line for what is wrong with the rest. Never throws. */
export function readOver(list) {
  const [items, problems, taken] = [[], [], new Set()]
  if (list === undefined) return { items, problems }
  if (!Array.isArray(list)) return { items, problems: ['project.json: "over" must be a list'] }
  list.slice(0, MAX_OVER).forEach((given, i) => {
    const bad = (why) => void problems.push(`project.json: over[${i}] ${why}`)
    if (!isObject(given)) return bad('must be an object')
    const { id, kind, file, label, start, speed, cut } = given
    if (typeof id !== 'string' || !/^[\w-]{1,60}$/.test(id)) return bad('needs an id of letters, digits, - or _')
    if (taken.has(id)) return bad(`has the id "${id}" of another one`)
    if (!KINDS.includes(kind)) return bad(`kind must be one of ${KINDS.join(', ')}`)
    if (!(isNumber(given.from) && isNumber(given.to) && given.from >= 0 && given.to > given.from)) return bad('needs from and to, in seconds of the film')
    if (!['x', 'y', 'w', 'h'].every((k) => given[k] !== undefined)) return bad('needs x, y, w and h, in pixels of the film')
    if (kind === 'words' && typeof given.text !== 'string') return bad('needs a text')
    if ((kind === 'picture' || kind === 'clip') && (typeof file !== 'string' || !file || outside(file))) return bad('needs a file inside the Project folder')
    const item = { id, kind, lane: LANES[kind], ...DEFAULTS[kind] }
    if (typeof label === 'string') item.label = label
    if (file !== undefined && kind !== 'words' && kind !== 'shape') item.file = file
    if (kind === 'clip') Object.assign(item, { start: isNumber(start) && start >= 0 ? start : 0, speed: isNumber(speed) && speed > 0 ? speed : 1 })
    if (kind === 'clip' && cut !== undefined) {
      if (isObject(cut) && typeof cut.file === 'string' && cut.file && !outside(cut.file) && isNumber(cut.from) && isNumber(cut.to) && cut.to > cut.from) item.cut = { file: cut.file, from: cut.from, to: cut.to, ...(isNumber(cut.fps) && { fps: cut.fps }) }
      else bad('cut must have a file inside the Project folder, and from and to in seconds of the clip')
    }
    for (const name of [...Object.keys(DEFAULTS[kind]), 'from', 'to', 'x', 'y', 'w', 'h', ...(kind === 'words' ? ['text'] : [])]) {
      if (given[name] === undefined) continue
      const [test, needs] = VALUES.get(name)
      if (test(given[name])) item[name] = given[name]
      else if (item[name] !== undefined) bad(`${name} must be ${needs}`) // it has the usual one
      else return bad(`${name} must be ${needs}`)
    }
    taken.add(id)
    items.push(item)
  })
  if (list.length > MAX_OVER) problems.push(`project.json: "over" has ${list.length} things: only the first ${MAX_OVER} are read`)
  return { items, problems }
}

/** The same with the user's own values over them: what is drawn. edits: edits.json's, of `over`. */
export const withHand = (items, edits, size) => items.map((item) => (isObject(edits?.[item.id]) ? merge(item, edits[item.id], { total: OVER_TOTAL, size }) : item))
