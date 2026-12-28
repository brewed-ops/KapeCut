import type { CursorId, Member } from '../crew/motion'
import { fullColour, PART_LANES, type FilmPart, type PartLane } from '../viewer/parts'
import type { Size } from '../viewer/project'

/**
 * Replay build (#78): the finished film put together again in 7.6 s, as a pure function of its Parts and the seconds since
 * the key. Nothing here knows a window or a clock: replay-ui.ts asks what is on screen and draws it. The numbers are the
 * approved feel of the prototype: change one only beside a frame by frame look at the old motion.
 */
export type Film = {
  size: Size
  duration: number
  scenes: readonly { file: string; start: number; end: number }[]
  /** In film order, as filmParts gives them. */
  parts: readonly FilmPart[]
  /** Sound in Project time. peaks: heights 0 to 1, evenly spread from start to end. */
  sounds: readonly { start: number; end: number; peaks: ArrayLike<number>; name?: string }[]
}
export type Lane = 'scenes' | PartLane

/** Where a cursor should be, in the terms of what it works on. The window finds the pixels. */
export type Spot =
  | { on: 'key'; turn: number }
  /** clip: the name of the clip in hand (its place in plan.clips), null with nothing to hold. */
  | { on: 'lane'; lane: Lane; time: number; clip: string | null }
  | { on: 'sound'; sound: number; time: number; height: number }
  /** Design size pixels. */
  | { on: 'stage'; x: number; y: number }
  | { on: 'swatch'; color: string }
  | { on: 'code' }
  /** Shares of the Crew log's width and height. */
  | { on: 'log'; x: number; y: number }

/** to: Project time its end has reached. open: its height, 1 at rest. lit: 0 to 1 toward white. glint: 0 to 1 as the light crosses it. shown: below 1 only with reduced motion. */
export type ClipShow = { to: number; open: number; lit: number; glint: number | null; shown: number }
/**
 * A Part's piece of the Scene on screen, cut from its finished Frame at the Part's box. part: its place in film.parts.
 * k: 0 waiting to 1 landed. dx, dy: Design px from its place. tilt: radians. grow: scale, both about the box's centre.
 * fade: how much of its outline still shows.
 */
export type Piece = { part: number; k: number; dx: number; dy: number; tilt: number; grow: number; fade: number }
export type Show = {
  step: 'press' | 'build' | 'back' | 'play'
  /** Where the playhead is, and the moment the Stage shows: they part only on the way back. */
  time: number
  stage: number
  /** The empty Stage over the film, 1 to 0. */
  cover: number
  /** How far the long playhead line has dropped, 0 to 1. */
  line: number
  /** One for each of plan.clips, null before it is there. A clip at rest is the same object every time. */
  clips: (ClipShow | null)[]
  /** The Scene on the Stage. */
  scene: number
  scenesIn: number
  /** The share of the Library that is there. */
  filesIn: number
  /** How many of plan.lines are in the Crew log. */
  log: number
  code: { scene: number; typed: number } | null
  pieces: Piece[]
  /** The true Frame over the pieces, 0 to 1. */
  whole: number
  goals: Partial<Record<CursorId, Spot>>
}
export type Tap = { id: CursorId; s: number; power: number; mark?: boolean }
type Clip = { lane: Lane; start: number; end: number; shows: number; label: string; born: number; done: number }
type Hold = { from: number; clip: string | null }
type PiecePlan = { part: number; n: number; from: number; to: number }
export type Plan = {
  film: Film
  still: boolean
  /** The Scene strips, then the Parts. shows: where the last bit of it that no later clip covers ends. born, done: when it is grabbed and let go. */
  clips: Clip[]
  lines: { s: number; member: Member; did: string }[]
  /** Each Scene's seconds on the Stage, its pieces, and when the true Frame takes over. */
  scenes: { from: number; to: number; pieces: PiecePlan[]; whole: [number, number] }[]
  holds: Partial<Record<Lane, Hold[]>>
  taps: Tap[]
  atRest: ClipShow[]
  crew: CursorId[]
}

const PRESS = 0.55
const BUILD = 6.2
const BUILT = PRESS + BUILD
const BACK_AT = BUILT + 0.25
const BACK = 0.6
/** Seconds from the key until the film plays. */
export const PLAY_AT = BACK_AT + BACK

const { exp, sin, cos, sqrt, min, max } = Math
const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x))
const out = (p: number) => 1 - (1 - clamp(p)) ** 4

// The film runs slowly at first and faster later: the first clips are the ones people read
const timeAt = (s: number, T: number) => {
  const p = clamp((s - PRESS) / BUILD)
  return s >= BUILT ? T : T * (0.62 * p + 0.38 * p * p)
}
/** The second the playhead gets to a time of the film. */
const wall = (t: number, T: number) => PRESS + BUILD * clamp((sqrt(0.3844 + 1.52 * clamp(t / T)) - 0.62) / 0.76)

/** Where the last bit of a clip that no later one covers ends. `later`: those after it on its Lane, by start. */
function visibleEnd(clip: Clip, later: Clip[], from: number) {
  let end = clip.end
  for (let again = true; again; ) {
    again = false
    for (let i = from; i < later.length && later[i].start < clip.end; i++) {
      if (later[i].start >= end || later[i].end < end) continue
      end = later[i].start
      again = true
    }
  }
  return max(clip.start, end)
}

/** Which clip a Lane's cursor has in hand: the one grabbed last of those not done. Never one for less than HOLD. */
const HOLD = 0.15
function holdsOf(clips: { name: string; born: number; done: number }[]): Hold[] {
  const raw: Hold[] = [{ from: 0, clip: null }]
  const active: typeof clips = []
  const moments = clips.flatMap((c) => [{ s: c.born, c, on: true }, { s: c.done, c, on: false }]).sort((a, b) => a.s - b.s || +a.on - +b.on)
  for (const [i, m] of moments.entries()) {
    if (m.on) active.push(m.c)
    else active.splice(active.indexOf(m.c), 1)
    if (moments[i + 1]?.s === m.s) continue
    const clip = active.at(-1)?.name ?? null
    if (clip !== raw.at(-1)!.clip) raw.push({ from: m.s, clip })
  }
  // A gap too short to see is no letting go
  const holds = raw.filter((h, i) => !i || h.clip !== null || !raw[i + 1] || raw[i + 1].from - h.from >= HOLD)
  const calm: Hold[] = []
  for (const [i, h] of holds.entries()) {
    const last = calm.at(-1)
    const free = last ? (last.clip === null ? 0 : last.from + HOLD) : 0
    const from = max(h.from, free)
    if (from >= (holds[i + 1]?.from ?? Infinity) || h.clip === last?.clip) continue
    calm.push({ from, clip: h.clip })
  }
  return calm
}

/** Everything about a replay that does not change while it runs. */
export function planReplay(film: Film, still = false): Plan {
  const { duration: T, scenes, parts, sounds } = film
  const at = (t: number) => wall(t, T)
  const clip = (lane: Lane, start: number, end: number, label: string): Clip => ({ lane, start, end, shows: end, label, born: at(start), done: at(end) })
  const clips = [...scenes.map((s) => clip('scenes', s.start, s.end, s.file)), ...parts.map((p) => clip(p.lane, p.start, p.end, p.label))]
  const holds: Plan['holds'] = {}
  const taps: Tap[] = []

  for (const lane of ['scenes', ...PART_LANES] as const) {
    const own = clips.map((c, i) => ({ c, i })).filter(({ c }) => c.lane === lane)
    if (!own.length) continue
    const row = own.map(({ c }) => c)
    let last = -1
    for (const [k, c] of row.entries()) {
      c.shows = visibleEnd(c, row, k + 1)
      // Two that start together open one after the other, but none waits long or misses its own time
      c.born = max(c.born, min(last + 0.16, c.born + 0.3, (c.born + c.done) / 2))
      last = c.born
      taps.push({ id: `timeline-${lane}`, s: c.born, power: lane === 'scenes' ? 0.7 : 0.5 })
    }
    holds[lane] = holdsOf(own.map(({ c, i }) => ({ name: String(i), born: c.born, done: c.done })))
  }

  const stage = scenes.map((s, i) => {
    const [from, to] = [at(s.start), at(s.end)]
    const long = to - from
    const own = parts.map((p, part) => ({ p, part })).filter(({ p }) => p.scene === i && p.box && (p.lane === 'layout' || p.lane === 'type'))
    // However short the Scene, all of it is in place and shown whole before it ends
    const [fly, gap, whole, spare] = [min(0.3, 0.45 * long), min(0.075, (0.35 * long) / (own.length || 1)), min(0.12, 0.15 * long), min(0.04, 0.05 * long)]
    const pieces = own.map(({ p, part }, n) => {
      const start = clamp(at(p.start), from + n * gap, max(from + n * gap, to - spare - whole - fly - (own.length - 1 - n) * gap))
      taps.push({ id: p.lane === 'type' ? 'stage-type' : 'stage-layout', s: start + fly, power: 1 })
      return { part, n, from: start, to: start + fly }
    })
    const landed = max(from, ...pieces.map((p) => p.to))
    return { from, to, pieces, whole: [landed, whole] as [number, number] }
  })

  const lines: Plan['lines'] = clips.map((c) => ({ s: c.born, member: c.lane, did: c.lane === 'scenes' ? `cut ${c.label} at ${c.start.toFixed(2)}s` : `${c.label} placed` }))
  for (const [i, s] of scenes.entries()) {
    const { from, to } = stage[i]
    lines.push({ s: from + 0.85 * (to - from), member: 'code', did: `${s.file} written` })
    if (!parts.length) continue
    lines.push({ s: to, member: 'review', did: `${s.file} in place` })
    taps.push({ id: 'review', s: to, power: 0.6, mark: false })
  }
  for (const s of sounds) lines.push({ s: at(s.start), member: 'sound', did: `${s.name ?? 'sound'} placed` })
  if (sounds.length) for (let s = PRESS + 0.25; s < BUILT; s += 0.5) taps.push({ id: 'timeline-sound', s, power: 0.4, mark: false })
  for (const [i, p] of parts.entries()) if (p.lane === 'light' && p.color) taps.push({ id: 'stage-light', s: clips[scenes.length + i].born, power: 0.8 })
  for (const l of lines) l.s = min(l.s, BUILT)

  // A hand that taps faster than this only shakes
  const lastTap: Partial<Record<CursorId, number>> = {}
  taps.sort((a, b) => a.s - b.s)
  const calm = taps.filter(({ id, s }) => {
    if (s - (lastTap[id] ?? -1) < 0.3) return false
    lastTap[id] = s
    return true
  })

  const has = (lane: PartLane) => parts.some((p) => p.lane === lane)
  const boxed = (lane: PartLane) => parts.some((p) => p.lane === lane && p.box)
  const crew: CursorId[] = ['timeline-scenes']
  for (const lane of PART_LANES) if (has(lane)) crew.push(`timeline-${lane}`)
  if (sounds.length) crew.push('timeline-sound')
  if (boxed('layout')) crew.push('stage-layout')
  if (boxed('type')) crew.push('stage-type')
  if (has('camera')) crew.push('stage-camera')
  if (parts.some((p) => p.lane === 'light' && p.color)) crew.push('stage-light')
  crew.push('code')
  if (parts.length) crew.push('review')

  return {
    film, still, clips, holds, scenes: stage, crew,
    lines: lines.sort((a, b) => a.s - b.s),
    taps: still ? [] : calm,
    atRest: clips.map((c) => ({ to: c.end, open: 1, lit: 0, glint: null, shown: 1 })),
  }
}

/** The taps from one moment up to another, each once however the time is cut. */
export const tapsIn = (plan: Plan, from: number, to: number) => plan.taps.filter((t) => t.s >= from && t.s < to)

function clipAt(plan: Plan, i: number, s: number, time: number): ClipShow | null {
  const { born, done, end } = plan.clips[i]
  if (s < born) return null
  if (plan.still) {
    const shown = clamp((s - born) / 0.2)
    return shown === 1 ? plan.atRest[i] : { ...plan.atRest[i], shown }
  }
  const [age, since] = [s - born, s - done]
  if (since >= 0.42 && age > 0.8) return plan.atRest[i]
  return {
    to: since >= 0 ? end : min(end, time),
    open: age > 0.8 ? 1 : 1 - 0.62 * exp(-10 * age) * cos(19 * age),
    lit: 0.75 * (1 - clamp(since / 0.36)),
    glint: since >= 0 && since < 0.42 ? since / 0.42 : null,
    shown: 1,
  }
}

function pieceAt({ film, still }: Plan, { part, n, from, to }: PiecePlan, s: number): Piece {
  const k = clamp((s - from) / (to - from))
  const fade = 1 - clamp((s - to) / 0.16)
  if (still || k >= 1) return { part, k, dx: 0, dy: 0, tilt: 0, grow: 1, fade }
  const { w, h } = film.size
  const side = n % 2 ? 1 : -1
  const live = exp(-5.2 * k) * (1 + 5.2 * k) * (1 - k ** 3)
  const swing = exp(-4.2 * k) * cos(7.5 * k) * (1 - k)
  return { part, k, dx: live * w * 0.3 * side, dy: live * h * (0.22 + 0.1 * (n % 3)) * (n % 3 === 1 ? -1 : 1), tilt: -swing * 0.24 * side, grow: 1 + live * 0.06, fade }
}

/** A piece's bottom right corner, where its cursor carries it. */
function corner(film: Film, p: Piece): Spot {
  const box = film.parts[p.part].box!
  const [x, y] = [(box.w / 2) * p.grow, (box.h / 2) * p.grow]
  return {
    on: 'stage',
    x: box.x + box.w / 2 + p.dx + x * cos(p.tilt) - y * sin(p.tilt),
    y: box.y + box.h / 2 + p.dy + x * sin(p.tilt) + y * cos(p.tilt),
  }
}

function soundAt({ sounds }: Film, time: number): Spot {
  const away = (s: Film['sounds'][number]) => max(s.start - time, time - s.end, 0)
  const sound = sounds.reduce((best, s, i) => (away(s) < away(sounds[best]) ? i : best), 0)
  const { start, end, peaks } = sounds[sound]
  const i = Math.floor(((time - start) / (end - start || 1)) * peaks.length)
  return { on: 'sound', sound, time, height: away(sounds[sound]) ? 0 : (peaks[clamp(i, 0, peaks.length - 1)] ?? 0) }
}

function goalsAt(plan: Plan, s: number, step: Show['step'], time: number, scene: number, pieces: Piece[]): Show['goals'] {
  const { film, crew, still } = plan
  const goals: Show['goals'] = {}
  if (still || (step === 'play' && time >= film.duration)) return goals
  if (step === 'press') {
    for (const [i, id] of crew.entries()) goals[id] = { on: 'key', turn: (i / crew.length) * 2 * Math.PI - 1.2 }
    return goals
  }
  if (step !== 'build') {
    if (film.sounds.length) goals['timeline-sound'] = soundAt(film, step === 'back' ? 0 : time)
    if (film.parts.length) goals.review = { on: 'log', x: 0.52, y: 0.84 }
    return goals
  }
  const { w, h } = film.size
  for (const id of crew) {
    if (id === 'code') goals.code = { on: 'code' }
    else if (id === 'review') goals.review = { on: 'log', x: 0.5 + 0.16 * sin(2.1 * scene), y: 0.8 - 0.14 * (scene % 3) }
    else if (id === 'timeline-sound') goals[id] = soundAt(film, time)
    else if (id === 'stage-camera') goals[id] = { on: 'stage', x: w * (0.8 + 0.06 * cos(1.5 * s)), y: h * (0.13 + 0.05 * sin(3 * s)) }
    else if (id === 'stage-light') {
      const lights = film.parts.filter((p) => p.lane === 'light' && p.color)
      goals[id] = { on: 'swatch', color: fullColour((lights.filter((p) => p.start <= time).at(-1) ?? lights[0]).color!) }
    } else if (id === 'stage-layout' || id === 'stage-type') {
      const own = pieces.map((p, i) => ({ p, plan: plan.scenes[scene].pieces[i] })).filter(({ p }) => id === `stage-${film.parts[p.part].lane}`)
      // The one in flight, or the next one after a moment beside the last
      const hand = own.filter(({ plan }) => plan.from <= s && s < plan.to).at(-1) ?? own.filter(({ plan }) => plan.to <= s && s < plan.to + 0.12).at(-1) ?? own.find(({ plan }) => s < plan.from) ?? own.at(-1)
      goals[id] = hand ? corner(film, hand.p) : { on: 'stage', x: w * 0.12, y: h * (id === 'stage-type' ? 0.9 : 0.84) }
    } else {
      const lane = id.slice('timeline-'.length) as Lane
      goals[id] = { on: 'lane', lane, time, clip: plan.holds[lane]!.filter((x) => x.from <= s).at(-1)!.clip }
    }
  }
  return goals
}

/** What is on screen `s` seconds after the key. */
export function replayAt(plan: Plan, s: number): Show {
  const { film, still, clips, lines, scenes } = plan
  const T = film.duration
  const step = s < PRESS ? 'press' : s < BACK_AT ? 'build' : s < PLAY_AT ? 'back' : 'play'
  const back = s - BACK_AT
  // On the way back the Stage holds the last Frame, then waits on the first: no film in fast reverse
  const time = step === 'press' ? 0 : step === 'build' ? timeAt(s, T) : step === 'back' ? T * (1 - out(back / BACK)) : min(T, s - PLAY_AT)
  const stage = step !== 'back' ? time : back < BACK / 2 && !still ? T : 0
  const scene = film.scenes.reduce((last, x, i) => (x.start <= stage + 1e-9 && x.end > x.start ? i : last), 0) // one that is off has no time
  const on = scenes[scene]
  const pieces = step === 'build' ? on.pieces.map((p) => pieceAt(plan, p, s)) : []
  const built = step === 'back' || step === 'play'
  return {
    step, time, stage, scene, pieces,
    cover: step === 'press' ? 1 : still ? (step === 'build' ? 1 : step === 'back' ? 1 - clamp(back / 0.3) : 0) : 1 - clamp((s - PRESS) / 0.22),
    line: step === 'play' ? 1 : step === 'back' ? out((back - 0.3) / 0.3) : 0,
    clips: clips.map((_, i) => clipAt(plan, i, s, built ? T : time)),
    scenesIn: clips.filter((c) => c.lane === 'scenes' && c.born <= s).length,
    filesIn: built ? 1 : time / T,
    log: lines.filter((l) => l.s <= s).length,
    code: step === 'build' ? { scene, typed: clamp((s - on.from) / (0.85 * (on.to - on.from))) } : null,
    whole: step !== 'build' || !pieces.length ? 1 : clamp((s - on.whole[0]) / on.whole[1]),
    goals: goalsAt(plan, s, step, time, scene, pieces),
  }
}
