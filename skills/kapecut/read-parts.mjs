// Reads a Scene's window.PARTS (ADR 0009). KapeCut and check-scenes.mjs both run this file, so the final check refuses
// exactly what KapeCut skips. check-scenes.mjs runs its text inside the Scene's page: no imports here, and only
// `export const` and `export function`.

export const PART_LANES = ['layout', 'type', 'camera', 'light']
export const PART_EASES = ['spring', 'pop', 'settle', 'calm']
/** How many Parts of one Scene are read. */
export const MAX_PARTS = 200
/** The longest label, in characters. */
export const MAX_LABEL = 60

/** One short line of plain text ('' when it is no text): no control characters, and none that turn the reading direction of what follows. */
export const plainLine = (text, max = MAX_LABEL) => {
  if (typeof text !== 'string') return ''
  const chars = [...text.slice(0, 1000).replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim()]
  return chars.length > max ? `${chars.slice(0, max - 3).join('')}...` : chars.join('')
}

/**
 * The good Parts of a Scene's list, in its order, and what is wrong with the others, one line each. The list is
 * untrusted: this never throws, and what it returns is a copy holding checked values only. Times are held inside the
 * Scene (from < to), a box inside the picture, a label is one short line, a color is lower case hex.
 * list: window.PARTS as the page has it. total: the Scene's length in seconds. size: the Design size { w, h }.
 * ids: kcParts drives this Scene (ADR 0015), so each Part needs an id of its own. One without still counts, as a Part nobody
 * can edit. Of a Scene that writes its own list no id is read.
 * Its types are in src/renderer/viewer/parts.ts.
 */
export function readParts(list, { total, size, ids = false }) {
  const taken = new Set()
  const parts = []
  const problems = []
  const isNumber = (n) => typeof n === 'number' && Number.isFinite(n)
  const hold = (n, max) => Math.min(Math.max(n, 0), max)
  /** Adds the Part. Returns what is wrong with it: then it was not added, or it was, without an id. */
  const add = (given, named) => {
    if (typeof given !== 'object' || !given) return 'must be an object'
    const { id, lane, label: text, from, to, box, ease, color } = given // each read once: a getter could answer differently next time
    const label = plainLine(text)
    if (!label) return 'label must be text'
    named(label)
    if (!PART_LANES.includes(lane)) return `lane must be one of ${PART_LANES.join(', ')}`
    if (!isNumber(from) || !isNumber(to)) return 'from and to must be numbers, in seconds of Scene time'
    if (to <= from) return 'to must be after from'
    const part = { lane, label, from: hold(from, total), to: hold(to, total) }
    if (part.to <= part.from) return `it is outside the Scene, which is ${total} s long`
    if (box != null) {
      const { x, y, w, h } = box
      if (![x, y, w, h].every(isNumber) || w <= 0 || h <= 0) return 'box must be { x, y, w, h } in Design size pixels, with a width and a height'
      const [left, top] = [hold(x, size.w), hold(y, size.h)]
      part.box = { x: left, y: top, w: hold(x + w, size.w) - left, h: hold(y + h, size.h) - top }
      if (part.box.w <= 0 || part.box.h <= 0) return `box is outside the ${size.w}x${size.h} picture`
    }
    if (ease != null) {
      if (!PART_EASES.includes(ease)) return `ease must be one of ${PART_EASES.join(', ')}`
      part.ease = ease
    }
    if (color != null) {
      if (typeof color !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return 'color must be a hex colour, like #f0a726'
      part.color = color.toLowerCase()
    }
    parts.push(part)
    if (!ids) return
    if (id == null) return 'has no id, so it cannot be edited'
    if (typeof id !== 'string' || !/^[\w-]{1,60}$/.test(id)) return 'id must be letters, digits, - or _, at most 60'
    if (taken.has(id)) return `has the id "${id}" of another Part: give each its own`
    taken.add(id)
    part.id = id
  }
  try {
    if (list == null) return { parts, problems }
    if (!Array.isArray(list)) return { parts, problems: ['PARTS must be a list'] }
    const count = list.length
    for (let i = 0; i < Math.min(count, MAX_PARTS); i++) {
      let name = `Part ${i + 1}`
      let problem
      try {
        problem = add(list[i], (label) => (name += ` "${label}"`))
      } catch {
        problem = 'could not be read'
      }
      if (problem) problems.push(`${name}: ${problem}`)
    }
    if (count > MAX_PARTS) problems.push(`PARTS has ${count} Parts: only the first ${MAX_PARTS} are read`)
  } catch {
    problems.push('PARTS could not be read')
  }
  return { parts, problems }
}
