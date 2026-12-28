import { $ } from '../dom'
import { drawCursors, drawDock, tagWidths, type Look } from './draw'
import { createCrew, CURSORS, MEMBERS, settled, step, tap, type CursorId, type Goal, type Pace, type Point, type World } from './motion'

/** A place in window px, or a function asked for it on every Frame, for one that moves. null from it sends the cursor home. */
type Place = Goal | (() => Goal | null)

/** Whoever takes the cursors over for a while (a Replay build, #78). What is sent meanwhile waits until it lets them go. */
export type Cast = {
  /** Every Frame, before the Crew moves: the seconds since the last one, and back where each cursor goes. */
  step(seconds: number): World['goals']
  /** After it moved, under the cursors, on the canvas over the window. */
  paint(g: CanvasRenderingContext2D): void
  /** Last: what it changes in the page. Changed any earlier, the canvases' text would wait for its new styles. */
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
const places = new Map<CursorId, Place>()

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
  },
  setPace(p: Pace) {
    pace = p
  },
  /** Gives every cursor to one caller, on the Crew's own clock; null gives them back. */
  cast(c: Cast | null) {
    cast = c
    wake()
  },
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
  /** What a test reads: Frames drawn so far, the last one's script time, and whether the clock runs. */
  stats: () => ({ frames, scriptMs, running: running !== 0 }),
}

/** Starts the clock, unless it runs or someone else holds it. */
function wake() {
  if (running || held) return
  last = performance.now()
  running = requestAnimationFrame(loop)
}

function loop(now: number) {
  running = 0
  frame(Math.min(0.05, Math.max(0, now - last) / 1000)) // after a stall it carries on, it does not leap
  last = now
  if (needed()) running = requestAnimationFrame(loop)
}

const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** With everyone home, only the dock's breathing is left: not worth a Frame in the background or with reduced motion. */
const needed = () => !!cast || places.size > 0 || !settled(state) || (document.hasFocus() && !calm.matches)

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

function look(): Look {
  const css = getComputedStyle(document.documentElement)
  const token = (name: string) => css.getPropertyValue(name).trim()
  return { colours: MEMBERS.map((m) => token(`--crew-${m}`)), ink: token('--on-crew'), font: `600 11px ${token('--sans')}` }
}

const FIRST = 18 // the first seat's centre in the dock, then one every 16 px (crew.css has the width)
const GAP = 16

function frame(seconds: number) {
  const started = performance.now()
  const dock = $('crew-dock').getBoundingClientRect()
  const seats = MEMBERS.map((_, i) => ({ x: FIRST + i * GAP, y: dock.height / 2 }))
  const view = { w: innerWidth, h: innerHeight }
  const style = look()
  const goals: World['goals'] = cast ? cast.step(seconds) : {}
  if (!cast) for (const [id, place] of places) goals[id] = typeof place === 'function' ? place() : place
  const dots = fresh($('crew-dots') as HTMLCanvasElement, dock.width, dock.height)
  const tags = tagWidths(dots, style)
  state = step(state, { goals, seats: seats.map((s) => ({ x: s.x + dock.x, y: s.y + dock.y })), pointer, view, pace, still: calm.matches, tags }, seconds)
  drawDock(dots, state, seats, style)
  const layer = $('crew-layer') as HTMLCanvasElement
  layer.hidden = !cast && !state.rings.length && !state.sparks.length && state.cursors.every((c) => c.docked)
  if (!layer.hidden) {
    const g = fresh(layer, view.w, view.h)
    cast?.paint(g)
    drawCursors(g, state, view, tags, style)
  }
  cast?.draw()
  frames++
  scriptMs = performance.now() - started
}

/** The Crew's dock in the header and its cursors over the window (#75). Called once, before a Project opens. */
export function wireCrew() {
  addEventListener('pointermove', (e) => (pointer = { x: e.clientX, y: e.clientY }), { capture: true, passive: true })
  document.documentElement.addEventListener('pointerleave', () => (pointer = null))
  // A theme, a new size or the window coming to the front: at least one Frame, and more if it needs them
  for (const type of ['focus', 'resize']) addEventListener(type, wake)
  calm.addEventListener('change', wake)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', wake)
  new MutationObserver(wake).observe(document.documentElement, { attributeFilter: ['data-theme'] })
  new ResizeObserver(wake).observe($('crew-dock'))
  void document.fonts.ready.then(wake)
  // The hidden command tests and shots send cursors with; no menu names it
  Object.assign(window, { kapecutCrew: crew })
}
