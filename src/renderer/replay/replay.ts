import type { Member } from '../crew/motion'
import type { Sfx } from '../crew/sounds'
import { fullColour, PART_LANES, type FilmPart, type PartLane } from '../viewer/parts'
import type { Size } from '../viewer/project'

/**
 * Replay build (#78, ADR 0026): the finished film put together again in 9.2 s, as a pure function of the film and the Frames, 60 a
 * second, since the key. Nothing here knows a window or a clock: replay-ui.ts says where things are (Room) and light.ts draws it. The
 * beats, curves and numbers are those of the promo's build (skills/templates/built-in-the-dark/editor.js), counted from its key.
 */
export type Film = {
  size: Size
  duration: number
  scenes: readonly { file: string; start: number; end: number }[]
  /** In film order, as filmParts gives them. */
  parts: readonly FilmPart[]
  /** Sound in Project time. */
  sounds: readonly { start: number; end: number; name?: string }[]
}
export type Lane = 'scenes' | PartLane
export type Point = { x: number; y: number }
export type Rect = Point & { w: number; h: number }
/** Where things are, in window px. Pure too: the same Room and Frame give the same picture. */
export type Room = {
  view: { w: number; h: number }
  stage: Rect
  timeline: Rect
  left: Rect
  right: Rect
  /** Where cards come from: the Scenes' tiles, the Timeline, the panels. */
  from: readonly [Point, Point, Point]
  dock: Point
  /** The true place of clip i; null while it has none on screen. */
  clip(i: number): Rect | null
}

const { sin, cos, exp, abs, min, max, round, floor, hypot, PI } = Math
export const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x))
export const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** Always the same uneven number for the same n, 0 to 1. */
export const hash = (n: number) => ((n = sin(n * 127.1 + 311.7) * 43758.5453), n - floor(n))
/** Past its place by a little, then into it. */
export const back = (k: number) => ((k = clamp(k)), 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2)
export const jerk = (k: number) => ((k = clamp(k)), k * k * k * (k * (k * 6 - 15) + 10))
export const out3 = (k: number) => 1 - (1 - clamp(k)) ** 3
const keys = (x: number, all: readonly (readonly [number, number])[]) => {
  const i = all.findIndex(([at]) => at > x)
  if (i < 0) return all.at(-1)![1]
  if (!i) return all[0][1]
  const [[a, p], [b, q]] = [all[i - 1], all[i]]
  return mix(p, q, (x - a) / (b - a))
}

/** The key is let go and the first cards fly. */
const OPEN = 5
/** The last Frame of work: then all arrows meet, and the film spools back. */
export const LAST = 518
/** The film bursts out of the editor. */
export const END = 551
const BURST = 22
/** Seconds from the key until the film plays. */
export const PLAY_AT = (END + BURST) / 60
const FLY = 17 // Frames a clip is in the air
const CARD = 15 // and a card
const CARDS_LIE = 25 // Frames until a view's cards are one picture

const BEATS = [12, 18, 24, 36, 46, 64, 76, 98, 106, 118, 132, 148, 168, 180, 196, 218, 242, 262, 278, 302, 314, 324, 334, 350, 368, 384, 402, 418, 436, 450, 470, 484, 506]
// From which Frame on, how far into the film, in how many pieces, and from where
const VIEWS = [[10, 0.025, 3, 0], [42, 0.12, 2, 1], [60, 0.18, 3, 0], [77, 0.29, 2, 2], [98, 0.36, 3, 1], [118, 0.47, 4, 0], [132, 0.555, 3, 2], [152, 0.63, 4, 0], [169, 0.95, 4, 1], [182, 0.365, 2, 0], [197, 0.56, 3, 2], [217, 0.12, 2, 0], [240, 0.75, 3, 1], [262, 0.025, 3, 1], [277, 0.06, 4, 0], [302, 0.37, 2, 2], [313, 0.055, 3, 0], [325, 0.63, 2, 0], [349, 0.62, 4, 1], [366, 0.47, 3, 0], [385, 0.2, 3, 1], [401, 0.88, 2, 2], [427, 0.5, 4, 0], [449, 0.68, 2, 1], [469, 0.74, 3, 2], [484, 0.77, 2, 0], [505, 0.78, 4, 1]] as const
type Share = readonly [number, number, number, number]
const PIECES: Record<2 | 3 | 4, readonly Share[]> = {
  2: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]],
  3: [[0, 0, 0.36, 1], [0.36, 0, 0.36, 1], [0.72, 0, 0.28, 1]],
  4: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
}
/** A tall film in three: strips of a third of it would be slivers. */
const BANDS: readonly Share[] = [[0, 0, 1, 0.36], [0, 0.36, 1, 0.36], [0, 0.72, 1, 0.28]]

type Work = { a: number; b: number; how: 'slide' | 'trim' | 'lift'; v: number }
/** flies: carried in by an arrow; the others of a very long film are just there. land: the Frame it lies in its place. */
export type Clip = { lane: Lane; start: number; end: number; label: string; land: number; flies: boolean; work: Work[] }
/** One picture coming in as cards. picture: its place in plan.pictures. */
export type View = { a: number; picture: number; cards: readonly Share[]; from: 0 | 1 | 2 }
export type Shape = 'drop' | 'frame' | 'mark' | 'ring'
type Light = { shape: Shape; a: number; b: number; from: number; to: number; wide: number; on: 'view' | 'stage'; color: string | null }
type Spot = ({ on: 'zone'; zone: 'timeline' | 'stage' | 'right' | 'left'; x: number; y: number } | { on: 'clip'; i: number; end: boolean } | { on: 'card'; v: number; i: number } | { on: 'meet'; x: number; y: number } | { on: 'dock' }) & { t?: number }
type Leg = { a: number; b: number; from: Spot; to: Spot; bow: number; tap?: number }
/** from: the Frame it comes out. big: one of the first eight. */
export type Hand = { who: number; k: number; from: number; big: boolean; way: Leg[] }
/** x: what it is heard at, for left and right; null: the middle. gain: 1 is the loudest any of them is. */
export type Cue = { at: number; sfx: Sfx; gain: number; rate: number; x: Spot | null }
export type Plan = {
  film: Film
  still: boolean
  /** The Scene strips, then the Parts. */
  clips: Clip[]
  lines: { at: number; member: Member; did: string }[]
  /** The moments of the film that are shown, in Project time, the one needed first at the front. */
  pictures: number[]
  views: View[]
  hands: Hand[]
  lights: Light[]
  cues: Cue[]
}

const MANY = 64 // clips that arrows carry
const MOST = 18 // pictures

/** The moments the cards show: each Scene that plays has one, where most of it is in place, then more of the long ones. */
function momentsOf({ duration: T, scenes, parts }: Film) {
  const on = scenes.map((s, i) => ({ ...s, i })).filter((s) => s.end > s.start)
  const some = on.length > MOST ? Array.from({ length: MOST }, (_, n) => on[floor((n * on.length) / MOST)]) : on
  const each = clamp(floor(MOST / (some.length || 1)), 1, 4)
  return some
    .flatMap(({ i, start, end }) => {
      const own = parts.filter((p) => p.scene === i)
      const count = (t: number) => own.filter((p) => p.start <= t && t < p.end).length
      const best = [0.5, 0.65, 0.8].reduce((a, b) => (count(mix(start, end, b)) >= count(mix(start, end, a)) ? b : a))
      return [best, 0.3, 0.92, 0.12].slice(0, each).map((k) => mix(start, end, k))
    })
    .concat(some.length ? [] : [T / 2])
    .sort((a, b) => a - b)
}

/** Everything about a replay that does not change while it runs. still: reduced motion. */
export function planReplay(film: Film, still = false): Plan {
  const { duration: T, scenes, parts, sounds } = film
  const lanes = ['scenes', ...PART_LANES] as const
  const step = max(1, (scenes.length + parts.length) / MANY)
  const flies = (i: number) => floor(i / step) !== floor((i - 1) / step)
  const clips: Clip[] = [
    ...scenes.map((s, i) => ({ lane: 'scenes' as Lane, start: s.start, end: s.end, label: s.file, land: round(17 + (i / scenes.length) * 170) })),
    ...parts.map((p, i) => ({ lane: p.lane as Lane, start: p.start, end: p.end, label: p.label, land: round(34 + (p.start / T) * 170 + (lanes.indexOf(p.lane) - 1) * 31 + hash((i + 10) * 3.7) * 34) })),
  ].map((c, i) => ({ ...c, flies: !still && flies(i), work: [] }))
  // Once it lies there a clip is worked on again and again, and each time it comes back to its place. Few clips: each more often.
  const carried = clips.map((c, i) => ({ c, i })).filter(({ c }) => c.flies)
  const pace = clamp(carried.length / 28, 0.45, 1.6)
  for (const { c, i } of carried) {
    let t = c.land + 22 + hash(i) * 30 * pace
    while (t < LAST - 11) {
      const beat = BEATS.reduce((a, b) => (abs(b - t) < abs(a - t) ? b : a))
      const s = beat + round((hash(i * 5 + t) - 0.5) * 8)
      const d = 14 + round(hash(i + t) * 12)
      if (s > (c.work.at(-1)?.b ?? c.land + 8) + 3 && s + d < LAST + 3) {
        c.work.push({ a: s, b: s + d, how: (['slide', 'trim', 'lift'] as const)[floor(hash(i * 7 + s) * 3)], v: (hash(i * 11 + s) - 0.5) * 2 })
        t = s + d + pace * (c.lane === 'scenes' ? 40 : 26) * (0.6 + hash(i + s)) * (s < 220 ? 2.2 : s < 350 ? 1.4 : 0.8)
      } else t += 9
    }
  }

  // Which picture each view has: the nearest to its place in the film that was not just there. They are drawn in the order they are needed.
  const moments = momentsOf(film)
  const chosen: number[] = []
  for (const [n, [, at]] of VIEWS.entries()) {
    const free = moments.map((_, i) => i).filter((i) => !chosen.slice(-min(3, moments.length - 1)).includes(i) || moments.length === 1)
    const uses = (i: number) => chosen.filter((c) => c === i).length
    chosen.push(n ? free.reduce((a, b) => (abs(moments[b] / T - at) + 0.09 * uses(b) < abs(moments[a] / T - at) + 0.09 * uses(a) ? b : a)) : 0)
  }
  const order = [...new Set(chosen)]
  const tall = film.size.h > film.size.w
  const views = VIEWS.map(([a, , n, from], i): View => ({ a, picture: order.indexOf(chosen[i]), cards: tall && n === 3 && i % 2 ? BANDS : PIECES[n], from })).filter((_, i) => !still || i % 3 === 0)

  const lines: Plan['lines'] = clips.map((c) => ({ at: c.land + 3, member: c.lane, did: c.lane === 'scenes' ? `cut ${c.label} at ${c.start.toFixed(2)}s` : `${c.label} placed` }))
  scenes.forEach((s, i) => lines.push({ at: clips[i].land + 30, member: 'code', did: `${s.file} written` }, ...(parts.length ? [{ at: clips[i].land + 55, member: 'review' as const, did: `${s.file} in place` }] : [])))
  for (const s of sounds) lines.push({ at: 24 + (s.start / T) * 150, member: 'sound', did: `${s.name ?? 'sound'} placed` })
  lines.sort((a, b) => a.at - b.at)

  // The colours of the light are the film's own
  const colours = [...new Set(parts.flatMap((p) => (p.lane === 'light' && p.color ? [fullColour(p.color)] : [])))].filter((c) => !/^#(?:[0-3].){3}$/.test(c))
  const light = (i: number, shape: Shape, a: number, b: number, from: number, to: number, wide: number, on: Light['on'] = 'view'): Light => ({ shape, a, b, from, to, wide, on, color: colours.length && i % 2 === 0 ? colours[(i / 2) % colours.length] : null })
  const lights = still ? [] : [
    light(0, 'drop', 182, 226, 0.06, 0.62, 14), light(1, 'ring', 236, 270, 0.06, 0.5, 13), light(2, 'mark', 366, 398, 0.06, 0.52, 9), light(3, 'drop', 396, 426, 0.05, 0.42, 11, 'stage'),
    light(4, 'mark', 428, 452, 0.04, 0.36, 9, 'stage'), light(5, 'frame', 482, 514, 0.1, 0.62, 12), light(7, 'ring', LAST - 9, LAST + 19, 0.1, 0.58, 13),
  ]

  const here: Member[] = ['scenes', ...PART_LANES.filter((l) => parts.some((p) => p.lane === l)), ...(sounds.length ? ['sound' as const] : []), 'code', ...(parts.length ? ['review' as const] : [])]
  const hands = still ? [] : handsOf(clips, views, here)
  return { film, still, clips, lines, pictures: order.map((i) => moments[i]), views, hands, lights, cues: cuesOf(clips, views, lights, hands, still) }
}

const MEMBERS: readonly Member[] = ['scenes', 'layout', 'type', 'camera', 'light', 'sound', 'code', 'review']
const HOW_MANY = [[8, 9], [29, 11], [70, 17], [119, 25], [191, 35], [317, 40], [371, 52], [460, 66], [518, 72]] as const
const ALL = 72
export const FIRST = 9 // out before the key

/** Who goes where when: work first, and between two pieces of it from one tap to the next, on the beat. */
function handsOf(clips: Clip[], views: View[], here: Member[]): Hand[] {
  type Job = { a: number; b: number; who: number; spot: Spot }
  const who = (m: Member) => MEMBERS.indexOf(here.includes(m) ? m : 'scenes')
  const jobs: Job[] = []
  clips.forEach((c, i) => {
    if (!c.flies) return
    jobs.push({ a: c.land - FLY, b: c.land + 3, who: who(c.lane), spot: { on: 'clip', i, end: false } })
    for (const w of c.work) jobs.push({ a: w.a, b: w.b, who: who(c.lane), spot: { on: 'clip', i, end: w.how === 'trim' } })
  })
  views.forEach((v, n) => v.cards.forEach((_, i) => jobs.push({ a: v.a - 4 + i * 3, b: v.a + 12 + i * 3, who: who((['scenes', 'camera', 'layout', 'review'] as const)[i]), spot: { on: 'card', v: n, i } })))
  jobs.sort((a, b) => a.a - b.a)

  const all = Array.from({ length: ALL }, (_, k) => {
    let from = 0
    while (k >= FIRST && keys(from, HOW_MANY) <= k + 0.5 && from < LAST) from++
    return { k, who: MEMBERS.indexOf(here[k % here.length]), from: k < FIRST ? -Infinity : from, big: k < 8, end: k < FIRST ? 2 + k * 1.3 : from, jobs: [] as Job[] }
  })
  // To a free one of that name, then to any free one
  for (const j of jobs) {
    const free = (h: (typeof all)[number]) => h.end + 9 <= j.a && h.from <= j.a - 7
    const h = all.find((h) => free(h) && h.who === j.who) ?? all.find(free)
    if (h) (h.jobs.push(j), (h.end = j.b))
  }
  return all.map(({ k, who, from, big, jobs }) => {
    const way: Leg[] = []
    let t = k < FIRST ? 2 + k * 1.3 : from
    let p: Spot = k < FIRST ? homeOf(k) : { on: 'dock' }
    let n = 0
    const roam = (until: number) => {
      while (until - t > 25) {
        const s = k * 17.3 + n++ * 5.1
        const where = hash(s)
        const zone = where < 0.6 ? 'timeline' : where < 0.78 ? 'stage' : where < 0.91 ? 'right' : 'left'
        const beat = BEATS.find((b) => b > t + 9) ?? t + 14
        const there = min(hash(s + 3) < 0.62 ? beat + (hash(s + 4) - 0.5) * 5 : t + 11 + hash(s + 4) * 9, until - 12)
        const go = max(t, there - (8 + hash(s + 5) * 7))
        if (there - go < 8) return
        const to: Spot = { on: 'zone', zone, x: hash(s + 1), y: hash(s + 2) }
        way.push({ a: t, b: go, from: p, to: p, bow: 0 }, { a: go, b: there, from: p, to, bow: (hash(s + 6) - 0.5) * 0.5 })
        p = to
        t = there + 3 + hash(s + 7) * 6
        way.push({ a: there, b: t, from: p, to: p, bow: 0, tap: there })
      }
    }
    for (const j of jobs) {
      if (j.a > LAST + 3) break
      roam(j.a - 9)
      const go = max(t, j.a - 11)
      way.push({ a: t, b: go, from: p, to: p, bow: 0 }, { a: go, b: j.a, from: p, to: { ...j.spot, t: j.a }, bow: (hash(k + j.a) - 0.5) * 0.4 }, { a: j.a, b: j.b, from: j.spot, to: j.spot, bow: 0 })
      t = j.b
      p = { ...j.spot, t: j.b }
    }
    roam(LAST + 7)
    // All of them come together, and are gone in the light
    const meet: Spot = { on: 'meet', x: hash(k + 0.3) - 0.5, y: hash(k + 0.6) - 0.5 }
    const a = max(t, LAST + 1 + hash(k) * 10)
    way.push({ a: t, b: a, from: p, to: p, bow: 0 }, { a, b: a + 13, from: p, to: meet, bow: (hash(k + 2) - 0.5) * 0.9 }, { a: a + 13, b: END - 9 + hash(k + 1) * 3, from: meet, to: meet, bow: 0 }, { a: END - 9 + hash(k + 1) * 3, b: END, from: meet, to: { on: 'meet', x: 0, y: 0 }, bow: 0 })
    return { k, who, from, big, way }
  })
}
/** Where the first ones wait for the key, all round the Stage. */
const homeOf = (k: number): Spot => {
  const [zone, x, y] = ([['stage', 0.12, 0.86], ['left', 0.5, 0.3], ['left', 0.62, 0.12], ['stage', 0.9, 0.12], ['left', 0.55, 0.85], ['timeline', 0.86, 0.12], ['right', 0.35, 0.2], ['right', 0.3, 0.8], ['timeline', 0.3, 0.55]] as const)[k]
  return { on: 'zone', zone, x, y }
}

const db = (x: number) => 10 ** (x / 20)
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17] // half tones
const CHORDS = [[62, 65, 69, 72, 76, 50], [59, 65, 67, 71, 74, 55], [60, 64, 67, 71, 74, 48], [57, 60, 64, 67, 71, 57]] // the last one is its low note
const ARP = [0, 2, 4, 3, 1, 4, 2, 3]
const tone = (n: number) => 2 ** ((n - 60) / 12)

/** Every sound, each on its picture: what lands, snaps, is grabbed or flies, and the soft bed that rises to the burst. */
function cuesOf(clips: Clip[], views: View[], lights: Light[], hands: Hand[], still: boolean): Cue[] {
  const cues: Cue[] = []
  const cue = (at: number, sfx: Sfx, level: number, x: Spot | null = null, rate = 1) => cues.push({ at, sfx, gain: db(level), rate, x })
  cue(0, 'key', -3)
  cue(1, 'pop', -13)
  clips.forEach((c, i) => {
    if (still ? c.lane !== 'scenes' || i % max(1, round(clips.length / 24)) : !c.flies) return
    const x: Spot = { on: 'clip', i, end: false }
    cue(c.land, c.lane === 'scenes' ? 'jug' : 'bubble', (c.lane === 'scenes' ? -9 : -13) - (still ? 6 : 0), x, 2 ** (SCALE[i % 8] / 24))
    if (still) return
    if (c.lane === 'scenes') cue(c.land - 9, 'flit', -15, x)
    for (const w of c.work) (cue(w.a + 2, 'click', -23, x, 1.1), cue(w.b, 'tick', -19, x, 1 + 0.1 * PART_LANES.indexOf(c.lane as PartLane)))
  })
  views.forEach((v, n) => {
    if (still) return cue(v.a, 'click', -20)
    cue(v.a - 5, 'air', -13, { on: 'card', v: n, i: 0 }, 0.92 + 0.04 * (n % 4))
    v.cards.forEach((_, i) => cue(v.a + 10 + i * 3, 'click', -14, { on: 'card', v: n, i, t: v.a + 12 + i * 3 }, 0.9 + 0.06 * i))
  })
  let last = -9
  const taps = hands.flatMap((h) => h.way.flatMap((l) => (l.tap === undefined ? [] : [{ at: l.tap, h, x: l.to }]))).sort((a, b) => a.at - b.at)
  for (const { at, h, x } of taps) {
    if (at - last < 1.6 && !h.big) continue
    last = at
    cue(at, 'tick', h.big ? -17 : -24, x, 1 + 0.05 * h.who)
  }
  for (const [i, l] of lights.entries()) cue(l.a + 4, 'chime', -15, null, 0.92 + 0.04 * i)
  if (!still) {
    for (let i = 0; i < 18; i++) cue(LAST + 1 + i * 1.6, 'tick', -20, null, 1.6 - 0.03 * i)
    cue(END - 78, 'rise', -13)
    ;(cue(END, 'splash', -7), cue(END + 1, 'air', -8, null, 0.72), cue(END + 3, 'pop', -8, null, 0.8), cue(END + 13, 'chime', -14, null, 1))
  }
  // The bed: 24 Frames to a beat, a chord for four of them
  for (let b = 0; b * 24 + 7 < END; b++) {
    const [at, chord, level] = [7 + b * 24, CHORDS[(b >> 2) % 4], clamp((b * 24) / 380) * 6 - (still ? 32 : 26)]
    for (let h = 0; h < 4; h++) if (!still) cue(at + h * 6, 'shake', level + (h % 2 ? 1 : -4) - 6)
    for (let h = 0; h < 2; h++) cue(at + h * 12, 'keys', level, null, tone(chord[ARP[(b * 2 + h) % 8] % 5] + 12))
    if (b % 4 === 0) for (const n of chord.slice(0, 5)) cue(at, 'keys', level - 5, null, tone(n))
    if (b > 8 && b % 4 !== 1 && b % 4 !== 2 && !still) cue(at, 'low', level + 5, null, tone(chord[5]))
    if (b > 19 && !still) for (let h = 0; h < 4; h++) cue(at + h * 6, 'shake', level - 2 + h, null, 0.8)
  }
  for (const n of [60, 64, 67, 72, 76]) cue(END + 1, 'keys', still ? -30 : -21, null, tone(n))
  return cues.filter((c) => c.at < END + BURST).sort((a, b) => a.at - b.at)
}
/** The sounds from one Frame up to another, each once however the time is cut. */
export function cuesIn(plan: Plan, from: number, to: number) {
  let [a, b] = [0, plan.cues.length]
  while (a < b) (plan.cues[(a + b) >> 1].at < from ? (a = ((a + b) >> 1) + 1) : (b = (a + b) >> 1))
  let end = a
  while (end < plan.cues.length && plan.cues[end].at < to) end++
  return plan.cues.slice(a, end)
}

/* Where things are */

/** How large what flies is in this window: 1 in one of 1920 px. */
export const unit = (room: Room) => clamp(room.view.w / 1920, 0.62, 1.1)
/** dx, dy: from its place. part: the share of its length that shows. up: 0 it lies, 1 it is held up. white: 0 to 1, as it lands. */
export type ClipShow = { dx: number; dy: number; turn: number; size: number; part: number; up: number; white: number; moves: boolean; shown: number }
const REST: ClipShow = { dx: 0, dy: 0, turn: 0, size: 1, part: 1, up: 0, white: 0, moves: false, shown: 1 }

/** Clip i at Frame f; null: not there yet. At rest it is the same object every time. */
export function clipAt(plan: Plan, room: Room, i: number, f: number): ClipShow | null {
  const c = plan.clips[i]
  if (!c.flies) return f < c.land ? null : f < c.land + 10 ? { ...REST, shown: (f - c.land) / 10 } : REST
  const from = c.land - FLY
  if (f < from) return null
  const work = f < c.land + 9 ? undefined : c.work.filter((w) => f >= w.a && f <= w.b + 16).at(-1)
  if (f > c.land + 30 && !work) return REST
  const u = unit(room)
  const o = { ...REST, white: f >= c.land - 1 ? exp(-max(0, f - c.land) / 6) : 0 }
  if (f < c.land + 9) {
    const at = room.clip(i)
    if (!at) return null
    const [k, big] = [(f - from) / FLY, c.lane === 'scenes']
    const e = back(jerk(k))
    const sx = big ? room.from[0].x + (hash(i + 0.4) - 0.5) * 120 * u : at.x + (hash(i) - 0.4) * 520 * u
    const sy = big ? room.from[0].y + (hash(i) - 0.5) * 60 * u : room.timeline.y - (110 + hash(i + 0.2) * 190) * u
    o.dx = (sx - at.x) * (1 - e)
    o.dy = (sy - at.y) * (1 - e) - sin(clamp(k) * PI) * 46 * u
    o.turn = (hash(i + 0.8) - 0.5) * 0.9 * (1 - e)
    o.size = mix(big ? 1.5 : 0.8, 1, e) * (1 + 0.1 * sin(clamp((f - c.land) / 8) * PI))
    o.up = clamp(1 - e)
    o.moves = true
  }
  if (work) {
    const { a, b, how, v } = work
    const k = (f - a) / (b - a)
    const w = jerk(k * 2.6) * (1 - back(jerk((k - 0.55) / 0.45)))
    if (how === 'slide') ((o.dx = v * 74 * w * u), (o.dy = -9 * w * u), (o.turn = v * 0.03 * w))
    if (how === 'trim') o.part = 1 - (0.25 + 0.4 * abs(v)) * w
    if (how === 'lift') ((o.dy = -(22 + 34 * abs(v)) * w * u), (o.dx = v * 24 * w * u), (o.turn = v * 0.16 * w), (o.size = 1 + 0.12 * w))
    o.up = max(0, w)
    o.white = f > b ? 0.55 * exp(-(f - b) / 5) : 0
    o.moves = f < b + 6
  }
  return o
}

/** Card i of view v at Frame f: its middle, turn and size; w, h: how large in its place. of: the piece of the picture it is. k: 1 as it snaps in. */
export function cardAt(plan: Plan, room: Room, v: number, i: number, f: number) {
  const view = plan.views[v]
  const k = (f - (view.a - 5 + i * 3)) / CARD
  if (k <= 0) return null
  const [px, py, w, h] = view.cards[i]
  const { stage } = room
  const u = unit(room)
  const start = room.from[view.from]
  const e = back(jerk(k))
  const seed = view.a * 1.3 + i
  return {
    x: mix(start.x + (hash(seed) - 0.3) * 260 * u, stage.x + (px + w / 2) * stage.w, e),
    y: mix(start.y + (hash(seed + 1) - 0.5) * 380 * u, stage.y + (py + h / 2) * stage.h, e) - sin(clamp(k) * PI) * 50 * u,
    turn: (hash(seed + 2) - 0.5) * 0.8 * (1 - e), size: mix(0.62, 1, e), k, w: w * stage.w, h: h * stage.h, of: view.cards[i],
  }
}

function place(plan: Plan, room: Room, spot: Spot, f: number): Point {
  const t = spot.t ?? f
  const u = unit(room)
  if (spot.on === 'dock') return room.dock
  if (spot.on === 'meet') return { x: room.stage.x + room.stage.w / 2 + spot.x * 240 * u, y: room.stage.y + room.stage.h * 0.6 + spot.y * 330 * u }
  if (spot.on === 'zone') {
    const r = room[spot.zone]
    return { x: r.x + r.w * (0.04 + 0.9 * spot.x), y: r.y + r.h * (0.05 + 0.85 * spot.y) }
  }
  if (spot.on === 'card') {
    const c = cardAt(plan, room, spot.v, spot.i, max(t, plan.views[spot.v].a - 4.9 + spot.i * 3))!
    return { x: c.x + c.w * 0.22 * c.size, y: c.y + c.h * 0.3 * c.size }
  }
  const [at, c] = [room.clip(spot.i), clipAt(plan, room, spot.i, max(t, plan.clips[spot.i].land - FLY + 0.1)) ?? REST]
  if (!at) return { x: room.timeline.x + room.timeline.w / 2, y: room.timeline.y + room.timeline.h * 0.8 }
  return { x: at.x + c.dx + (spot.end ? at.w * c.part : min(at.w * 0.6, 90 * u)), y: at.y + c.dy + at.h * 0.6 }
}
/** For left and right: -1 to 1. */
export const panOf = (plan: Plan, room: Room, cue: Cue) => (cue.x ? clamp((place(plan, room, cue.x, cue.at).x / room.view.w - 0.5) * 1.5, -0.8, 0.8) : 0)

export const handsThere = (plan: Plan, f: number) => plan.hands.filter((h) => f >= h.from && f < END)
const legAt = (h: Hand, f: number) => {
  let [a, b] = [0, h.way.length - 1]
  while (a < b) (h.way[(a + b + 1) >> 1].a <= f ? (a = (a + b + 1) >> 1) : (b = (a + b - 1) >> 1))
  return h.way[a]
}
/** The tip of an arrow at Frame f. */
export function handAt(plan: Plan, room: Room, h: Hand, f: number): Point {
  const leg = legAt(h, f)
  const u = unit(room)
  if (leg.from === leg.to) {
    const p = place(plan, room, leg.from, clamp(f, leg.a, leg.b))
    const sway = leg.from.t === undefined && (leg.from.on === 'clip' || leg.from.on === 'card') ? 0 : 3.5 * u
    return { x: p.x + sway * sin(f * 0.09 + h.k), y: p.y + sway * cos(f * 0.08 + h.k * 2) }
  }
  const k = clamp((f - leg.a) / (leg.b - leg.a))
  const e = mix(jerk(k), back(jerk(k)), 0.7)
  const [p, q] = [place(plan, room, leg.from, leg.a), place(plan, room, leg.to, leg.b)]
  const [dx, dy, bow] = [q.x - p.x, q.y - p.y, sin(k * PI) * leg.bow]
  return { x: p.x + dx * e - dy * bow, y: p.y + dy * e + dx * bow }
}
/** Its last tap, in Frames ago, while one can see it. */
export function tapOf(h: Hand, f: number) {
  for (let i = h.way.indexOf(legAt(h, f)); i >= 0 && f - h.way[i].a < 30; i--) {
    const { tap } = h.way[i]
    if (tap !== undefined && f >= tap && f < tap + 14) return f - tap
  }
}
export const farOf = (a: Point, b: Point) => hypot(a.x - b.x, a.y - b.y)

/* What the panels show */

export type Show = {
  step: 'press' | 'build' | 'back' | 'burst' | 'play'
  f: number
  /** The Project time the Stage and the playhead have. */
  time: number
  /** The view whose cards are in the air or have just come to lie. */
  view: number
  /** Its cards still lie apart. */
  apart: boolean
  /** The picture that lies on the Stage, under them; the next one shines through by `over`. null: nothing yet. */
  picture: number | null
  over: { picture: number; k: number } | null
  /** The empty Stage over the film, 1 to 0. */
  cover: number
  scenesIn: number
  filesIn: number
  log: number
  code: { scene: number; typed: number } | null
  /** How far the sound is drawn out, 0 to 1. */
  heard: number
  /** 0 in its panel, 1 over the whole window. */
  burst: number
}

/** The film spools back: the pictures from the end to the first, each over the one before. */
const spool = (plan: Plan) => {
  const back = plan.pictures.map((at, i) => ({ at, i })).sort((a, b) => b.at - a.at)
  return back.length > 5 ? [0, 0.25, 0.5, 0.75, 1].map((k) => back[round(k * (back.length - 1))].i) : back.map((b) => b.i)
}

/** What is on screen at Frame f. */
export function replayAt(plan: Plan, f: number): Show {
  const { film, views, clips, lines, still } = plan
  const step = f < OPEN ? 'press' : f < LAST ? 'build' : f < END ? 'back' : f < END + BURST ? 'burst' : 'play'
  const lead = still ? 0 : 5
  let v = -1
  while (views[v + 1] && f >= views[v + 1].a - lead) v++
  const [now, before] = [views[v] as View | undefined, views[v - 1] as View | undefined]
  const lie = still ? 14 : CARDS_LIE
  const apart = !!now && !still && step === 'build' && f < now.a + lie
  let picture = now ? (apart ? (before?.picture ?? null) : now.picture) : null
  let over: Show['over'] = null
  if (still && now && f < now.a + lie) (picture = before?.picture ?? null), (over = { picture: now.picture, k: (f - now.a) / lie })
  const of = now ? plan.pictures[now.picture] : 0
  let time = now ? min(film.duration, of + (f - now.a) * 0.4 / 60) : 0
  if (step === 'back' && !still) {
    const all = [now!.picture, ...spool(plan)]
    const x = clamp((f - LAST) / (END - LAST - 6)) * (all.length - 1)
    const n = min(all.length - 2, floor(x))
    if (all.length > 1) [picture, over] = [all[n], { picture: all[n + 1], k: jerk(x - n) }]
    time = plan.pictures[now!.picture] * (1 - jerk((f - LAST) / (END - LAST)))
  }
  if (step === 'burst' || step === 'play') time = 0
  const written = clamp(f / (LAST * 0.92)) * film.scenes.length
  const scene = min(film.scenes.length - 1, floor(written))
  return {
    step, f, time, view: v, apart, picture, over,
    cover: 1 - clamp((f - OPEN) / 10),
    scenesIn: clips.filter((c) => c.lane === 'scenes' && c.land <= f).length,
    filesIn: clamp((f - 12) / 160),
    log: lines.filter((l) => l.at <= f).length,
    code: step === 'build' && scene >= 0 ? { scene, typed: clamp((written - scene) * 1.1) } : null,
    heard: clamp((f - 24) / 160),
    burst: still ? 0 : step === 'burst' ? clamp((f - END) / BURST) : step === 'play' ? 1 : 0,
  }
}
