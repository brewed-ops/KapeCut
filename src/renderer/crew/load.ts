import type { CursorId, Point } from './motion'

/**
 * What a cursor carries (#118): a clip, a piece of the picture, a drop of colour. It has weight. Each of its four edges is a
 * mass on a spring, so one pulled along by a corner stretches a little by itself, lags behind the hand and swings; let go, it
 * falls into its place and settles. motion.ts steps it on the same clock as the cursors, and what it weighs pulls at the hand.
 * There is no curve with a length anywhere: how long something takes comes out of the forces.
 */
export type Box = { l: number; t: number; r: number; b: number }
export type LoadGoal = {
  /** Where it is when it first shows, and where it belongs. In px from origin, a place in the window that may move. */
  from: Box
  rest: Box
  origin: Point
  /** wait: it stays where it is. hand: the cursor `by` has it. rest: it goes to its place, as if let go. */
  way: 'wait' | 'hand' | 'rest'
  by?: CursorId
  /** What the hand holds: all of it, or one end, with the other staying where it belongs. */
  part?: 'all' | 'start' | 'end'
  /** Where in it the hand is, from its left and top; for an end, from that end and the top. */
  grip?: Point
  /** How large it is in the hand; left out: as large as in its place. */
  size?: { w: number; h: number }
  /** How far it follows the hand up and down. Left out: all the way. */
  slack?: number
  /** 1: a clip. More is slower to move and to stop. */
  mass?: number
  /** It goes along with that one, by as much as that is off its own place. */
  along?: string
  /** 0: gone, 1: open to its full height. */
  open?: number
  /** It only makes room: it gets there without a swing. */
  calm?: boolean
}
type Mass = { x: number; v: number }
export type Load = { l: Mass; t: Mass; r: Mass; b: Mass; /** 1 up in the hand, under 0 pressed flat as it lands. */ lift: Mass; turn: Mass; open: Mass }

const EDGES = ['l', 't', 'r', 'b'] as const
const { abs, min, max, sqrt } = Math
const clamp = (x: number, a: number, b: number) => min(b, max(a, x))
/** One step of h seconds on a spring: w how stiff (rad/s), d its damping, 1 for no swing. Returns the push it gave. */
function pull(m: Mass, to: number, w: number, d: number, h: number, v = 0) {
  const a = w * w * (to - m.x) - 2 * d * w * (m.v - v)
  m.v += a * h
  m.x += m.v * h
  return a
}
const mass = (x: number): Mass => ({ x, v: 0 })

export const createLoad = (g: LoadGoal): Load => ({ l: mass(g.from.l), t: mass(g.from.t), r: mass(g.from.r), b: mass(g.from.b), lift: mass(0), turn: mass(0), open: mass(g.way === 'wait' || g.open === undefined ? (g.open ?? 1) : 1 - g.open) })
export const copyLoad = (k: Load) => Object.fromEntries(Object.entries(k).map(([name, m]) => [name, { ...m }])) as Load

/** One step of h seconds. hand: the cursor's tip, null while it has none. lead: what it goes along with. Returns how hard it pulls back at the hand. */
export function moveLoad(k: Load, g: LoadGoal, hand: (Point & { vx: number; vy: number }) | null, lead: { load: Load; rest: Box } | undefined, h: number): Point {
  const heavy = sqrt(g.mass ?? 1)
  const held = g.way === 'hand' && !!hand
  const back = { x: 0, y: 0 }
  if (g.open !== undefined) pull(k.open, g.open, 21, g.open ? 0.46 : 1, h)
  pull(k.lift, held ? 1 : 0, held ? 20 : 25, held ? 0.62 : 0.36, h)
  const wide = max(1, k.r.x - k.l.x)
  // Long things turn less: their ends would sweep over the rows beside them
  pull(k.turn, held && (g.part ?? 'all') === 'all' ? clamp(hand!.vx * 0.00016, -0.12, 0.12) * min(1, 80 / wide) : 0, 17, 0.34, h)
  if (g.way === 'wait') {
    for (const e of EDGES) pull(k[e], g.from[e], 30, 1, h)
    return back
  }
  if (!held) {
    const [w, d] = g.along ? [21, 0.74] : g.calm ? [11.5, 0.92] : [17 / heavy, 0.44]
    const off = lead ? { x: (lead.load.l.x - lead.rest.l + lead.load.r.x - lead.rest.r) / 2, v: (lead.load.l.v + lead.load.r.v) / 2 } : { x: 0, v: 0 }
    for (const e of EDGES) pull(k[e], g.rest[e] + (e === 'l' || e === 'r' ? off.x : 0), w, d, h, e === 'l' || e === 'r' ? off.v : 0)
    return back
  }
  const grip = g.grip ?? { x: 0, y: 0 }
  const [hx, hy] = [hand!.x - g.origin.x, hand!.y - g.origin.y]
  const push = (e: 'l' | 't' | 'r' | 'b', to: number, w: number, d: number, v = 0) => {
    const a = pull(k[e], to, w, d, h, v)
    back[e === 'l' || e === 'r' ? 'x' : 'y'] -= a
  }
  if (g.part === 'start' || g.part === 'end') {
    const [own, other] = g.part === 'end' ? (['r', 'l'] as const) : (['l', 'r'] as const)
    push(own, hx - grip.x, 34 / heavy, 0.7, hand!.vx)
    pull(k[other], g.rest[other], 14, 0.9, h)
    for (const e of ['t', 'b'] as const) pull(k[e], g.rest[e], 20, 0.8, h)
  } else {
    // The side the hand is nearer to follows closer; the other trails, and it stretches
    const [w, tall] = g.size ? [g.size.w, g.size.h] : [g.rest.r - g.rest.l, g.rest.b - g.rest.t]
    const at = clamp(grip.x / max(1, w), 0, 1)
    const stiff = (far: number) => (36 - 17 * far) / heavy
    // The end that comes last hangs back by how fast it goes
    const along = (last: boolean) => hand!.vx * (last ? 0.52 : 0.86)
    push('l', hx - grip.x, stiff(at), 0.72, along(hand!.vx > 0))
    push('r', hx - grip.x + w, stiff(1 - at), 0.72, along(hand!.vx < 0))
    const slack = g.slack ?? Infinity
    const y = slack === Infinity ? hy - grip.y : g.rest.t + slack * Math.tanh((hy - grip.y - g.rest.t) / (slack || 1))
    push('t', y, 30 / heavy, 0.74)
    push('b', y + tall, 30 / heavy, 0.74)
  }
  // What it weighs, against the hand's own weight
  const share = 0.045 * (g.mass ?? 1)
  return { x: clamp(back.x * share, -9000, 9000), y: clamp(back.y * share, -9000, 9000) }
}

export const boxOf = (k: Load): Box => ({ l: k.l.x, t: k.t.x, r: k.r.x, b: k.b.x })
/** It lies in its place and nothing of it moves: what it is drawn as is the thing itself again. */
export const lies = (k: Load, g: LoadGoal) =>
  g.way === 'rest' && EDGES.every((e) => abs(k[e].x - g.rest[e]) < 0.3 && abs(k[e].v) < 5) && abs(k.lift.x) < 0.02 && abs(k.lift.v) < 0.3 && abs(k.turn.x) < 0.002 && abs(k.turn.v) < 0.03 && abs(k.open.x - (g.open ?? 1)) < 0.01 && abs(k.open.v) < 0.2
