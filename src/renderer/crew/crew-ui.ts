import { $ } from '../dom'
import { drawCursors, drawDock, drawFrame, tagWidths, wordWidths, type Look, type Words } from './draw'
import { sounds } from './sound-ui'
import { clamp, createCrew, CURSORS, MEMBERS, settled, step, tap, type CursorId, type Goal, type Pace, type Point, type World } from './motion'

/** A place in window px, or a function asked for it on every Frame, for one that moves. null from it sends the cursor home. */
type Place = Goal | (() => Goal | null)

/** Whoever takes the cursors over for a while (a Replay build, #78). What is sent meanwhile waits until it lets them go. */
type Cast = {
  /** Every Frame, before the Crew moves: the seconds since the last one, and back where each cursor goes. */
  step(seconds: number): World['goals']
  /** After it moved, under the cursors, on the canvas over the window. */
  paint(g: CanvasRenderingContext2D, look: Look): void
  /** Nothing is over the window now. */
  bare?(): boolean
  /** Last: what it changes in the page. Changed any earlier, the canvases' text would wait for its new styles. */
  draw(): void
}

/** A save being carried out (#118). It has only the cursors it names; the others go on as they were sent. */
export type Turn = {
  /** Every Frame, before the Crew moves. `real` is more than `seconds` when the computer is too slow for the motion. */
  step(seconds: number, real: number): World['goals']
  loads(): World['loads']
  says(): Words
  /** After it moved, under the cursors, on the canvas over the window. */
  paint(g: CanvasRenderingContext2D, look: Look): void
  /** Last: what it changes in the page. */
  draw(): void
}

let state = createCrew()
let pace: Pace = 'live'
let pointer: Point | null = null
let running = 0 // the next Frame's id, 0 while nothing runs
let last = 0
let held = false
let frames = 0
let scriptMs = 0
let cast: Cast | null = null
let turns: Turn[] = [] // the one that came first has the cursors it names
const places = new Map<CursorId, Place>()
let sent: World['goals'] = {} // in the last Frame
const words: Words = {}
const outlines = new Map<CursorId, { frame: NonNullable<Goal['frame']>; lift: number }>() // the outlines of the Parts they are at
const drawnWords: Words = {} // those of a moment ago stay while the tag closes over them

/** The Crew's cursors: say where each should be, and how they get there is motion.ts. */
export const crew = {
  /** Sends a cursor to a place. It leaves the dock if it is home, and stays until sent elsewhere or home. */
  send(id: CursorId, place: Place) {
    places.set(id, place)
    wake()
  },
  /** Calls one cursor home, or all of them. */
  home(id?: CursorId) {
    if (id) places.delete(id)
    else places.clear()
    wake()
  },
  /** A press where the cursor is. power 1 throws sparks, less only a ring; mark false only dips the arrow. */
  tap(id: CursorId, power?: number, mark?: boolean) {
    state = tap(state, id, power, mark)
    heard(id, power ?? 1, mark ?? true)
  },
  setPace(p: Pace) {
    pace = p
  },
  /** Gives every cursor to one caller, on the Crew's own clock; null gives them back. */
  cast(c: Cast | null) {
    cast = c
    wake()
  },
  /** Has the Crew carry something out, beside what it has in hand; null: that one is over. */
  turn(t: Turn | null, over?: Turn) {
    turns = turns.filter((o) => o !== over)
    if (t && !turns.includes(t)) turns = [...turns, t]
    wake()
  },
  /** What a cursor does, in a few words beside its name; null for none. */
  say(id: CursorId, text: string | null) {
    if ((words[id] ?? null) === text) return
    if (text) words[id] = text
    else delete words[id]
    wake()
  },
  /** A cursor as it moves, null while it is home; and something it carries (load.ts). */
  body(id: CursorId) {
    const c = state.cursors[CURSORS.findIndex((k) => k.id === id)]
    return c.docked ? null : c
  },
  load: (name: string) => state.loads[name],
  still: () => calm.matches,
  /** Where a cursor is drawn now, so a clip's end can stretch toward it. null while it is home. */
  at(id: CursorId): Point | null {
    const c = state.cursors[CURSORS.findIndex((k) => k.id === id)]
    return c.docked ? null : { x: c.x + c.vx * state.rest, y: c.y + c.vy * state.rest }
  },
  /** Stops its own clock: from then on only frame() moves the Crew. false gives the clock back. */
  hold(on: boolean) {
    held = on
    cancelAnimationFrame(running)
    running = 0
    wake()
  },
  /** Moves the Crew on by some seconds and draws it. */
  frame,
  /** What a test measures: the cursors that are out, where each is sent, and what it holds there as one sees it. */
  held: () => CURSORS.flatMap(({ id }) => {
    const [c, goal, line] = [crew.body(id), sent[id], outlines.get(id)]
    return c ? [{ id, x: c.x, y: c.y, speed: Math.hypot(c.vx, c.vy), says: drawnWords[id] ?? '', goal: goal && !c.homing ? { x: goal.x, y: goal.y, clip: goal.clip } : null, frame: !!goal?.frame, on: goal?.frame?.on ?? null, thing: goal?.frame ? (line && line.lift >= 0.25 ? line.frame.box : null) : (goal?.held?.() ?? null) }] : []
  }),
  /** What a test reads: Frames drawn so far, the last one's script time, and whether the clock runs. */
  stats: () => ({ frames, scriptMs, running: running !== 0 }),
}

/** What a press of live work sounds like: a letter, something taken hold of, or something set down. */
function heard(id: CursorId, power: number, mark: boolean) {
  const { x, member } = state.cursors[CURSORS.findIndex((k) => k.id === id)]
  const down = mark && power >= 0.65
  sounds.live(!mark ? 'click' : !down ? 'tick' : member === 0 ? 'jug' : 'bubble', { gain: !mark ? 0.3 : down ? 0.5 : 0.25, rate: 0.94 + 0.03 * member, pan: panAt(x) })
}
const panAt = (x: number) => Math.max(-0.8, Math.min(0.8, (x / innerWidth - 0.5) * 1.5))
const FAST = 1100 // px a second: from here on one hears a cursor fly
let flying = 0
/** The first one to set off fast is heard, and not again while any is. */
function flight() {
  const all = state.cursors.filter((c) => !c.docked && Math.hypot(c.vx, c.vy) > FAST)
  if (all.length && !flying) sounds.live('flit', { gain: 0.3, pan: panAt(all[0].x) })
  flying = all.length
}

/** Starts the clock, unless it runs or someone else holds it. */
function wake() {
  if (running || held) return
  last = performance.now()
  running = requestAnimationFrame(loop)
}

function loop(now: number) {
  running = 0
  const real = Math.max(0, now - last) / 1000
  frame(Math.min(0.05, real), real) // after a stall it carries on, it does not leap
  last = now
  if (!running && needed()) running = requestAnimationFrame(loop) // one asked for in the Frame itself is this one
}

const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** With everyone home only the dock's breathing would be left: at rest KapeCut draws no Frame at all. */
const needed = () => !!cast || turns.length > 0 || places.size > 0 || outlines.size > 0 || !settled(state)

/** Sizes a canvas to its box at the screen's sharpness, and clears it. */
function fresh(canvas: HTMLCanvasElement, w: number, h: number) {
  const sharp = Math.min(2, devicePixelRatio || 1)
  const [cw, ch] = [Math.round(w * sharp), Math.round(h * sharp)]
  if (canvas.width !== cw || canvas.height !== ch) Object.assign(canvas, { width: cw, height: ch })
  const g = canvas.getContext('2d')
  if (!g) throw new Error('No 2D canvas for the Crew')
  g.setTransform(sharp, 0, 0, sharp, 0, 0)
  g.clearRect(0, 0, w, h)
  return g
}

let styled: Look | null = null // read again when the theme changes: asked on every Frame it has the page work out all its styles
function look(): Look {
  if (styled) return styled
  const css = getComputedStyle(document.documentElement)
  const token = (name: string) => css.getPropertyValue(name).trim()
  return (styled = { colours: MEMBERS.map((m) => token(`--crew-${m}`)), ink: token('--on-crew'), font: `600 11px ${token('--sans')}`, accent: token('--accent'), bright: token('--replay-text'), ring: token('--zone-ring'), dark: parseInt(token('--bg').slice(1, 3), 16) < 128 })
}

const memberOf = (id: CursorId) => CURSORS.find((c) => c.id === id)!.member
const NEAR = 60 // px from its place in the picture: the outline comes
const FIRST = 18 // the first seat's centre in the dock, then one every 16 px (crew.css has the width)
const GAP = 16

/** The outline of a Part comes as its cursor gets there, stays while it is there, and goes with it. */
function outline(goals: World['goals'], seconds: number) {
  for (const { id } of CURSORS) {
    const [c, goal, had] = [crew.body(id), goals[id], outlines.get(id)]
    const there = goal?.frame && c && !c.homing && Math.hypot(c.x - goal.x, c.y - goal.y) < NEAR
    const lift = clamp((had?.lift ?? 0) + seconds * (there ? 8 : -5))
    if (there) outlines.set(id, { frame: goal.frame!, lift })
    else if (had && lift) had.lift = lift
    else outlines.delete(id)
  }
  sent = goals
}

function frame(seconds: number, real = seconds) {
  const started = performance.now()
  const dock = $('crew-dock').getBoundingClientRect()
  const seats = MEMBERS.map((_, i) => ({ x: FIRST + i * GAP, y: dock.height / 2 }))
  const view = { w: innerWidth, h: innerHeight }
  const style = look()
  const goals: World['goals'] = cast ? cast.step(seconds) : {}
  const now = cast ? [] : turns
  const taken: World['goals'] = {}
  for (const t of now) for (const [id, goal] of Object.entries(t.step(seconds, real)) as [CursorId, Goal | null][]) taken[id] ??= goal
  if (!cast) for (const [id, place] of places) if (!taken[id]) goals[id] = typeof place === 'function' ? place() : place
  Object.assign(goals, taken)
  const says: Words = cast ? {} : Object.assign({}, words, ...now.map((t) => t.says()).reverse())
  const dots = fresh($('crew-dots') as HTMLCanvasElement, dock.width, dock.height)
  const tags = tagWidths(dots, style)
  state = step(state, { goals, seats: seats.map((s) => ({ x: s.x + dock.x, y: s.y + dock.y })), pointer, view, pace, still: calm.matches, tags, wide: wordWidths(dots, says, tags, memberOf, style), loads: now.length ? Object.assign({}, ...now.map((t) => t.loads())) : undefined }, seconds)
  if (!cast) flight()
  outline(goals, seconds)
  Object.assign(drawnWords, says)
  drawDock(dots, state, seats, style)
  const layer = $('crew-layer') as HTMLCanvasElement
  layer.hidden = (!cast || !!cast.bare?.()) && !now.length && !outlines.size && !state.rings.length && !state.sparks.length && state.cursors.every((c) => c.docked)
  if (!layer.hidden) {
    const g = fresh(layer, view.w, view.h)
    cast?.paint(g, style)
    for (const t of now) t.paint(g, style)
    for (const [id, { frame, lift }] of outlines) drawFrame(g, frame.box, frame.on, lift, 0, memberOf(id), style)
    drawCursors(g, state, view, tags, style, cast ? {} : drawnWords)
  }
  cast?.draw()
  for (const t of now) t.draw()
  frames++
  scriptMs = performance.now() - started
}

/** The Crew's dock in the header and its cursors over the window (#75). Called once, before a Project opens. */
export function wireCrew() {
  addEventListener('pointermove', (e) => (pointer = { x: e.clientX, y: e.clientY }), { capture: true, passive: true })
  document.documentElement.addEventListener('pointerleave', () => (pointer = null))
  // A theme or a new size: at least one Frame, and more if it needs them
  addEventListener('resize', wake)
  const restyle = () => ((styled = null), wake())
  calm.addEventListener('change', wake)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', restyle)
  new MutationObserver(restyle).observe(document.documentElement, { attributeFilter: ['data-theme', 'style'] })
  new ResizeObserver(wake).observe($('crew-dock'))
  void document.fonts.ready.then(wake)
  // The hidden command tests and shots send cursors with; no menu names it
  Object.assign(window, { kapecutCrew: crew })
}
