import { PART_LANES, plainLine, type PartLane } from '../viewer/parts'

/**
 * What the text of a Scene's page says of its Parts while the page is still being written (ADR 0022). It is read, never run: only plain words
 * and numbers count, and an entry with anything else where its lane, name or times stand is left out. The saved page is the truth.
 */
export type Written = { id?: string; lane: PartLane; label: string; from: number; to: number; box?: { x: number; y: number; w: number; h: number } }

const LIST = /\bkcParts\s*\(\s*\[|\b(?:PARTS|parts)\s*=\s*\[/g
const MOST = 200 // as many as KapeCut reads of a Scene

/** Past the string, comment or single letter at i. Infinity: it is not whole yet. */
function past(text: string, i: number): number {
  const c = text[i]
  if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
    const [end, more] = text[i + 1] === '/' ? ['\n', 1] : ['*/', 2]
    const at = text.indexOf(end, i + 2)
    return at < 0 ? Infinity : at + more
  }
  if (c !== "'" && c !== '"' && c !== '`') return i + 1
  for (let k = i + 1; k < text.length; k++) {
    if (text[k] === '\\') k++
    else if (text[k] === c) return k + 1
  }
  return Infinity
}
/** From i on, just after an opening bracket: the pieces between its commas, and where it closes. Without `end` it is still open, and its last piece is not in it. */
function pieces(text: string, i: number, most = Infinity): { all: string[]; end?: number } {
  const all: string[] = []
  let [from, deep] = [i, 0]
  while (i < text.length) {
    const c = text[i]
    const next = past(text, i)
    if (next === Infinity) break
    if (deep === 0 && (c === ',' || c === ']' || c === '}' || c === ')')) {
      all.push(text.slice(from, i))
      if (c !== ',') return { all, end: i }
      if (all.length >= most) return { all, end: i }
      from = i + 1
    } else if (c === '{' || c === '[' || c === '(') deep++
    else if (c === '}' || c === ']' || c === ')') {
      // An entry that has closed is whole, whatever comes after it
      if (--deep === 0 && c === '}' && /^\s*\{/.test(text.slice(from, from + 200))) {
        const rest = text.slice(next).match(/^\s*$/)
        if (rest) return { all: [...all, text.slice(from, next)] }
      }
    }
    i = next
  }
  return { all }
}
/** Without the comments around it. */
const bare = (text: string) => {
  let i = 0
  while (i < text.length && (/\s/.test(text[i]) || (text[i] === '/' && /[/*]/.test(text[i + 1] ?? '')))) i = past(text, i)
  return text.slice(i).trim()
}
const ESCAPED: Record<string, string> = { n: '\n', t: '\t', r: '\r' }
/** A plain string or number; undefined for anything else. */
function plain(text: string): string | number | undefined {
  if (/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return Number(text)
  if (!/^['"`]/.test(text) || past(text, 0) !== text.length || (text[0] === '`' && text.includes('${'))) return
  return text.slice(1, -1).replace(/\\(u[\da-f]{4}|[^])/gi, (_, c: string) => (c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : (ESCAPED[c] ?? c)))
}

function entry(text: string, total: number | undefined): Written | undefined {
  const body = bare(text)
  if (body[0] !== '{') return
  const has = new Map<string, string | number | undefined>()
  for (const piece of pieces(body, 1).all) {
    const [, name, value] = bare(piece).match(/^['"]?([\w$]+)['"]?\s*:([^]*)$/) ?? []
    if (name) has.set(name, plain(bare(value).replace(/\s*(\/\/.*|\/\*[^]*\*\/)$/, '')))
  }
  const number = (name: string) => (typeof has.get(name) === 'number' ? (has.get(name) as number) : undefined)
  const [id, lane, from] = [has.get('id'), PART_LANES.find((l) => l === has.get('lane')), number('from')]
  const label = plainLine(has.get('label') ?? has.get('text'))
  const end = has.has('to') ? number('to') : total
  if (!lane || !label || from === undefined || end === undefined) return
  const to = Math.min(end, total ?? end)
  if (from < 0 || to <= from) return
  const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(number)
  return { ...(typeof id === 'string' && /^[\w-]{1,60}$/.test(id) && { id }), lane, label, from, to, ...(x !== undefined && y !== undefined && w !== undefined && h !== undefined && w > 0 && h > 0 && { box: { x, y, w, h } }) }
}

/** The Parts whose entries are whole, in the order of the list. whole: the list has closed. total: how long the Scene is, once that is written. */
export function partsWritten(text: string): { parts: Written[]; whole: boolean; total?: number } {
  const length = Number(text.match(/\bTOTAL\s*=\s*(\d+\.?\d*|\.\d+)\s*[;\n/]/)?.[1])
  const total = length > 0 ? length : undefined
  for (const { index, 0: head } of text.matchAll(LIST)) {
    const { all, end } = pieces(text, index + head.length, MOST)
    const parts = all.flatMap((e) => entry(e, total) ?? [])
    if (parts.length || (end === undefined && all.length)) return { parts, whole: end !== undefined, total }
  }
  return { parts: [], whole: false, total }
}

const DRAWS = /\bdraw(?:\.([\w$]+)|\[\s*['"]([\w-]+)['"]\s*\])\s*=(?!=)/g
/** The code that draws each Part, by its id, in a page built in steps (SKILL.md): from `draw.<id> =` to the next, without the notes on what is still to come. */
export function drawings(text: string): Map<string, string> {
  const all = [...text.matchAll(DRAWS)]
  return new Map(all.map((m, i) => [m[1] ?? m[2], text.slice(m.index, all[i + 1]?.index).replace(/<\/script[^]*$/i, '').replace(/(\s*\n\s*\/\/[^\n]*)+\s*$/, '').trim()]))
}
/** The Part whose drawing is being written where the text ends. */
export const drawnNow = (text: string): string | undefined => [...drawings(text).keys()].at(-1)
