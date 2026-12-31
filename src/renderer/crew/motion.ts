/**
 * How the Crew moves (#75, "How the Crew moves" in #65): bodies with weight, and the sprung dock they live in. State in,
 * state out, the clock from outside; nothing here knows a window. crew-ui.ts feeds it and draw.ts draws it.
 * The numbers are the approved feel of the prototype: change one only beside a frame by frame look at the old motion.
 */
import { copyLoad, createLoad, moveLoad, type Box, type Load, type LoadGoal } from './load'

export const MEMBERS = ['scenes', 'layout', 'type', 'camera', 'light', 'sound', 'code', 'review'] as const
export type Member = (typeof MEMBERS)[number]

/** Each cursor: a member shows one on its Lane (timeline-), one on the Stage or a panel beside it, or both. second-, third-: more hands on its Lane, for a save with many Parts of one kind (ADR 0022). */
const IDS = ['timeline-scenes', 'timeline-layout', 'timeline-type', 'timeline-camera', 'timeline-light', 'timeline-sound', 'stage-layout', 'stage-type', 'stage-camera', 'stage-light', 'code', 'review', 'second-layout', 'second-type', 'second-camera', 'second-light', 'third-layout', 'third-type'] as const
export type CursorId = (typeof IDS)[number]
export const CURSORS = IDS.map((id) => {
  const member = MEMBERS.indexOf(id.replace(/^\w+-/, '') as Member)
  return { id, member, lane: /^(timeline|second|third)-/.test(id) }
})

export type Point = { x: number; y: number }
/** Where a cursor should be, in window px. */
export type Goal = Point & {
  /**
   * On a Lane, x and y are the end of the clip as it grows. A clip's own name: the cursor swings back, grabs it and pulls
   * its end along in strokes. null: nothing to hold, so it floats loose just ahead. Left out: it goes to x and y.
   */
  clip?: string | null
  /** It is in the picture, whoever works there: the Timeline does not hold it. */
  onStage?: boolean
  /** Its name tag stands over the arrow, clear of the names in the row it works on (#118). */
  above?: boolean
  /** Its name tag stays left of this, in window px: what is beyond is read by the user. Left out: the window's own edge. */
  edge?: number
  /** The thing it is at, as that is seen in the window now; null while it is not in sight. What a test measures its tip from. */
  held?: () => Box | null
  /** It is at a Part in the picture, whose outline is drawn for as long as it is there. on: the Stage. */
  frame?: { key: string; box: Box; on: Box }
}
/** live: calm, as the Agent works. press and build: the two fast steps of a Replay build. */
export type Pace = 'live' | 'press' | 'build'
export type World = {
  /** A cursor with no goal goes home. */
  goals: Partial<Record<CursorId, Goal | null>>
  /** The centre of each member's seat in the dock. */
  seats: readonly Point[]
  /** The user's pointer, null when it is not over the window. */
  pointer: Point | null
  view: { w: number; h: number }
  pace: Pace
  /** Reduced motion: cursors appear and disappear in place. */
  still: boolean
  /** How wide each member's name tag is. */
  tags: readonly number[]
  /** How wide the tag of one that says what it does is (#118). */
  wide?: Partial<Record<CursorId, number>>
  /** What is carried or on its way to its place, by name (#118): load.ts. One that is no longer in here is gone. */
  loads?: Readonly<Record<string, LoadGoal>>
}

type Body = Point & { vx: number; vy: number }
export type Cursor = Body & {
  id: CursorId
  member: number
  lane: boolean
  docked: boolean
  /** On its way home; hold is how long it still waits before it sets off. */
  homing: boolean
  hold: number
  /** Before it leaves the dock, so they go one by one. */
  wait: number
  /** Seconds since it left. */
  age: number
  /** The goal as given, and with drift and strokes on it; the speed of each, smoothed. */
  aim: Body
  goal: Body
  /** How much of its spring it feels, 0 to 1: it ramps up, so it gathers speed. */
  gain: number
  /** 1 on a long flight, falling to 0 as it arrives. */
  trip: number
  /** The arrow's turn in radians, its stretch with speed, how far a tap presses it. */
  turn: number
  turning: number
  stretch: number
  press: number
  pressing: number
  /** 1 a dot, 0 an arrow with its name tag. */
  dot: number
  /** Below 1 only as it fades in or out with reduced motion. */
  shown: number
  /** The name tag's own weight. side: 1 hangs right of the arrow, -1 left. */
  tag: Body & { turn: number }
  side: number
  /** How wide the tag is now, and 1 while it stands over the arrow. */
  wide: number
  above: number
  clip: string | null | undefined
  since: number
  /** Where it has just been, newest first. */
  trail: readonly (readonly [number, number])[]
}
/** x and y are how far the dot is from its seat. size: 0 an empty seat, 1 home. warm: 1 at work. */
type Dot = Body & { size: number; sizing: number; warm: number }
type Ring = Point & { member: number; t: number; r: number }
type Spark = Body & { member: number; t: number }
export type Crew = {
  time: number
  /** Time not yet stepped. Draw a body at x + vx * rest, so any refresh rate is even. */
  rest: number
  still: boolean
  hop: number
  cursors: readonly Cursor[]
  dock: readonly Dot[]
  rings: readonly Ring[]
  sparks: readonly Spark[]
  loads: Readonly<Record<string, Load>>
}

/** One fixed step: a whole number of them fits a Frame at 60, 120 and 240 Hz. */
const H = 1 / 240
/** How long a ring or a spark lasts. */
export const MARK = 0.42
/** The name tag's height. */
export const TAG_H = 18
/** How far over the tip a tag stands that is above its arrow: clear of the Strip the tip is on. */
const ABOVE = 15

// Each member's character: stiffness, damping (under 1 overshoots a little), curve of its path, speed of its drift
const BODY: Record<Member, readonly [number, number, number, number]> = {
  scenes: [1.05, 0.82, 0.3, 0.8],
  layout: [0.9, 0.76, -0.42, 0.7],
  type: [1.18, 0.68, 0.38, 1.25],
  camera: [0.74, 0.92, -0.5, 0.5],
  light: [1, 0.7, 0.5, 1],
  sound: [1.12, 0.62, -0.34, 1.4],
  code: [1.2, 0.8, 0.26, 1.1],
  review: [0.78, 0.88, -0.46, 0.6],
}
// Per pace: spring on a Lane, spring elsewhere, how fast the force ramps up
const PACE: Record<Pace, readonly [number, number, number]> = { live: [13, 7.5, 5], press: [11, 11, 9], build: [23, 25, 17] }

const { sin, cos, atan2, hypot, exp, abs, min, max, round, PI } = Math
export const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a))
  return k * k * (3 - 2 * k)
}
/** How far to move toward a value in one step, at so much a second. */
const ease = (rate: number) => 1 - exp(-H * rate)
const TAU = PI * 2
const wrap = (a: number) => a - TAU * round(a / TAU)
const body = (): Body => ({ x: 0, y: 0, vx: 0, vy: 0 })
/** Where the tag hangs from the arrow's tip: under it, or beside it on a Lane so it never covers the row below. */
const hang = (c: { lane: boolean }) => (c.lane ? [15, 1] : [11, 13])
const stagger = (n: number) => 0.03 + n * 0.021

export const createCrew = (): Crew => ({
  time: 0,
  rest: 0,
  still: false,
  hop: 2.5,
  cursors: CURSORS.map((c, n) => ({
    ...c, ...body(), docked: true, homing: false, hold: 0, wait: stagger(n), age: 0, aim: body(), goal: body(), gain: 1, trip: 0,
    turn: 0, turning: 0, stretch: 0, press: 0, pressing: 0, dot: 1, shown: 1, tag: { ...body(), turn: 0 }, side: 1, wide: 0, above: 0, clip: undefined, since: 0, trail: [],
  })),
  dock: MEMBERS.map(() => ({ ...body(), size: 1, sizing: 0, warm: 0 })),
  rings: [],
  sparks: [],
  loads: {},
})

type Draft = Omit<Crew, 'cursors' | 'dock' | 'rings' | 'sparks' | 'loads'> & { loads: Record<string, Load>; cursors: Cursor[]; dock: Dot[]; rings: Ring[]; sparks: Spark[] }
const draft = (c: Crew): Draft => ({
  ...c,
  cursors: c.cursors.map((k) => ({ ...k, aim: { ...k.aim }, goal: { ...k.goal }, tag: { ...k.tag } })),
  dock: c.dock.map((d) => ({ ...d })),
  rings: c.rings.map((r) => ({ ...r })),
  sparks: c.sparks.map((s) => ({ ...s })),
  loads: Object.fromEntries(Object.entries(c.loads).map(([name, k]) => [name, copyLoad(k)])),
})

/** The Crew some seconds later, in the world as it is now. */
export function step(crew: Crew, world: World, seconds: number): Crew {
  const s = draft(crew)
  s.still = world.still
  if (world.still) return hold(s, world, seconds)
  const goals = world.loads ?? {}
  for (const name in s.loads) if (!goals[name]) delete s.loads[name]
  for (const name in goals) s.loads[name] ??= createLoad(goals[name])
  let left = s.rest + seconds
  // The hair keeps 1/60 s at four steps, whatever its last digit. A goal moves evenly from step to step, not once a Frame.
  for (; left > H - 1e-6; left -= H) tick(s, world, min(1, H / left))
  s.rest = max(0, left)
  return s
}

/** A press: the arrow dips, the tag kicks, and the spot answers with a ring and, at full power, a few sparks. */
export function tap(crew: Crew, id: CursorId, power = 1, mark = true): Crew {
  const s = draft(crew)
  const n = IDS.indexOf(id)
  const c = s.cursors[n]
  if (c.docked || c.homing || s.still) return crew
  c.pressing += 15 * power
  c.tag.vy += 210 * power
  c.turning += (n % 2 ? 1 : -1) * 3.4 * power
  if (!mark) return s
  s.rings.push({ x: c.x, y: c.y, member: c.member, t: 0, r: 9 + 12 * power })
  for (let i = 0; i < 6 && power >= 1; i++) {
    const [a, v] = [(i / 6) * TAU + n, 190 + 90 * ((i * 7 + n) % 3)]
    s.sparks.push({ x: c.x, y: c.y, vx: cos(a) * v, vy: sin(a) * v - 60, member: c.member, t: 0 })
  }
  return s
}

/** Everyone is home and the dock has come to rest: nothing is lost by not stepping. */
export const settled = (crew: Crew) =>
  crew.cursors.every((c) => c.docked) && !crew.rings.length && !crew.sparks.length && crew.dock.every((d) => hypot(d.vx, d.vy) < 12 && abs(d.sizing) < 0.2 && d.size > 0.9)

/** The name tag as drawn: turned about x, y, its left end at left. Held inside the window. */
export function tagBox(c: Cursor, width: number, view: World['view'], rest = 0) {
  const turn = c.tag.turn
  const left = mix(-width, 0, (c.side + 1) / 2)
  const [x, y] = [c.tag.x + c.tag.vx * rest, c.tag.y + c.tag.vy * rest]
  const xs = [left, left + width].flatMap((u) => [0, TAG_H].map((v) => u * cos(turn) - v * sin(turn)))
  const ys = [left, left + width].flatMap((u) => [0, TAG_H].map((v) => u * sin(turn) + v * cos(turn)))
  return { x: clamp(x, 4 - min(...xs), view.w - 4 - max(...xs)), y: clamp(y, 4 - min(...ys), view.h - 4 - max(...ys)), turn, left }
}

/** A goal held inside the window, so its arrow shows. */
const inside = (g: Point, view: World['view']) => [clamp(g.x, 4, view.w - 14), clamp(g.y, 4, view.h - 20)]

/** Where a hand at work is, from the end of its clip. */
function stroke(c: Cursor, n: number, time: number, pace: Pace) {
  if (c.clip === undefined) return [0, 0]
  const i = c.member
  const f = time * (pace === 'live' ? 0.55 : 1)
  if (c.clip === null) return [33 + 9 * (i % 3) + 8 * sin(f * 2.1 + i * 1.9), -1 + 5 * sin(f * 2.9 + i * 2.3)]
  const age = time - c.since
  if (age < 0.12) return [-4, -2] // swings back to take hold
  const u = ((age - 0.12) / (0.5 + 0.07 * (i % 4))) % 1 // a long pull, a quick let-back
  const pull = u < 0.62 ? smooth(0, 0.62, u) : 1 - smooth(0.62, 1, u)
  return [4 + (15 + 3 * (i % 3)) * pull, -2 + 3 * sin(u * TAU + i)]
}

/** Moves a followed point, and what it knows of that point's speed. */
function follow(p: Body, x: number, y: number) {
  const k = ease(60 * Math.LN2)
  p.vx += ((x - p.x) / H - p.vx) * k
  p.vy += ((y - p.y) / H - p.vy) * k
  p.x = x
  p.y = y
}
const place = (p: Body, x: number, y: number) => Object.assign(p, { x, y, vx: 0, vy: 0 })

function tick(s: Draft, w: World, part: number) {
  s.time += H
  moveDock(s, w)
  const backs = moveLoads(s, w)
  s.cursors.forEach((c, n) => moveCursor(s, w, c, n, part, backs?.[c.id]))
  for (const m of [...s.rings, ...s.sparks]) m.t += H
  s.rings = s.rings.filter((r) => r.t < MARK)
  s.sparks = s.sparks.filter((b) => b.t < MARK)
  for (const b of s.sparks) {
    const k = exp(-H * 6.5)
    b.vx *= k
    b.vy = b.vy * k + 420 * H
    b.x += b.vx * H
    b.y += b.vy * H
  }
}

/** What is carried, each a step on. Returns how it pulls at the hands. */
function moveLoads(s: Draft, w: World) {
  if (!w.loads) return
  const backs: Partial<Record<CursorId, Point>> = {}
  for (const name in s.loads) {
    const g = w.loads[name]
    const c = g.by && s.cursors[IDS.indexOf(g.by)]
    const lead = g.along !== undefined && s.loads[g.along] ? { load: s.loads[g.along], rest: w.loads[g.along].rest } : undefined
    const back = moveLoad(s.loads[name], g, c && !c.docked ? c : null, lead, H)
    if (g.by && g.way === 'hand') backs[g.by] = back
  }
  return backs
}

/** How much of a member is home, 0 to 1: of its cursors out on this trip, or due to go, the share that sits here. */
function home(s: Draft, w: World, member: number) {
  const own = s.cursors.filter((c) => c.member === member)
  if (own.every((c) => c.docked)) return 1
  // One that waits to leave, or has just come back while the other is out, is still half of the dot
  const trip = own.filter((c) => !c.docked || w.goals[c.id] || c.age > 0)
  return trip.filter((c) => c.docked).length / trip.length
}

function moveDock(s: Draft, w: World) {
  if ((s.hop -= H) < 0) { // now and then one hops
    s.hop = 1.6 + 2.4 * abs(sin(s.time * 7.3))
    const d = s.dock[Math.floor(s.time * 3.7) % 8]
    if (s.cursors.every((c) => c.docked)) {
      d.vy -= 105
      d.sizing += 1.2
    }
  }
  s.dock.forEach((d, i) => {
    const [l, r] = [s.dock[i - 1] ?? d, s.dock[i + 1] ?? d]
    const full = home(s, w, i)
    // It leans to a near pointer, and each dot is tied to its neighbours
    const [mx, my] = w.pointer ? [w.pointer.x - w.seats[i].x, w.pointer.y - w.seats[i].y] : [999, 999]
    const near = hypot(mx, my)
    const lean = near < 90 ? ((1 - near / 90) * 5) / (near || 1) : 0
    d.vx += (560 * (lean * mx - d.x) - 13 * d.vx + 420 * (l.x + r.x - 2 * d.x)) * H
    d.vy += (560 * (lean * my - d.y) - 13 * d.vy + 300 * (l.y + r.y - 2 * d.y)) * H
    d.x += d.vx * H
    d.y += d.vy * H
    d.sizing += (640 * ((full ? 0.62 + 0.38 * full : 0) - d.size) - 19 * d.sizing) * H
    d.size += d.sizing * H
    d.warm += ((full < 1 ? 1 : 0) - d.warm) * ease(full < 1 ? 9 : 1.3)
  })
}

function moveCursor(s: Draft, w: World, c: Cursor, n: number, part: number, back?: Point) {
  const goal = w.goals[c.id]
  const dot = s.dock[c.member]
  const seat = w.seats[c.member]
  const [stiff, damp, bend, drift] = BODY[MEMBERS[c.member]]
  const [laneSpring, spring, ramp] = PACE[w.pace]
  const [hx, hy] = hang(c)

  if (c.docked) {
    c.x = seat.x + dot.x
    c.y = seat.y + dot.y
    if (!goal) {
      c.wait = stagger(n)
      if (s.cursors.every((o) => o.docked || o.member !== c.member)) c.age = 0
      return
    }
    if ((c.wait -= H) > 0) return
    // Out of the dock, down and to the left; the dock kicks back
    const a = PI * (0.62 + 0.16 * sin(n * 2.4))
    const v = 620 + 60 * (n % 4)
    Object.assign(c, { docked: false, homing: false, vx: cos(a) * v, vy: sin(a) * v, gain: 0, age: 0, trip: 0, dot: 1, shown: 1, turn: 0, turning: 0, press: 0, pressing: 0, stretch: 0, trail: [], clip: undefined })
    c.tag = { x: c.x, y: c.y, vx: 0, vy: 0, turn: 0 }
    const [x, y] = inside(goal, w.view)
    place(c.aim, x, y)
    place(c.goal, x, y)
    if (hypot(x - c.x, y - c.y) > 400) c.trip = 1
    dot.vy -= 150
    dot.vx += 70
    dot.sizing -= 5
  }
  c.age += H
  c.shown = min(1, c.shown + H / 0.16)
  if (!goal && !c.homing) {
    c.homing = true
    c.hold = w.pace === 'live' ? 0.15 : n * 0.055
    c.gain = 0
    c.clip = undefined
    place(c.aim, c.x, c.y)
  }
  if (goal) {
    const [x, y] = inside(goal, w.view)
    if (c.homing) {
      c.homing = false
      c.gain = 0.1
      place(c.aim, x, y)
    }
    if (goal.clip !== c.clip) {
      if (typeof c.clip === 'string' && typeof goal.clip !== 'string') { // lets go of a finished clip
        c.vx += 260
        c.vy -= 120
      }
      c.clip = goal.clip
      c.since = s.time
    }
    if (hypot(x - c.aim.x, y - c.aim.y) > 110) place(c.aim, x, y)
    else follow(c.aim, mix(c.aim.x, x, part), mix(c.aim.y, y, part))
  }
  const fly = c.homing && (c.hold -= H) <= 0

  // Where it wants to be now: never quite still, except on its way home
  let [gx, gy] = [c.aim.x, c.aim.y]
  if (fly) [gx, gy] = [seat.x + dot.x, seat.y + dot.y]
  else {
    const [ox, oy] = stroke(c, n, s.time, w.pace)
    const f = s.time * drift
    const size = c.lane ? 0.9 : 2.4
    gx += ox + (c.lane ? 0 : size * (sin(f * 1.9 + n * 2) + 0.5 * sin(f * 3.3 + n)))
    gy += oy + size * (sin(f * 1.5 + n * 1.3) + 0.4 * sin(f * 4.1 + n * 3))
  }
  const far = hypot(gx - c.x, gy - c.y)
  if (hypot(gx - c.goal.x, gy - c.goal.y) > 110) { // somewhere new: it gathers speed again
    place(c.goal, gx, gy)
    if (far > 160) c.gain = min(c.gain, 0.22)
    if (far > 400) c.trip = 1
  } else follow(c.goal, gx, gy)
  if (far < 260) c.trip *= exp(-H * 10)

  // Out of the way of the others, and of the user's pointer
  let [px, py] = [0, 0]
  const shy = (o: Point, reach: number, force: number) => {
    const [x, y] = [c.x - o.x, c.y - o.y]
    const q = hypot(x, y) || 1
    if (q >= reach) return
    px += (x / q) * (1 - q / reach) * force
    py += (y / q) * (1 - q / reach) * force
  }
  if (back) [px, py] = [back.x, back.y]
  if (!fly) {
    // Less so close to its place: two whose places are near each other are each on their own
    if (!c.lane) for (const o of s.cursors) if (o !== c && !o.docked && !o.lane) shy(o, 72, 5200 * min(1, far / 60))
    if (w.pointer) shy(w.pointer, 80, c.lane ? 9000 : 15000)
  }

  // The spring. Its force ramps up and leans to one side while far, which bends the path
  c.gain += (1 - c.gain) * ease(fly ? 5 : ramp)
  const k = stiff * (fly ? 8.6 : c.lane ? laneSpring : spring)
  const drag = 2 * (fly ? 0.86 : damp) * k
  const [dx, dy] = [gx - c.x, gy - c.y]
  const sweep = fly || w.pace === 'press'
  const curl = bend * (fly ? 1.25 : c.lane && !sweep ? (w.pace === 'live' ? c.trip : 0) : 1) * min(1, hypot(dx, dy) / 260)
  c.vx += (k * k * c.gain * (dx - dy * curl) - drag * (c.vx - c.goal.vx) + px) * H
  c.vy += (k * k * c.gain * (dy + dx * curl) - drag * (c.vy - c.goal.vy) + py) * H
  c.x += c.vx * H
  c.y += c.vy * H

  // Fast and far: the tip points where it flies. Slow or near: it leans into the move
  const speed = hypot(c.vx, c.vy)
  const long = sweep || c.age < 0.5 ? 1 : w.pace === 'live' ? c.trip : 0
  const point = mix(0.32 * smooth(1000, 3000, speed), smooth(350, 1300, speed), long)
  const flat = TAU * round(c.turn / TAU)
  const lean = clamp(c.lane ? (c.vx - c.aim.vx) * 0.0016 : c.vx * 0.0004, -0.38, 0.38)
  const want = flat + point * wrap(atan2(c.vy, c.vx) + 0.75 * PI - flat) + (1 - point) * lean
  c.turning += (520 * (want - c.turn) - 25 * c.turning) * H
  c.turn += c.turning * H
  c.pressing += (-900 * c.press - 34 * c.pressing) * H
  c.press += c.pressing * H
  c.stretch += (clamp(speed / 5200, 0, 0.34) - c.stretch) * ease(22)

  // The name tag hangs on its own spring and swings behind, never far
  const t = c.tag
  const wide = w.wide?.[c.id] ?? w.tags[c.member]
  c.wide ||= wide
  c.wide += (wide - c.wide) * ease(13)
  c.above += ((goal?.above ? 1 : 0) - c.above) * ease(11)
  const [ax, ay] = [c.x + (c.side > 0 ? hx : -hx), c.y + mix(hy, -TAG_H - ABOVE, c.above)]
  t.vx += (900 * (ax - t.x) - 27 * (t.vx - c.vx * 0.55)) * H
  t.vy += (900 * (ay - t.y) - 27 * (t.vy - c.vy * 0.55)) * H
  t.x += t.vx * H
  t.y += t.vy * H
  const slack = hypot(t.x - ax, t.y - ay)
  const reach = c.lane ? 6 : 13
  if (slack > reach) {
    t.x = ax + ((t.x - ax) / slack) * reach
    t.y = ay + ((t.y - ay) / slack) * reach
  }
  t.turn += (clamp((t.x - c.x - hx * c.side) * 0.016, -0.3, 0.3) - t.turn) * ease(20)
  c.side += ((c.x + 14 + wide > (goal?.edge ?? w.view.w - 6) ? -1 : 1) - c.side) * ease(16)

  if (round(s.time / H) % 2 === 0) c.trail = [[c.x, c.y] as const, ...c.trail.slice(0, round((sweep ? 0.2 : 0.11) / (2 * H)) - 1)]
  const out = hypot(c.x - seat.x, c.y - seat.y)
  c.dot = c.homing || c.age < 0.6 ? 1 - smooth(10, 105, out) : c.dot * exp(-H * 14)

  if (!fly || min(out, hypot(gx - c.x, gy - c.y)) >= 9) return
  // Home: the dot takes the hit and passes it on to its neighbours
  dot.vx += clamp(c.vx * 0.3, -230, 230)
  dot.vy += clamp(c.vy * 0.3, -190, 190)
  dot.sizing += 9
  for (const side of [-1, 1]) if (s.dock[c.member + side]) s.dock[c.member + side].vx += 70 * side
  s.rings.push({ ...seat, member: c.member, t: 0, r: 13 })
  Object.assign(c, { docked: true, homing: false, wait: stagger(n), trail: [] })
}

/** Reduced motion: each cursor is where its goal is, fading in and out in place; the dock keeps still. */
function hold(s: Draft, w: World, seconds: number): Crew {
  s.rest = 0
  s.rings = []
  s.sparks = []
  s.loads = {}
  const fade = seconds / 0.16
  for (const c of s.cursors) {
    const goal = w.goals[c.id]
    if (goal) {
      const [x, y] = inside(goal, w.view)
      if (c.docked || hypot(x - c.x, y - c.y) > 110) c.shown = 0 // it does not fly there: it shows up there
      const [hx, hy] = hang(c)
      const wide = w.wide?.[c.id] ?? w.tags[c.member]
      const side = x + 14 + wide > (goal.edge ?? w.view.w - 6) ? -1 : 1
      Object.assign(c, { ...body(), x, y, docked: false, homing: false, age: 9, gain: 1, trip: 0, turn: 0, turning: 0, stretch: 0, press: 0, pressing: 0, dot: 0, side, wide, above: goal.above ? 1 : 0, clip: undefined, trail: [], shown: min(1, c.shown + fade) })
      c.tag = { ...body(), x: x + hx * side, y: y + (goal.above ? -TAG_H - ABOVE : hy), turn: 0 }
      place(c.aim, x, y)
      place(c.goal, x, y)
    } else if (!c.docked) {
      c.vx = c.vy = 0
      if ((c.shown -= fade) <= 0) Object.assign(c, { docked: true, homing: false, wait: 0, age: 0, trail: [] })
    }
  }
  s.dock = s.dock.map((_, i) => {
    const full = home(s, w, i)
    return { ...body(), size: full && 0.62 + 0.38 * full, sizing: 0, warm: full < 1 ? 1 : 0 }
  })
  return s
}
