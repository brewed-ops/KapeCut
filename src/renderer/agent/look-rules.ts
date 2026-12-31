import { covered, type PlatformId } from '../zone/zone'
import type { Size } from '../viewer/project'
import type { Fault } from './film'

// What is wrong with the words of a Scene, from what it drew (#118). Pure: look.ts draws and writes the words down.

type Box = { x: number; y: number; w: number; h: number }
/** Whose something is when it is the user's: a caption, a value set by hand, or a thing laid over the film (ADR 0031). */
type By = 'caption' | 'hand' | 'over'
/** Words as they were drawn. box: their ink in the picture. size: of their letters. by: they are the user's, not the AI's. what: it is no words but this thing over the film, and text its name. */
export type Word = { text: string; box: Box; size: number; by?: By; what?: 'picture' | 'clip' | 'shape' }
/** Something of the user in the picture. text: the words it says, when that is known. */
export type Theirs = { by: By; text?: string; box: Box }

const right = (b: Box) => b.x + b.w
const bottom = (b: Box) => b.y + b.h
const area = (b: Box) => Math.max(0, b.w) * Math.max(0, b.h)
const shared = (a: Box, b: Box): Box => {
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)]
  return { x, y, w: Math.max(0, Math.min(right(a), right(b)) - x), h: Math.max(0, Math.min(bottom(a), bottom(b)) - y) }
}
const around = (a: Box, b: Box): Box => {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)]
  return { x, y, w: Math.max(right(a), right(b)) - x, h: Math.max(bottom(a), bottom(b)) - y }
}

/** Lines out of what was drawn letter by letter or word by word, and one of what was drawn twice in a place (an outline, a shadow). */
export function linesOf(drawn: Word[]): Word[] {
  const lines: Word[] = []
  for (const word of drawn) {
    if (!word.text.trim() || !area(word.box)) continue
    if (lines.some((l) => l.by === word.by && l.text.includes(word.text) && area(shared(l.box, word.box)) > area(word.box) * 0.5)) continue
    const last = lines.at(-1)
    const gap = last ? word.box.x - right(last.box) : 0
    const level = last && Math.min(bottom(last.box), bottom(word.box)) - Math.max(last.box.y, word.box.y) > Math.min(last.box.h, word.box.h) * 0.3
    if (last && level && last.by === word.by && Math.abs(last.size - word.size) < 1 && gap > -word.size * 0.3 && gap < word.size * 0.8) lines[lines.length - 1] = { text: last.text + (gap > word.size * 0.15 ? ' ' : '') + word.text, box: around(last.box, word.box), size: last.size, by: last.by }
    else lines.push(word)
  }
  return lines
}

const NEAR = 2 // px: words this still are at rest
const same = (a: Word, b: Word) => a.text === b.text && Math.abs(a.box.x - b.box.x) <= NEAR && Math.abs(a.box.y - b.box.y) <= NEAR && Math.abs(right(a.box) - right(b.box)) <= NEAR && Math.abs(bottom(a.box) - bottom(b.box)) <= NEAR
/** Those that stood there the moment before too. */
export const atRest = (now: Word[], before: Word[]) => now.filter((l) => before.some((b) => same(b, l)))

const plain = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase()
const inside = (b: Box, m: Box) => right(m) > b.x + b.w / 2 && m.x < b.x + b.w / 2 && bottom(m) > b.y + b.h / 2 && m.y < b.y + b.h / 2
/** Says of each of the drawn words whether it is the user's: by what it says and where. By its place alone only where nothing there says what it should, or the AI's words under a title of the user would pass for the title. */
export function whoseWords(drawn: Word[], theirs: Theirs[]): Word[] {
  const by = new Map<Word, By>()
  for (const m of theirs) {
    const there = drawn.filter((w) => inside(w.box, m.box))
    const said = m.text === undefined ? [] : there.filter((w) => plain(w.text) && plain(m.text!).includes(plain(w.text)))
    for (const w of said.length ? said : there) by.set(w, m.by)
  }
  return drawn.map((w) => (by.has(w) ? { ...w, by: by.get(w) } : w))
}

const short = (text: string) => `“${text.length > 40 ? `${text.slice(0, 39)}…` : text}”`
const px = (n: number) => Math.round(n)
const boxSays = (b: Box) => `x ${px(b.x)} to ${px(right(b))}, y ${px(b.y)} to ${px(bottom(b))}`

const named = ({ by, what, text }: Word) =>
  what ? `the user's ${what} over the film, ${short(text)},` : by === 'over' ? `the user's own words over the film, ${short(text)},` : by === 'caption' ? `the caption ${short(text)}` : by ? `${short(text)}, which the user set by hand,` : short(text)

/**
 * Faults of words that stand still, each once: moving ones may pass anywhere. What is the user's is not the AI's to change: it is no fault by itself, and
 * under or over the AI's words those have to move. samples: the lines at some Scene times, in order. above: what of the user lies over the film then, at rest.
 */
export function wordFaults(scene: string, samples: { t: number; lines: Word[]; above?: Word[] }[], { size, platforms }: { size: Size; platforms: PlatformId[] }): { faults: Fault[]; notes: string[] } {
  const faults = new Map<string, Fault>()
  const notes = new Set<string>()
  const side = Math.min(size.w, size.h)
  const say = (kind: Fault['kind'], key: string, why: string) => faults.has(kind + key) || faults.set(kind + key, { kind, scene, why })
  samples.forEach(({ t, lines, above = [] }, i) => {
    const rest = atRest(lines, samples[i - 1]?.lines ?? []).filter((l) => l.size <= side * 0.4) // larger ones are a picture made of letters
    const at = `at ${t.toFixed(1)} s`
    rest.forEach((l, k) => {
      const seen = area(shared(l.box, { x: 0, y: 0, ...size }))
      if (!l.by && seen > 0 && seen < area(l.box) * 0.99) say('past', l.text, `${short(l.text)} goes out of the picture ${at}: ${boxSays(l.box)}, and the picture is ${size.w} x ${size.h}`)
      else if (!l.by && seen > 0) {
        const by = covered(l.box, platforms, size)
        if (by.length) say('zone', l.text, `${short(l.text)} lies under what ${by.map((p) => `${p.name} shows (${p.sides.join(', ')})`).join(' and ')} ${at}: ${boxSays(l.box)}`)
      }
      if (!l.by && l.size < side * 0.024) notes.add(`${short(l.text)} is ${px(l.size)} px high, which is small on a phone`)
      for (const other of [...rest.slice(k + 1), ...above]) {
        if (l.by && other.by) continue
        const both = area(shared(l.box, other.box))
        if (l.text !== other.text && both > Math.min(area(l.box), area(other.box)) * 0.2) say('over', [l.text, other.text].sort().join('|'), `${named(l)} and ${named(other)} lie over each other ${at}: ${boxSays(l.box)}, and ${boxSays(other.box)}${l.by || other.by ? `. Move ${short((l.by ? other : l).text)}: what is the user's stays as it is` : ''}`)
      }
    })
  })
  return { faults: [...faults.values()].slice(0, 12), notes: [...notes].slice(0, 6) }
}

/** What makes one picture of a Scene slow to draw: soft, the things drawn with `filter`; large, the pictures made much larger with 'high' smoothing. */
export type Slow = { soft: number; large: number }
/** Whether a Scene is too heavy to play as it draws: counted, not timed, so the same on every computer. pictures: one for each moment looked at. */
export function heavy(pictures: Slow[]): string | undefined {
  // About 1 ms for each soft thing and 8 for each large picture. What a Scene makes once and keeps is in one moment only, so it does not count.
  const cost = ({ soft, large }: Slow) => soft + 8 * large
  const busy = [...pictures].sort((a, b) => cost(b) - cost(a))[Math.floor(pictures.length / 4)]
  if (!busy || cost(busy) < 24) return
  const why = [busy.soft && `${busy.soft} things with \`filter\``, busy.large && `${busy.large} pictures made larger with imageSmoothingQuality 'high'`].filter(Boolean).join(' and ')
  return `Heavy to play: it draws ${why} for one picture. "A Scene that plays" in SKILL.md says how the same look costs a tenth`
}

/** Where the picture really jumps near a time: diffs[i] is how much Frame i differs from the one before it, 0 to 255. undefined: it goes on there. */
export function jumpIn(diffs: number[]): number | undefined {
  const most = Math.max(...diffs)
  const rest = [...diffs].sort((a, b) => a - b)[Math.floor(diffs.length / 2)]
  return most > 6 && most > rest * 3 + 2 ? diffs.indexOf(most) : undefined
}
