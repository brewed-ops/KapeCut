import type { PartEdit } from '../viewer/edits'
import type { PartLane } from '../viewer/parts'
import type { Change, FilmNow, PartNow } from './changes'
import { boxOf, lies, type Box, type Load, type LoadGoal } from './load'
import type { Cursor, CursorId, Goal, Point } from './motion'
import { inView, type Span } from './reveal'

/**
 * A save, carried out by the Crew (#118). The film is changed already when this starts: the disk and the page have the new one,
 * and each thing on screen is put back where it was seen last and then taken to its place by the cursor that did it. So nothing
 * waits for a show, and one that is cut short is just over: end() leaves what is true.
 * Pure but for what `at` answers: show-ui.ts finds the things in the window and draws them, motion.ts moves all of it.
 */
export type Lane = 'strip' | 'sound' | PartLane
/** A block on the Timeline as it is laid out, in px of the track. picture: a Scene's thumbnail. */
export type Thing = { key: string; lane: Lane; label: string; box: Box; strip?: string; picture?: string }
/** A Part in the picture now. k: window px to a Design pixel. live: its Scene can draw it with other values. */
export type Shown = { part: PartNow; live: boolean }
export type Places = {
  /** Where the track is in the window. */
  track(): Point
  thing(key: string): Thing | undefined
  /** The Stage in the window and its scale, null while it shows no film that stands still. */
  stage(): (Point & { k: number; w: number; h: number }) | null
  shown(key: string): Shown | undefined
  /** A Scene's tile and a colour of the film, where they show. */
  tile(file: string): Box | undefined
  swatch(colour: string): Point | undefined
  /** Where a new Part is taken from, in px of the track; left out: it is drawn out where it lies. */
  from?(): Box | undefined
  /** A block, a card, or an outlined piece of the picture (`piece `) as it is drawn now, in window px; null while one cannot see it. */
  seen?(name: string): Box | null
  /** Where a member lives. */
  seat(id: CursorId): Point
  cursor(id: CursorId): Cursor | null
  load(name: string): Load | undefined
  tap(id: CursorId, power: number, mark?: boolean): void
  still(): boolean
  /** What shows of the Timeline's rows, in px of the track, and how to bring others into view. Left out: all of them show. */
  rows?: { view(): Span; /** It may be scrolled now. */ may(): boolean; /** Scrolls to these, the first of them for certain. */ show(rows: readonly Span[]): void }
}
/** What a load is drawn as. thing: a block of the Timeline. card: that block in the air, or one that is gone. piece: a box in the picture. drop: a colour. */
export type Drawn = { as: 'thing' | 'card' | 'piece' | 'drop'; goal: LoadGoal; thing?: Thing; key: string; colour?: string; member?: CursorId }

/** inside: the new Scene it is in, which is set down first. */
type Act = { id: CursorId; change: Change; says: string; told: string; inside?: string }
type Run = Generator<Goal | null, void, number>
type Kept = Partial<Record<keyof PartEdit, unknown>>

const MOST = 48 // things carried by hand in one show; the rest go to their places by themselves, together
const TOLD = 6 // of them are read out by name
const CALM = 3 // by one cursor with reduced motion, where each stands beside what it did
const NEXT = 0.13 // s between two cursors that set off
/** Who works on a Lane: as many hands as it takes, up to all of these. */
const HANDS: Record<PartLane, readonly CursorId[]> = { layout: ['timeline-layout', 'second-layout', 'third-layout'], type: ['timeline-type', 'second-type', 'third-type'], camera: ['timeline-camera', 'second-camera'], light: ['timeline-light', 'second-light'] }
const CARD = 150 // px a new Scene is wide at most while it is carried
const LONG = 9 // s, then it is over whatever is still on its way
const LAG = 1 // s a show may fall behind on a computer that is too slow for it, before what is true takes its place
const GROUP = 2.5 // s the Timeline stays with one group of rows at least, before it scrolls to those that wait
const TRIAL = 0.25 // the same for the show after one that did, until one gets to its end
const { min, max, hypot, abs } = Math
const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x))

/** A name as the tag has it: short, on one line. */
export const short = (words: string, most = 18) => {
  const line = words.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line
}
/** A Scene page as people say it. */
export const pageName = (file: string) => file.replace(/^.*\//, '').replace(/\.html?$/i, '').replace(/[-_]+/g, ' ').trim()

const ORDER = ['strip removed', 'strip moved', 'strip cut', 'strip added', 'part removed', 'part moved', 'part cut', 'part added', 'part place', 'part words', 'part colour', 'part drawn', 'sound removed', 'sound moved', 'sound cut', 'sound added', 'strip other', 'part other', 'sound other']

/**
 * Who carries what, in the order it is seen. seen: whether a Part is in the picture now, as then its place, words and colour are changed there.
 * has: how much each hand has to do already. still: one hand of a kind, and few things.
 */
export function plan(changes: readonly Change[], before: FilmNow, after: FilmNow, seen: (key: string) => boolean, { has = new Map<CursorId, number>(), still = false } = {}): { acts: Act[]; more: number } {
  const all = [...changes].sort((a, b) => ORDER.indexOf(`${a.on} ${a.kind}`) - ORDER.indexOf(`${b.on} ${b.kind}`))
  const count = new Map(has)
  const acts: Act[] = []
  let more = 0
  for (const change of all) {
    const { on, key, kind } = change
    const list = kind === 'removed' ? before : after
    const it = on === 'part' ? list.parts.find((p) => p.key === key) : on === 'strip' ? list.strips.find((s) => s.key === key) : list.sounds.find((s) => s.key === key)
    if (!it) continue
    const part = on === 'part' ? (it as PartNow) : undefined
    const full = part ? part.label : on === 'strip' ? pageName(it.file) : it.file.replace(/^.*\//, '')
    const name = short(full)
    const inPicture = !!part && seen(key)
    const first: CursorId =
      on === 'strip' ? 'timeline-scenes'
      : on === 'sound' ? 'timeline-sound'
      : kind === 'colour' ? (inPicture || part!.lane !== 'light' ? 'stage-light' : 'timeline-light')
      : (kind === 'words' || kind === 'place' || kind === 'drawn') && inPicture ? `stage-${part!.lane}`
      : `timeline-${part!.lane}`
    const busy = (id: CursorId) => count.get(id) ?? 0
    // Drawings are placed in the picture by as many hands as clips are on the Timeline
    const hands = !part || still ? [first] : first.startsWith('timeline-') ? HANDS[part.lane] : kind === 'drawn' ? [first, ...HANDS[part.lane].slice(1)] : [first]
    const id = hands.reduce((a, b) => (busy(b) < busy(a) ? b : a))
    const n = busy(id)
    if (acts.length >= (still ? TOLD : MOST) || (still && n >= CALM)) {
      more++
      continue
    }
    count.set(id, n + 1)
    const longer = change.kind === 'cut' && (change.end === 'end' ? change.by > 0 : change.by < 0)
    const cut = on === 'strip' && change.kind === 'cut' ? change.by > 0 : longer
    const [says, told] =
      kind === 'removed' ? [`taking “${name}” out`, `Took “${full}” out`]
      : kind === 'moved' ? [`moving “${name}”`, `Moved “${full}”`]
      : kind === 'added' ? [`adding “${name}”`, `Added “${full}”`]
      : kind === 'cut' ? (on === 'sound' ? [`cutting “${name}”`, `Cut “${full}”`] : [`making “${name}” ${cut ? 'longer' : 'shorter'}`, `Made “${full}” ${cut ? 'longer' : 'shorter'}`])
      : kind === 'words' ? ['changing the words', `Changed the words to “${full}”`]
      : kind === 'colour' ? ['changing the colour', `Changed the colour of “${full}”`]
      : kind === 'place' ? [`placing “${name}”`, `Placed “${full}” anew`]
      : kind === 'drawn' ? [`drawing “${name}”`, `Drew “${full}”`]
      : [`changing “${name}”`, `Changed “${full}”`]
    acts.push({ id, change, says, told: told.replace(/\s+/g, ' ') })
  }
  return { acts, more }
}

/** From one text to another as it is typed: back to where they part, then on. No more than 26 steps however long they are. */
export function typing(was: string, now: string): string[] {
  let from = 0
  while (from < was.length && from < now.length && was[from] === now[from]) from++
  const back = was.length - from
  const on = now.length - from
  const [less, more] = [max(1, Math.ceil(back / 8)), max(1, Math.ceil(on / 18))]
  const out: string[] = []
  for (let n = was.length - less; n > from; n -= less) out.push(was.slice(0, n))
  if (back) out.push(was.slice(0, from))
  for (let n = from + more; n < now.length; n += more) out.push(now.slice(0, n))
  if (out.at(-1) !== now) out.push(now)
  return out
}
/** Where the end of a text is in its box, 0 to 1 each way, as if each letter were as wide. */
function caretIn(text: string, full: string): Point {
  const lines = full.split('\n')
  const own = text.split('\n')
  const most = max(1, ...lines.map((l) => l.length))
  return { x: clamp(own.at(-1)!.length / most), y: (min(own.length, lines.length) - 0.12) / lines.length }
}

const rgb = (hex: string) => {
  const full = hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1)
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
}
/** One colour on its way to another. */
export const blend = (a: string, b: string, k: number) => `#${rgb(a).map((x, i) => Math.round(clamp(x + (rgb(b)[i] - x) * k, 0, 255)).toString(16).padStart(2, '0')).join('')}`

const wide = (b: Box) => b.r - b.l
const moved = (b: Box, x: number, y: number): Box => ({ l: b.l + x, r: b.r + x, t: b.t + y, b: b.b + y })
const off = (a: Box, b: Box) => max(abs(a.l - b.l), abs(a.r - b.r), abs(a.t - b.t), abs(a.b - b.b))
const CORNERS = { layout: [0, 1], type: [1, 1], camera: [1, 0], light: [0, 0] } as const
/** The place at a Part in the picture: that share of its box, as far as the picture goes. One with no box is all of the picture: at a corner of that. box: px from the Stage's corner. */
export function atPart(stage: Point & { w: number; h: number }, { key, lane, box }: { key: string; lane: PartLane; box?: Box }, x = 0.94, y = 0.85): Goal {
  const on = { l: stage.x, r: stage.x + stage.w, t: stage.y, b: stage.y + stage.h }
  if (!box) {
    const [all, [right, low]] = [{ l: on.l + 3, r: on.r - 3, t: on.t + 3, b: on.b - 3 }, CORNERS[lane as keyof typeof CORNERS] ?? [1, 1]]
    return { x: right ? all.r : all.l, y: low ? all.b : all.t, frame: { key, box: all, on } }
  }
  const b = moved(box, stage.x, stage.y)
  return { x: clamp(b.l + wide(b) * x, on.l + 8, on.r - 10), y: clamp(b.t + (b.b - b.t) * y, on.t + 8, on.b - 16), frame: { key, box: b, on } }
}
/** An uneven number, 0 to 1, that is the same for the same n. */
const uneven = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}
const plain = (v: unknown): v is number => typeof v === 'number'

export function createShow(at: Places) {
  let time = 0
  type Doing = { act: Act; run?: Run; done: boolean; since: number; goal: Goal | null; /** When it began to wait for its row, and how often that was scrolled to. */ asked: number; tries: number }
  let acts: Doing[] = []
  let [clock, stays] = [0, 0] // s, over all shows: now, and until when the Timeline is not scrolled again
  const drawn = new Map<string, Drawn>()
  let loose = false // the clips that only make room are on their way
  let [lag, longest] = [0, 0] // s this show is behind the wall clock, and the most a single Frame added to that
  let late = false
  let most = LAG
  const sets = new Map<string, { key: string; at: number }[]>() // the Parts that open once their Scene lies there
  const free = new Map<string, number>() // when one that waits goes by itself
  let brisk = 1 // how much quicker a hand is that has more to do after this
  let ends = LONG
  const held = new Set<string>() // Parts that wait for open(): their Scene is gone through first (tour.ts)
  /** The values the picture has of a Part instead of its own, and the words on its clip. */
  const values = new Map<string, { file: string; id: string; now: Kept }>()
  const labels = new Map<string, string>()

  const hand = (id: CursorId) => at.cursor(id)
  const holds = (name: string) => ({ held: () => at.seen?.(name) ?? null })
  const inWindow = (d: Drawn, b: Box): Box => moved(b, d.goal.origin.x, d.goal.origin.y)
  const shownAs = (name: string) => {
    const load = at.load(name)
    const d = drawn.get(name)
    return load ? boxOf(load) : d?.goal.from
  }
  /** Flies to a place, and is there once it is near and slow. It never waits longer than `most`: the user's pointer may keep it off. */
  function* reach(id: CursorId, place: () => Goal | null, most = 1.25, near = 8, slow = 130): Run {
    for (let t = 0; t < most; ) {
      const goal = place()
      if (!goal) return
      t += yield goal
      const c = hand(id)
      if (c && !c.homing && hypot(c.x - goal.x, c.y - goal.y) < near * brisk && hypot(c.vx, c.vy) < slow * brisk * brisk) return
    }
  }
  function* rest(seconds: number, place: () => Goal | null): Run {
    for (let t = 0; t < seconds / brisk; ) t += yield place()
  }
  const release = (name: string) => {
    const d = drawn.get(name)
    if (d) d.goal = { ...d.goal, way: 'rest', by: undefined }
  }
  const letLoose = () => {
    if (loose) return
    loose = true
    for (const [name, d] of drawn) if (d.as === 'thing' && d.goal.way === 'wait' && !free.has(name) && !acts.some((a) => !a.done && a.act.change.key === d.key) && d.goal.open !== 0) free.set(name, time + 0.05 + 0.1 * uneven(d.goal.from.l))
  }
  /** The window px of a point in a block, by what it is drawn at now. */
  const on = (name: string, x: (b: Box) => number, box?: Box): Goal | null => {
    const d = drawn.get(name)
    const b = box ?? shownAs(name)
    if (!d || !b) return null
    return { x: d.goal.origin.x + x(b), y: d.goal.origin.y + (b.t + b.b) / 2, above: d.thing?.lane === 'strip', ...holds(name) }
  }

  /** A clip taken from its old place to its new one. */
  function* carry(id: CursorId, key: string): Run {
    const d = drawn.get(key)
    if (!d) return yield* touch(id, key)
    const grab = (b: Box) => b.l + min(wide(b) * 0.55, 90)
    yield* reach(id, () => on(key, grab))
    const [from, c] = [shownAs(key)!, hand(id)]
    const x = c ? clamp(c.x - d.goal.origin.x - from.l, 4, max(6, wide(from) - 4)) : wide(from) / 2
    const y = c ? clamp(c.y - d.goal.origin.y - from.t, 2, from.b - from.t) : 8
    at.tap(id, 0.55)
    d.goal = { ...d.goal, way: 'hand', by: id, grip: { x: min(x, max(4, wide(d.goal.rest) - 4)), y }, slack: 15, calm: false, mass: clamp(0.8 + wide(d.goal.rest) / 260, 0.8, 1.9) }
    yield* rest(0.12, () => on(key, () => from.l + x, from))
    letLoose()
    for (const [name, p] of drawn) if (p.goal.along === key && p.goal.way === 'wait') release(name)
    yield* reach(id, () => on(key, () => d.goal.rest.l + d.goal.grip!.x, d.goal.rest), 1.4, 7, 110)
    release(key)
    at.tap(id, 0.7)
    yield* rest(0.32, () => on(key, () => d.goal.rest.l + d.goal.grip!.x, d.goal.rest))
  }
  /** An end pulled to its new place. */
  function* stretch(id: CursorId, key: string): Run {
    const d = drawn.get(key)
    if (!d) return yield* touch(id, key)
    const { from, rest: to } = d.goal
    const end = abs(to.r - from.r) >= abs(to.l - from.l) || d.thing?.lane === 'strip' ? 'end' : 'start'
    const x = end === 'end' ? (b: Box) => b.r - 3 : (b: Box) => b.l + 3
    yield* reach(id, () => on(key, x))
    at.tap(id, 0.5)
    const had = shownAs(key)!
    d.goal = { ...d.goal, way: 'hand', by: id, part: end, grip: { x: end === 'end' ? -3 : 3, y: 0 }, calm: false }
    yield* rest(0.1, () => on(key, x, had))
    letLoose()
    yield* reach(id, () => on(key, x, d.goal.rest), 1.3, 6, 90)
    release(key)
    at.tap(id, 0.6)
    yield* rest(0.28, () => on(key, x, d.goal.rest))
  }
  /** A new clip, drawn out from its start. */
  function* drawOut(id: CursorId, key: string): Run {
    const d = drawn.get(key)
    if (!d) return yield* touch(id, key)
    letLoose()
    yield* reach(id, () => on(key, () => d.goal.rest.l + 6, d.goal.rest))
    at.tap(id, 0.55)
    d.goal = { ...d.goal, way: 'hand', by: id, part: 'end', grip: { x: -3, y: 0 }, open: 1, calm: false }
    yield* rest(0.08, () => on(key, () => d.goal.rest.l + 8, d.goal.rest))
    yield* reach(id, () => on(key, (b) => b.r - 3, d.goal.rest), 1.3, 7, 110)
    release(key)
    at.tap(id, 0.6)
    yield* rest(0.25, () => on(key, (b) => b.r - 3, d.goal.rest))
  }
  /** A new Scene, brought from its tile and set down on the Timeline; its Parts open once it lies there. */
  function* setDown(id: CursorId, key: string): Run {
    const d = drawn.get(key)
    if (!d) return yield* touch(id, key)
    const mid = (b: Box) => b.l + min(wide(b) / 2, 60)
    const pick = () => {
      const b = shownAs(key)
      return b ? { x: d.goal.origin.x + (b.l + b.r) / 2, y: d.goal.origin.y + b.t + (b.b - b.t) * 0.6, ...holds(key) } : null
    }
    yield* reach(id, pick, 1.4, 10, 170)
    at.tap(id, 0.6)
    const grip = { x: mid({ ...d.goal.rest, r: wide(d.goal.rest), l: 0 }), y: (d.goal.rest.b - d.goal.rest.t) * 0.6 }
    // Small in the hand however long it is; over its place it opens to its length
    const hold = () => {
      const { rest: to, origin } = d.goal
      const c = hand(id)
      const far = c ? hypot(c.x - origin.x - to.l - grip.x, c.y - origin.y - (to.t + to.b) / 2) : Infinity
      const w = min(wide(to), CARD)
      d.goal = { ...d.goal, way: 'hand', by: id, grip, calm: false, open: 1, mass: 1.3, size: { w: w + (wide(to) - w) * clamp(1.15 - far / 110), h: to.b - to.t } }
    }
    yield* rest(0.12, () => (hold(), pick()))
    letLoose()
    yield* reach(id, () => (hold(), on(key, () => d.goal.rest.l + grip.x, d.goal.rest)), 1.7, 8, 130)
    release(key)
    at.tap(id, 1)
    const inside = sets.get(key) ?? []
    sets.delete(key)
    for (const p of inside) free.set(p.key, time + 0.05 + p.at)
    yield* rest(0.45, () => on(key, () => d.goal.rest.l + grip.x, d.goal.rest))
  }
  /** One that is gone, pulled out of its row and taken along until it is too small to see. */
  function* takeAway(id: CursorId, key: string): Run {
    const name = `gone ${key}`
    const d = drawn.get(name)
    if (!d) return
    yield* reach(id, () => on(name, (b) => (b.l + b.r) / 2))
    at.tap(id, 0.6)
    const had = shownAs(name)!
    d.goal = { ...d.goal, way: 'hand', by: id, grip: { x: wide(had) / 2, y: (had.b - had.t) / 2 }, calm: false, mass: 1.1 }
    yield* rest(0.1, () => on(name, (b) => (b.l + b.r) / 2, had))
    letLoose()
    for (const p of drawn.values()) if (p.as === 'card' && p.goal.along === name) p.goal = { ...p.goal, way: 'rest', open: 0 }
    const [x, y] = [d.goal.origin.x + (had.l + had.r) / 2 + 46, d.goal.origin.y + had.t - 58]
    yield* reach(id, () => ({ x, y, above: true, ...holds(name) }), 0.7, 26, 400)
    d.goal = { ...d.goal, open: 0 }
    yield* rest(0.3, () => ({ x: x + 14, y: y - 16, above: true, ...holds(name) }))
    drawn.delete(name)
  }
  /** Something else of it: the cursor goes there and presses it once. */
  function* touch(id: CursorId, key: string): Run {
    letLoose()
    const place = () => (id.startsWith('stage-') ? inPicture(key, 0.8, 0.7) : null) ?? block(key)
    yield* reach(id, place)
    at.tap(id, 0.6)
    yield* rest(0.6, place)
  }
  const block = (key: string): Goal | null => {
    const thing = at.thing(key)
    if (!thing || (at.rows && !inView(thing.box, at.rows.view()))) return null
    const [o, b] = [at.track(), shownAs(key) ?? thing.box]
    return { x: o.x + b.l + min(wide(b) * 0.6, 120), y: o.y + (b.t + b.b) / 2, above: thing.lane === 'strip', ...holds(key) }
  }
  /** A point of a Part's box in the picture, as it is drawn now. */
  const inPicture = (key: string, x: number, y: number): Goal | null => {
    const [stage, shown] = [at.stage(), at.shown(key)]
    if (!stage || !shown) return null
    return atPart(stage, { key, lane: shown.part.lane, box: shownAs(`piece ${key}`) ?? pieceBox(shown.part, stage.k) }, x, y)
  }

  /** A piece of the picture, taken to another place in it. */
  function* place(id: CursorId, key: string): Run {
    const name = `piece ${key}`
    const d = drawn.get(name)
    if (!d) return yield* touch(id, key)
    // Its corner, or where it leaves the picture: the hand stays in that
    const [end, stage] = [d.goal.rest, at.stage()]
    const share = (a: number, b: number, most = Infinity) => clamp((min(b, most) - 4 - a) / (b - a || 1), 0.1)
    const [fx, fy] = [share(end.l, end.r, stage?.w), share(end.t, end.b, stage?.h)]
    const corner = (b: Box) => ({ x: d.goal.origin.x + b.l + wide(b) * fx, y: d.goal.origin.y + b.t + (b.b - b.t) * fy, onStage: true, ...holds(name) })
    yield* reach(id, () => corner(shownAs(name)!), 1.3, 16, 240)
    const from = shownAs(name)!
    at.tap(id, 0.7)
    const to = d.goal.rest
    // Held by its corner, it grows to its new size on the way
    const start = corner(from)
    const hold = () => {
      const [c, end] = [hand(id) ?? start, corner(d.goal.rest)]
      const [dx, dy] = [end.x - start.x, end.y - start.y]
      const all = dx * dx + dy * dy
      const k = all < 1 ? 1 : clamp(((c.x - start.x) * dx + (c.y - start.y) * dy) / all)
      const size = { w: wide(from) + (wide(to) - wide(from)) * k, h: from.b - from.t + (to.b - to.t - from.b + from.t) * k }
      d.goal = { ...d.goal, way: 'hand', by: id, size, grip: { x: size.w * fx, y: size.h * fy } }
    }
    yield* rest(0.14, () => (hold(), start))
    letLoose()
    yield* reach(id, () => (hold(), corner(d.goal.rest)), 1.5, 9, 120)
    release(name)
    at.tap(id, 1)
    yield* rest(0.4, () => corner(d.goal.rest))
  }
  /** Words, letter by letter: in the picture where they show, and on the clip. */
  function* type(id: CursorId, key: string, was: string, now: string): Run {
    letLoose()
    const kept = values.get(key)
    let text = was
    const place = () => {
      const c = caretIn(text, now.length > was.length ? now : was)
      return (id.startsWith('stage-') ? inPicture(key, clamp(c.x + 0.02), clamp(c.y)) : null) ?? block(key)
    }
    yield* reach(id, place, 1.3, 18, 260)
    at.tap(id, 0.5)
    for (const [n, next] of typing(was, now).entries()) {
      const key = next.length > text.length ? (/\s$/.test(next) ? 0.085 : 0.045) : 0.03
      text = next
      if (kept) kept.now.text = text
      labels.set(key2(), text)
      if (n % 3 === 0) at.tap(id, 0.22, false)
      yield* rest(key * (0.6 + 0.9 * uneven(n + was.length)), place)
    }
    if (kept) delete kept.now.text
    labels.delete(key2())
    yield* rest(0.4, place)
    function key2() {
      return key
    }
  }
  /** A drop of a colour, from where the film keeps it to the thing that gets it. */
  function* colour(id: CursorId, key: string, was: string, now: string): Run {
    letLoose()
    const kept = values.get(key)
    const name = `drop ${key}`
    const spotted = at.swatch(now)
    const from = spotted && { ...spotted, held: () => ({ l: spotted.x - 8, r: spotted.x + 8, t: spotted.y - 8, b: spotted.y + 8 }) }
    if (from) {
      yield* reach(id, () => from, 1.3, 16, 300)
      at.tap(id, 0.4)
    }
    const target = () => (id.startsWith('stage-') ? inPicture(key, 0.5, 0.55) : null) ?? block(key)
    const c = hand(id)
    const o = { x: 0, y: 0 }
    const spot = c ?? at.seat(id)
    const box = (p: Point): Box => ({ l: p.x - 8, r: p.x + 8, t: p.y - 8, b: p.y + 8 })
    drawn.set(name, { as: 'drop', key, colour: now, member: id, goal: { from: box({ x: spot.x - 2, y: spot.y + 2 }), rest: box(spot), origin: o, way: 'hand', by: id, grip: { x: 10, y: 6 }, mass: 0.6, open: 1 } })
    yield* rest(0.1, () => (from ? from : target()))
    yield* reach(id, target, 1.5, 10, 140)
    const there = target()
    const d = drawn.get(name)
    if (there && d) d.goal = { ...d.goal, way: 'rest', by: undefined, rest: box(there), open: 0 }
    at.tap(id, 1)
    // It soaks in, on a spring without a swing: a colour that shot past would flash
    let [k, v] = [0, 0]
    for (let t = 0; t < 0.9 && k < 0.995; ) {
      const dt = min(0.05, yield target())
      t += dt
      for (let n = 0; n < 4; n++) {
        v += (100 * (1 - k) - 20 * v) * (dt / 4)
        k += v * (dt / 4)
      }
      if (kept) kept.now.color = blend(was, now, clamp(k))
    }
    if (kept) delete kept.now.color
    drawn.delete(name)
    yield* rest(0.25, target)
  }
  /** With reduced motion: who did it, there, for as long as it takes to read. */
  function* stand(id: CursorId, key: string): Run {
    yield* rest(2.6, () => (id.startsWith('stage-') ? inPicture(key, 0.8, 0.7) : null) ?? block(key))
  }

  const runOf = ({ id, change }: Act): Run => {
    const { key, kind } = change
    if (at.still()) return stand(id, key)
    if (kind === 'removed') return takeAway(id, key)
    if (kind === 'moved') return carry(id, key)
    if (kind === 'cut') return stretch(id, key)
    if (kind === 'added') return change.on === 'strip' || drawn.get(key)?.as === 'card' ? setDown(id, key) : drawOut(id, key)
    if (kind === 'words') return type(id, key, change.was, change.now)
    if (kind === 'colour') return colour(id, key, change.was, change.now)
    if (kind === 'place' || kind === 'drawn') return place(id, key)
    return touch(id, key)
  }

  /** The row it is done in; undefined for work in the picture. */
  const rowOf = ({ act: { id, change }, goal }: Doing): Box | undefined => {
    if (!at.rows || id.startsWith('stage-') || goal?.onStage || drawn.has(`piece ${change.key}`)) return
    return change.kind === 'removed' ? drawn.get(`gone ${change.key}`)?.goal.rest : at.thing(change.key)?.box
  }
  /** Nobody can see its row: it is done, without a hand. */
  const unseen = (a: Doing) => {
    const { key } = a.act.change
    a.done = true
    for (const [name, d] of drawn) if (name === key || name === `gone ${key}` || (name.startsWith('gone ') && d.goal.along === `gone ${key}`)) drawn.delete(name), free.delete(name)
    for (const p of sets.get(key) ?? []) free.set(p.key, time)
    sets.delete(key)
    labels.delete(key)
    letLoose()
  }

  const clear = () => {
    acts = []
    drawn.clear()
    free.clear()
    held.clear()
    sets.clear()
    values.clear()
    labels.clear()
    time = lag = longest = 0
    ends = LONG
    loose = late = false
  }

  /** This Scene lies in its place on the Timeline. */
  const landed = (key: string) => !['wait', 'hand'].includes(drawn.get(key)?.goal.way ?? '')
  const waits = ({ change, inside }: Act) => held.has(change.key) || (inside !== undefined && !landed(inside))

  return {
    /**
     * A save: the film before and after it, and where each thing was drawn before. Called once the new one is laid out, before it is
     * painted. One in the middle of a show joins it: what is in the air goes on from there. toured: new Scenes whose Parts wait for open().
     */
    save(before: FilmNow, after: FilmNow, changes: readonly Change[], was: ReadonlyMap<string, Thing>, now: readonly Thing[], toured: ReadonlySet<string> = new Set()): { told: string[]; more: number } {
      const still = at.still()
      // The Parts that came with a new Scene are drawn out by hand too, once it lies there. One that was seen before (unsaved-ui.ts) is in its place
      const fresh = new Set(changes.filter((c) => c.on === 'strip' && c.kind === 'added').map((c) => c.key))
      const laid = new Set(now.map((t) => t.key))
      const inside = still ? [] : after.parts.filter((p) => fresh.has(p.strip) && laid.has(p.key) && !was.has(p.key))
      const all = [...changes, ...inside.map((p): Change => ({ on: 'part', key: p.key, kind: 'added' }))]
      const has = new Map<CursorId, number>()
      for (const a of acts) if (!a.done) has.set(a.act.id, (has.get(a.act.id) ?? 0) + 1)
      const { acts: next, more: left } = plan(all, before, after, (key) => !!at.shown(key), { has, still })
      if (!next.length) return { told: [], more: left }
      const within = new Map(inside.map((p) => [p.key, p.strip]))
      for (const a of next) if (within.has(a.change.key)) a.inside = within.get(a.change.key)
      const named = next.filter((a) => a.inside === undefined).map((a) => a.told)
      const [told, more] = [named.slice(0, TOLD), max(0, named.length - TOLD) + (inside.length ? 0 : left)]
      if (!acts.some((a) => !a.done)) [time, lag, longest, loose, late, ends] = [0, 0, 0, false, false, LONG]
      else ends = max(ends, time + LONG)
      // Work on something that is changed again is taken up anew, by the cursor that has it now
      acts = acts.filter((a) => !a.done && !next.some((n) => n.change.key === a.act.change.key && n.change.kind === a.act.change.kind))
      acts.push(...next.map((act) => ({ act, done: false, since: 0, goal: null, asked: clock, tries: 0 })))
      if (still) return { told, more }

      const origin = at.track()
      const kindOf = new Map(next.map((a) => [`${a.change.on} ${a.change.key} ${a.change.kind}`, a]))
      const isNew = new Set(changes.filter((c) => c.kind === 'added').map((c) => c.key))
      const newStrips = new Set(after.strips.filter((s) => !was.has(s.key)).map((s) => s.key))
      const movedStrips = new Set(next.filter((a) => a.change.on === 'strip' && a.change.kind === 'moved').map((a) => a.change.key))
      for (const thing of now) {
        const { key, box, strip } = thing
        const flying = drawn.get(key)
        if (flying) { // in the air from the save before: its place may be another now
          flying.thing = thing
          flying.goal = { ...flying.goal, rest: box, origin }
          continue
        }
        const old = was.get(key)?.box
        if (old) {
          if (off(old, box) < 0.5) continue
          const along = strip && movedStrips.has(strip) ? strip : undefined
          drawn.set(key, { as: 'thing', key, thing, goal: { from: old, rest: box, origin, way: 'wait', calm: true, ...(along && { along }) } })
          if (loose) free.set(key, time)
          continue
        }
        const from = thing.lane === 'strip' ? thing.key : strip
        const own = [...kindOf.values()].some((a) => a.change.key === key && a.change.kind === 'added')
        const start = own ? at.from?.() : undefined
        if (start && thing.lane !== 'strip') drawn.set(key, { as: 'card', key, thing, goal: { from: start, rest: box, origin, way: 'wait', open: 0 } })
        else if (thing.lane !== 'strip' && own) {
          drawn.set(key, { as: 'thing', key, thing, goal: { from: { ...box, r: box.l + min(8, wide(box)) }, rest: box, origin, way: 'wait', open: 0 } })
          if (from !== undefined && toured.has(from)) held.add(key)
        } else if (thing.lane === 'strip' && own) {
          const file = after.strips.find((s) => s.key === key)?.file ?? ''
          const tile = at.tile(file)
          const start = tile ? moved(tile, -origin.x, -origin.y) : moved({ ...box, r: box.l + min(60, wide(box)) }, 0, -64)
          drawn.set(key, { as: 'card', key, thing, goal: { from: start, rest: box, origin, way: 'wait', open: tile ? 1 : 0 } })
        } else if (thing.lane !== 'strip' && from !== undefined && toured.has(from)) {
          drawn.set(key, { as: 'thing', key, thing, goal: { from: box, rest: box, origin, way: 'wait', open: 0 } })
          held.add(key)
        } else if (from !== undefined && newStrips.has(from) && kindOf.has(`strip ${from} added`)) {
          // In a Scene that is on its way: it opens when that lies there, one after the other
          drawn.set(key, { as: 'thing', key, thing, goal: { from: box, rest: box, origin, way: 'wait', open: 0 } })
          const list = sets.get(from) ?? sets.set(from, []).get(from)!
          list.push({ key, at: min(0.4, list.length * 0.035) })
        } else if (isNew.has(key) || (from !== undefined && newStrips.has(from))) {
          // One of many: it opens by itself
          drawn.set(key, { as: 'thing', key, thing, goal: { from: box, rest: box, origin, way: 'wait', open: 0 } })
          free.set(key, time + 0.5 + 0.6 * uneven(box.l + box.t))
        }
      }
      // What is gone, as it was
      for (const { change } of next) {
        if (change.kind !== 'removed') continue
        const old = was.get(change.key)
        if (!old) continue
        const name = `gone ${change.key}`
        const box = shownAs(change.key) ?? old.box
        drawn.set(name, { as: 'card', key: change.key, thing: old, goal: { from: box, rest: box, origin, way: 'wait', open: 1 } })
        for (const p of was.values()) if (p.strip === change.key) drawn.set(`gone ${p.key}`, { as: 'card', key: p.key, thing: p, goal: { from: p.box, rest: p.box, origin, way: 'wait', open: 1, along: name } })
      }
      for (const [name, d] of drawn) if (d.as === 'thing' && !now.some((t) => t.key === name)) drawn.delete(name)

      // The picture: what a cursor is about to change shows as it was
      const old = new Map(before.parts.map((p) => [p.key, p]))
      for (const { change } of next) {
        if (change.on !== 'part') continue
        const { key } = change
        const [shown, had, stage] = [at.shown(key), old.get(key), at.stage()]
        if (!shown || !had || !stage) continue
        const { part, live } = shown
        const kept = () => (live && part.id ? (values.get(key) ?? values.set(key, { file: part.file, id: part.id, now: {} }).get(key)!).now : {})
        if (change.kind === 'words') kept().text = labels.get(key) ?? change.was
        if (change.kind === 'words') labels.set(key, change.was)
        if (change.kind === 'colour') kept().color = change.was
        if (change.kind === 'drawn') {
          // Its frame is pulled open over it, from its corner
          const b = pieceBox(part, stage.k)
          if (b) drawn.set(`piece ${key}`, { as: 'piece', key, member: `timeline-${part.lane}`, goal: { from: { ...b, r: b.l + min(18, wide(b)), b: b.t + min(18, b.b - b.t) }, rest: b, origin: { x: stage.x, y: stage.y }, way: 'wait' } })
          continue
        }
        if (change.kind !== 'place') continue
        const [a, b] = [pieceBox(had, stage.k), pieceBox(part, stage.k)]
        if (!a || !b) continue
        const name = `piece ${key}`
        const from = shownAs(name) ?? a
        const share = (wide(b) * (b.b - b.t)) / (stage.w * stage.h || 1)
        drawn.set(name, { as: 'piece', key, member: `timeline-${part.lane}`, goal: { from, rest: b, origin: { x: stage.x, y: stage.y }, way: 'wait', mass: clamp(1 + 4 * share, 1, 2.4) } })
        const now = kept()
        for (const v of ['x', 'y', 'w', 'h', 'size', 'turn'] as const) if (plain(had.values?.[v]) && plain(part.values?.[v]) && had.values[v] !== part.values[v]) now[v] = had.values[v]
        if (plain(part.values?.turn)) now.turn ??= part.values.turn
      }
      return { told, more }
    },
    /** What the picture shows meanwhile, from the pieces in the air. from, to: the Part before and now. */
    pictureOf(key: string, had: PartEdit | undefined, own: PartEdit | undefined) {
      const [kept, d, load, stage] = [values.get(key), drawn.get(`piece ${key}`), at.load(`piece ${key}`), at.stage()]
      if (!kept || !d || !load || !stage || !had || !own) return
      const [b, { from, rest: to }] = [boxOf(load), d.goal]
      const along = { x: b.l, y: b.t, w: b.r - b.l, h: b.b - b.t }
      for (const v of ['x', 'y', 'w', 'h'] as const) if (v in kept.now) kept.now[v] = v === 'w' || v === 'h' ? max(1, along[v] / stage.k) : along[v] / stage.k
      const [dx, dy] = [to.l + to.r - from.l - from.r, to.t + to.b - from.t - from.b]
      const [dw, dh] = [wide(to) - wide(from), to.b - to.t - from.b + from.t]
      const all = dx * dx + dy * dy + dw * dw + dh * dh
      const p = all < 1 ? (d.goal.way === 'rest' ? 1 : 0) : clamp(((b.l + b.r - from.l - from.r) * dx + (b.t + b.b - from.t - from.b) * dy + (wide(b) - wide(from)) * dw + (b.b - b.t - from.b + from.t) * dh) / all, 0, 1.15)
      if ('size' in kept.now && plain(had.size) && plain(own.size)) kept.now.size = max(1, had.size + (own.size - had.size) * p)
      if ('turn' in kept.now && plain(own.turn)) kept.now.turn = (plain(had.turn) ? had.turn + (own.turn - had.turn) * p : own.turn) + (load.turn.x * 180) / Math.PI
    },
    /**
     * Some seconds on. `real` is how many went by on the wall: more, when the computer draws too few pictures and the show runs
     * slow. One long stall is forgiven; a show that falls behind Frame after Frame is over, and the next one is on trial.
     */
    step(seconds: number, real = seconds): Partial<Record<CursorId, Goal | null>> {
      lag += real - seconds
      longest = max(longest, real - seconds)
      if (lag - longest > most) {
        clear()
        ;[late, most] = [true, TRIAL]
        return {}
      }
      time += seconds
      clock += seconds
      const origin = at.track()
      const stage = at.stage()
      for (const [name, d] of drawn) {
        if (d.as === 'piece' && !stage) {
          drawn.delete(name)
          values.delete(d.key)
          continue
        }
        const place = d.as === 'drop' ? d.goal.origin : d.as === 'piece' ? stage! : origin
        if (place.x !== d.goal.origin.x || place.y !== d.goal.origin.y) d.goal = { ...d.goal, origin: { x: place.x, y: place.y } }
        const due = free.get(name)
        if (due !== undefined && time >= due) {
          free.delete(name)
          d.goal = { ...d.goal, way: 'rest', ...(d.goal.open === 0 && { open: 1 }) }
        }
        const load = at.load(name)
        // A card is the clip again once it is down in its row
        if (d.as === 'card' && d.goal.way === 'rest' && !name.startsWith('gone ') && load && abs(load.t.x - d.goal.rest.t) < 5) d.as = 'thing'
        if (name.startsWith('gone ') && d.goal.open === 0 && load && load.open.x < 0.03) drawn.delete(name)
        else if (load && lies(load, d.goal)) {
          drawn.delete(name)
          if (d.as === 'piece') {
            const kept = values.get(d.key)
            for (const v of ['x', 'y', 'w', 'h', 'size', 'turn'] as const) delete kept?.now[v]
          }
        }
      }
      const goals: Partial<Record<CursorId, Goal | null>> = {}
      let before = -Infinity
      const busy = new Set<CursorId>()
      // Only where one can see it. What is out of view waits until the hands are done in the rows that show; with no scrolling, it is just there
      const view = at.rows?.view()
      const away = (a: Doing) => {
        const row = rowOf(a)
        return row && !inView(row, view!) ? row : undefined
      }
      const next: Doing[] = []
      for (const a of view ? acts : []) {
        if (a.done || (!a.run && waits(a.act)) || !away(a)) continue
        // A new Scene is gone through at its own pace, and a drawing is seen in the picture: no scrolling for those
        if (a.run || a.tries > 1 || a.act.inside !== undefined || a.act.change.kind === 'drawn' || !at.rows!.may()) unseen(a)
        else next.push(a)
      }
      const enough = next.some((a) => clock - a.asked > GROUP) // no more is begun here
      for (const a of acts) {
        if (a.done) continue
        if (!a.run && (waits(a.act) || next.includes(a) || (enough && rowOf(a)))) continue
        const { id } = a.act
        brisk = 1 + min(1.1, 0.28 * (acts.reduce((n, b) => n + Number(!b.done && b.act.id === id), 0) - 1))
        if (!a.run) {
          if (busy.has(a.act.id) || time < before + NEXT) {
            busy.add(a.act.id)
            continue
          }
          ;[a.run, a.since] = [runOf(a.act), time]
          a.goal = a.run.next().value ?? null
        } else {
          const { value, done } = a.run.next(seconds)
          a.done = !!done
          if (!done) a.goal = value
        }
        before = a.since
        busy.add(a.act.id)
        if (a.goal) goals[a.act.id] ??= a.goal
      }
      if (next.length && clock >= stays && !acts.some((a) => a.run && !a.done && rowOf(a))) {
        at.rows!.show(next.map((a) => away(a)!))
        stays = clock + GROUP
        next[0].tries++
        for (const a of acts) a.asked = clock
      }
      // A clip that waits is taken from where the page is written by then
      for (const a of next) {
        const [d, from] = [drawn.get(a.act.change.key), at.from?.()]
        if (d?.as === 'card' && from) d.goal = { ...d.goal, from }
      }
      if (acts.every((a) => a.done)) {
        letLoose()
        most = LAG // it kept up
      }
      for (const [key, { now }] of values) if (!Object.keys(now).length) values.delete(key) // the film's own again
      if (!held.size && time > ends + 1.2 * acts.length) clear()
      return goals
    },
    loads: (): Record<string, LoadGoal> => Object.fromEntries([...drawn].map(([name, d]) => [name, d.goal])),
    /** What each cursor in it is doing, in a few words. */
    says(): Partial<Record<CursorId, string>> {
      const out: Partial<Record<CursorId, string>> = {}
      for (const a of acts) if (!a.done && a.run) out[a.act.id] ??= a.act.says
      return out
    },
    /** Parts of a Scene that is gone through come in now; without keys, all that still wait. */
    open(keys: Iterable<string> = [...held]) {
      for (const key of keys) if (held.delete(key) && !acts.some((a) => !a.done && a.act.change.key === key)) free.set(key, time) // else its hand comes for it
      if (!held.size) ends = max(ends, time) // what a long way through took is no reason to cut the last ones short
    },
    landed,
    /** The user's hand is on this one: it is in its place, now, and nobody carries it. */
    drop(key: string) {
      for (const a of acts) if (a.act.change.key === key) a.done = true
      for (const name of [key, `piece ${key}`, `drop ${key}`]) drawn.delete(name), free.delete(name)
      for (const p of sets.get(key) ?? []) free.set(p.key, time)
      for (const of of [held, sets, values, labels]) of.delete(key)
      if (acts.every((a) => a.done)) letLoose()
    },
    drawn: drawn as ReadonlyMap<string, Drawn>,
    values: values as ReadonlyMap<string, { file: string; id: string; now: Kept }>,
    labels: labels as ReadonlyMap<string, string>,
    /** The things of the Timeline were laid out anew by something else: what is in the air goes to where they are now. zoom: how much wider a second is. */
    laid(now: readonly Thing[], zoom = 1) {
      const origin = at.track()
      const there = new Map(now.map((t) => [t.key, t]))
      for (const [name, d] of drawn) {
        if (d.as === 'piece' || d.as === 'drop' || name.startsWith('gone ')) continue
        const thing = there.get(name)
        if (!thing) drawn.delete(name)
        else [d.thing, d.goal] = [thing, { ...d.goal, rest: thing.box, origin, ...(zoom !== 1 && d.as === 'thing' && { from: { ...d.goal.from, l: d.goal.from.l * zoom, r: d.goal.from.r * zoom } }) }]
      }
    },
    /** The picture is the film's own again, now: it plays, or another moment is on screen. */
    leavePicture() {
      const gone = new Set<string>()
      for (const [name, d] of drawn) if (d.as === 'piece') (gone.add(d.key), drawn.delete(name))
      values.clear()
      for (const a of acts) if (a.act.change.on === 'part' && (a.act.id.startsWith('stage-') || gone.has(a.act.change.key))) a.done = true
      for (const key of [...labels.keys()]) if (acts.every((a) => a.done || a.act.change.key !== key)) labels.delete(key)
      for (const [name, d] of drawn) if (d.as === 'drop') drawn.delete(name)
    },
    /** Every thing is what it is, now. */
    end: clear,
    /** The computer was too slow for it: all is in its place, and nobody stays. */
    get late() {
      return late
    },
    get over() {
      return acts.every((a) => a.done) && !drawn.size && !values.size
    },
    inWindow,
  }
}
export type Show = ReturnType<typeof createShow>

/** A Part's box in the picture, in window px from the Stage's corner. */
export function pieceBox(p: PartNow, k: number): Box | undefined {
  const { x, y, w, h } = p.values ?? {}
  if (plain(x) && plain(y) && plain(w) && plain(h)) return { l: x * k, t: y * k, r: (x + w) * k, b: (y + h) * k }
  return p.box && { l: p.box.x * k, t: p.box.y * k, r: (p.box.x + p.box.w) * k, b: (p.box.y + p.box.h) * k }
}
