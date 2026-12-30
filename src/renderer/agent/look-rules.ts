import { covered, type PlatformId } from '../zone/zone'
import type { Size } from '../viewer/project'
import type { Fault } from './film'

// What is wrong with the words of a Scene, from what it drew (#118). Pure: look.ts draws and writes the words down.

type Box = { x: number; y: number; w: number; h: number }
/** Words as a Scene drew them. box: their ink in the picture. size: of their letters. */
export type Word = { text: string; box: Box; size: number }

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
    if (lines.some((l) => l.text.includes(word.text) && area(shared(l.box, word.box)) > area(word.box) * 0.5)) continue
    const last = lines.at(-1)
    const gap = last ? word.box.x - right(last.box) : 0
    const level = last && Math.min(bottom(last.box), bottom(word.box)) - Math.max(last.box.y, word.box.y) > Math.min(last.box.h, word.box.h) * 0.3
    if (last && level && Math.abs(last.size - word.size) < 1 && gap > -word.size * 0.3 && gap < word.size * 0.8) lines[lines.length - 1] = { text: last.text + (gap > word.size * 0.15 ? ' ' : '') + word.text, box: around(last.box, word.box), size: last.size }
    else lines.push(word)
  }
  return lines
}

const NEAR = 2 // px: words this still are at rest
const same = (a: Word, b: Word) => a.text === b.text && Math.abs(a.box.x - b.box.x) <= NEAR && Math.abs(a.box.y - b.box.y) <= NEAR && Math.abs(right(a.box) - right(b.box)) <= NEAR && Math.abs(bottom(a.box) - bottom(b.box)) <= NEAR
const short = (text: string) => `“${text.length > 40 ? `${text.slice(0, 39)}…` : text}”`
const px = (n: number) => Math.round(n)
const boxSays = (b: Box) => `x ${px(b.x)} to ${px(right(b))}, y ${px(b.y)} to ${px(bottom(b))}`

/**
 * Faults of words that stand still, each once: moving ones may pass anywhere. samples: the lines at some Scene times, in order. mine: places of what
 * the user set by hand, which is not the AI's to fix.
 */
export function wordFaults(scene: string, samples: { t: number; lines: Word[] }[], { size, platforms, mine }: { size: Size; platforms: PlatformId[]; mine: Box[] }): { faults: Fault[]; notes: string[] } {
  const faults = new Map<string, Fault>()
  const notes = new Set<string>()
  const side = Math.min(size.w, size.h)
  const say = (kind: Fault['kind'], key: string, why: string) => faults.has(kind + key) || faults.set(kind + key, { kind, scene, why })
  const byHand = ({ box }: Word) => mine.some((m) => right(m) > box.x + box.w / 2 && m.x < box.x + box.w / 2 && bottom(m) > box.y + box.h / 2 && m.y < box.y + box.h / 2)
  samples.forEach(({ t, lines }, i) => {
    const before = samples[i - 1]?.lines ?? []
    const rest = lines.filter((l) => l.size <= side * 0.4 && before.some((b) => same(b, l))) // larger ones are a picture made of letters
    const at = `at ${t.toFixed(1)} s`
    rest.forEach((l, k) => {
      const inside = area(shared(l.box, { x: 0, y: 0, ...size }))
      const own = byHand(l)
      if (!own && inside > 0 && inside < area(l.box) * 0.99) say('past', l.text, `${short(l.text)} goes out of the picture ${at}: ${boxSays(l.box)}, and the picture is ${size.w} x ${size.h}`)
      else if (!own && inside > 0) {
        const by = covered(l.box, platforms, size)
        if (by.length) say('zone', l.text, `${short(l.text)} lies under what ${by.map((p) => `${p.name} shows (${p.sides.join(', ')})`).join(' and ')} ${at}: ${boxSays(l.box)}`)
      }
      if (l.size < side * 0.024) notes.add(`${short(l.text)} is ${px(l.size)} px high, which is small on a phone`)
      for (const other of rest.slice(k + 1)) {
        if (own && byHand(other)) continue
        const both = area(shared(l.box, other.box))
        if (l.text !== other.text && both > Math.min(area(l.box), area(other.box)) * 0.2) say('over', [l.text, other.text].sort().join('|'), `${short(l.text)} and ${short(other.text)} lie over each other ${at}: ${boxSays(l.box)}, and ${boxSays(other.box)}`)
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
