import { fit, type Curve } from './curves.ts'
import type { View } from './frames.ts'

export const CELL = 9 // changes are looked for in squares of this many pixels
const GAP = 3 // a move may hold still this many Frames (one drawn at 8 to 15 pictures a second) and is still one move

/**
 * One thing that moves, comes or goes. start and long in Frames, of its whole curve: an ease-out looks done well before.
 * first and last: the Frames in which it is seen to change; drawn: in how many of them. box and by: in the video's pixels.
 * way 'changes' and curve null: over moving footage, or longer than KapeCut can look at in one go.
 */
export type Move = {
  first: number
  last: number
  drawn: number
  way: 'in' | 'out' | 'moves' | 'changes'
  how: string
  box: { x: number; y: number; w: number; h: number }
  start: number
  long: number
  curve: Curve | 'none' | null
  off: number
  by: { x?: number; y?: number; w?: number; h?: number }
  progress: { frame: number; at: number }[]
}

export type Color = { rgb: number[]; share: number }
const bins = new Float64Array(4096 * 4)

/** The colours that fill a picture, most first. Near ones count as one. */
export function mainColors(px: Uint8Array, max = 6): Color[] {
  bins.fill(0)
  for (let i = 0; i < px.length; i += 3) {
    const at = (((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4)) * 4
    bins[at]++
    bins[at + 1] += px[i]
    bins[at + 2] += px[i + 1]
    bins[at + 3] += px[i + 2]
  }
  const full: number[] = []
  for (let at = 0; at < bins.length; at += 4) if (bins[at]) full.push(at)
  const out: Color[] = []
  for (const at of full.sort((a, b) => bins[b] - bins[a])) {
    const n = bins[at]
    const rgb = [bins[at + 1] / n, bins[at + 2] / n, bins[at + 3] / n]
    const near = out.find((c) => Math.abs(c.rgb[0] - rgb[0]) < 24 && Math.abs(c.rgb[1] - rgb[1]) < 24 && Math.abs(c.rgb[2] - rgb[2]) < 24)
    if (near) near.share += (n * 3) / px.length
    else if (out.length < 24) out.push({ rgb, share: (n * 3) / px.length })
  }
  return out.sort((a, b) => b.share - a.share).filter((c) => c.share >= 0.004).slice(0, max)
}

/** How much a Frame differs from the one before, and in which cells. mostly: over half of the picture. replaced: that, or half of the things on it. level: how much the colour of each cell changed, up to 255. */
export type Change = { diff: number; share: number; replaced: boolean; mostly: boolean; active: number[]; sharp: Set<number>; level: Uint8Array }

export const grid = ({ w, h }: View) => ({ cols: Math.ceil(w / CELL), rows: Math.ceil(h / CELL) })

/** ground: the main colour of the Frame before. */
export function changeOf(px: Uint8Array, prev: Uint8Array, view: View, ground: number[]): Change {
  const { w, h } = view
  const { cols, rows } = grid(view)
  const n = cols * rows
  const [red, green, blue, strong] = [new Int32Array(n), new Int32Array(n), new Int32Array(n), new Uint16Array(n)]
  const [g0, g1, g2] = ground
  let things = 0
  let gone = 0
  let changed = 0
  for (let y = 0, i = 0; y < h; y++) {
    const row = Math.floor(y / CELL) * cols
    for (let x = 0; x < w; x++, i += 3) {
      const cell = row + ((x / CELL) | 0)
      const dr = px[i] - prev[i]
      const dg = px[i + 1] - prev[i + 1]
      const db = px[i + 2] - prev[i + 2]
      const d = Math.max(dr < 0 ? -dr : dr, dg < 0 ? -dg : dg, db < 0 ? -db : db)
      red[cell] += dr
      green[cell] += dg
      blue[cell] += db
      if (d > 16) strong[cell]++
      if (d > 24) changed++
      if (Math.abs(prev[i] - g0) > 24 || Math.abs(prev[i + 1] - g1) > 24 || Math.abs(prev[i + 2] - g2) > 24) {
        things++
        if (d > 24) gone++
      }
    }
  }
  const out: Change = { diff: 0, share: 0, mostly: changed > w * h * 0.5, replaced: changed > w * h * 0.5 || (things > w * h * 0.003 && gone >= things / 2 && changed > w * h * 0.012), active: [], sharp: new Set(), level: new Uint8Array(n) }
  for (let c = 0; c < n; c++) {
    // The sum over a cell, not pixel by pixel: film grain cancels out.
    const sum = Math.max(Math.abs(red[c]), Math.abs(green[c]), Math.abs(blue[c]))
    out.diff += sum
    out.level[c] = Math.min(255, sum / (CELL * CELL))
    if (strong[c] >= 3 || sum > CELL * CELL * 1.2) out.active.push(c)
    if (strong[c] >= 3) out.sharp.add(c)
  }
  out.diff /= w * h
  out.share = out.active.length / n
  return out
}

/** at: how many of its cells change in each Frame. loud: the Frames with a clear change. */
type Group = { cells: Set<number>; at: Map<number, number>; loud: Set<number>; sharp: boolean; calm: boolean; last: number; into?: Group }
type Spot = { f: number; mass: number; peak: number; x: number; y: number; w: number; h: number }

/**
 * Finds what moves while the Frames come: cells that touch and change in Frames that follow each other are one move. It works `lag`
 * Frames behind, so it knows the cuts and whether the whole picture is in motion, and holds the last `keep` Frames to look back at.
 */
export class Things {
  readonly moves: Move[] = []
  readonly lag: number
  private readonly view: View
  private readonly keep: number
  private readonly held: Buffer[] = []
  private readonly changes: (Change | undefined)[] = []
  private readonly cols: number
  private readonly rows: number
  private readonly lastIn: ({ f: number; group: Group } | null)[]
  private groups: Group[] = []
  private from = 0 // of the scene
  private seen = 0
  private done = 1
  private progress: boolean

  constructor(view: View, o: { lag: number; keep: number; progress: boolean }) {
    this.view = view
    this.lag = o.lag
    this.keep = Math.max(o.keep, 3 * o.lag)
    this.progress = o.progress
    ;({ cols: this.cols, rows: this.rows } = grid(view))
    this.lastIn = new Array(this.cols * this.rows).fill(null)
  }

  /** The Frame before the one to come. */
  before = () => (this.seen ? this.held[(this.seen - 1) % this.keep] : null)

  /** Takes the next Frame. isCut must know every Frame up to lag before it. */
  next(px: Uint8Array, change: Change | null, isCut: (f: number) => boolean) {
    const slot = this.seen % this.keep
    ;(this.held[slot] ??= Buffer.allocUnsafe(px.length)).set(px)
    this.changes.push(change ?? undefined)
    this.seen++
    if (this.seen - 1 - this.lag >= this.done) this.settle(this.done++, isCut)
  }

  /** No more Frames. */
  end(isCut: (f: number) => boolean) {
    while (this.done < this.seen) this.settle(this.done++, isCut)
    this.finish(Infinity)
    this.moves.sort((a, b) => a.first - b.first || a.box.y - b.box.y || a.box.x - b.box.x)
  }

  /** Whether most of the picture is in motion around f, for longer than a move takes: footage, not a drawing. */
  private restless(f: number, isCut: (f: number) => boolean): number[] | null {
    let [lo, hi] = [f, f]
    while (lo > Math.max(1, f - this.lag) && !isCut(lo) && this.changes[lo - 1]) lo--
    while (hi + 1 < this.seen && hi + 1 <= f + this.lag && !isCut(hi + 1)) hi++
    if (isCut(lo)) lo++
    if (hi - lo < 0.7 * this.lag) return null
    let busy = 0
    for (let k = lo; k <= hi; k++) if (this.changes[k]!.share > 0.12) busy++
    if (busy < 0.75 * (hi - lo + 1)) return null
    const step = Math.max(1, Math.floor((hi - lo) / 12))
    const out: number[] = []
    for (let k = lo; k <= hi; k += step) out.push(k)
    return out
  }

  private settle(f: number, isCut: (f: number) => boolean) {
    const change = this.changes[f]!
    if (isCut(f)) {
      this.finish(Infinity, f)
      this.from = f
      this.lastIn.fill(null)
    } else {
      const around = change.active.length ? this.restless(f, isCut) : null
      let { active } = change
      if (around) {
        // Where all is in motion, only what changes far more than that place does otherwise is an event.
        const some: number[] = []
        active = active.filter((c) => {
          const level = change.level[c]
          if (level < 25) return false
          some.length = 0
          for (const k of around) if (k !== f) some.push(this.changes[k]!.level[c])
          some.sort((a, b) => a - b)
          return level > 3 * some[Math.floor(some.length * 0.7)] + 12
        })
      }
      this.join(f, active, change.sharp, !around)
      this.finish(f)
    }
    if (f > this.lag) this.changes[f - this.lag - 1] = undefined
  }

  private join(f: number, active: number[], sharp: Set<number>, calm: boolean) {
    const { cols, rows, lastIn } = this
    for (const c of active) {
      let mine: Group | null = null
      const [x, y] = [c % cols, Math.floor(c / cols)]
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy]
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
          const at = lastIn[ny * cols + nx]
          if (!at || f - at.f > GAP + 1) continue
          let g = at.group
          while (g.into) g = g.into
          if (!mine) mine = g
          else if (mine !== g) {
            for (const cell of g.cells) mine.cells.add(cell)
            for (const [k, n] of g.at) mine.at.set(k, (mine.at.get(k) ?? 0) + n)
            for (const k of g.loud) mine.loud.add(k)
            mine.sharp ||= g.sharp
            mine.calm &&= g.calm
            g.into = mine
          }
        }
      if (!mine) this.groups.push((mine = { cells: new Set(), at: new Map(), loud: new Set(), sharp: false, calm: true, last: f }))
      mine.cells.add(c)
      mine.at.set(f, (mine.at.get(f) ?? 0) + 1)
      if (sharp.has(c)) {
        mine.sharp = true
        mine.loud.add(f)
      }
      mine.calm &&= calm
      mine.last = f
      lastIn[c] = { f, group: mine }
    }
  }

  /** Tells the moves that are over by Frame f. next: the Frame the next scene starts at. */
  private finish(f: number, next = this.seen) {
    const over = (g: Group) => f - g.last > GAP + 1
    for (const g of this.groups) {
      if (g.into || !over(g)) continue
      // Over footage only what is there at once, or nearly, stands out from people and things that move.
      // Compression makes flat areas flicker by a few levels: that is short and faint, or a speck.
      if (!g.calm) {
        const large = [...g.at].filter(([, n]) => n > this.cols * this.rows * 0.015).map(([k]) => k)
        if (!large.length || Math.max(...large) - Math.min(...large) > 6) continue
        g.loud = new Set(large)
        g.at = new Map(large.map((k) => [k, 1]))
      } else if (!(g.sharp ? g.at.size > 1 || g.cells.size > 3 : g.at.size > 5)) continue
      this.moves.push(this.tell(g, next))
    }
    this.groups = this.groups.filter((g) => !g.into && !over(g))
  }

  private tell(g: Group, next: number): Move {
    const { w, h, scale, box } = this.view
    // From the first clear change to the last, and the faint ones that lead up to it without a gap: the rest is compression.
    const at = [...(g.loud.size ? g.loud : g.at.keys())].sort((a, b) => a - b)
    let [first, last] = [at[0], at.at(-1)!]
    while (g.at.has(first - 1)) first--
    while (g.at.has(last + 1)) last++
    for (const f of g.at.keys()) if (f < first || f > last) g.at.delete(f)
    const cells = [...g.cells]
    const xs = cells.map((c) => c % this.cols)
    const ys = cells.map((c) => Math.floor(c / this.cols))
    const least = (all: number[]) => all.reduce((a, b) => Math.min(a, b))
    const most = (all: number[]) => all.reduce((a, b) => Math.max(a, b), -Infinity)
    const px = (n: number) => Math.round(n / scale)
    const round = (n: number, d = 100) => Math.round(n * d) / d
    const [x, y] = [least(xs) * CELL, least(ys) * CELL]
    const place = { x: px(x) + (box?.[0] ?? 0), y: px(y) + (box?.[1] ?? 0), w: px(Math.min(w, (most(xs) + 1) * CELL) - x), h: px(Math.min(h, (most(ys) + 1) * CELL) - y) }
    const out = { first, last, drawn: g.at.size, box: place }
    const window = [Math.max(this.from, first - 4), Math.min(next - 1, last + 4, this.seen - 1)]
    const unknown = { ...out, way: 'changes' as const, how: last - first < 2 ? 'at once' : 'in motion', start: first - 1, long: last - first + 1, curve: null, off: 1, by: {}, progress: [] }
    if (!g.calm || window[0] <= this.seen - 1 - this.keep) return unknown

    // The pixels of its cells, in the Frame before it, the one after it, and each between.
    const places: number[] = []
    for (const c of cells)
      for (let py = Math.floor(c / this.cols) * CELL; py < Math.min(h, (Math.floor(c / this.cols) + 1) * CELL); py++)
        for (let p = (c % this.cols) * CELL; p < Math.min(w, ((c % this.cols) + 1) * CELL); p++) places.push(py * w + p)
    const crop = (f: number) => {
      const from = this.held[f % this.keep]
      const some = new Uint8Array(places.length * 3)
      for (let i = 0; i < places.length; i++) for (let k = 0; k < 3; k++) some[3 * i + k] = from[3 * places[i] + k]
      return some
    }
    const [before, later] = [crop(first - 1), crop(last)]
    const flat = mainColors(before, 1)[0].rgb
    const [a, b] = [1 - mainColors(before, 1)[0].share, 1 - mainColors(later, 1)[0].share]
    const way = a < b / 3 ? ('in' as const) : b < a / 3 ? ('out' as const) : ('moves' as const)
    if (first === last) return { ...out, way, how: 'at once', start: first - 1, long: 1, curve: 'none', off: 0, by: {}, progress: [] }
    // What it is seen against: the emptier of the two pictures, or for a thing in both, their main colour.
    const against = way === 'in' ? before : way === 'out' ? later : null
    const [f0, f1, f2] = flat.map(Math.floor)
    const spots: Spot[] = []
    const seen: number[] = []
    for (let f = window[0]; f <= window[1]; f++) {
      const now = this.held[f % this.keep]
      let [mass, mx, my, peak] = [0, 0, 0, 0]
      seen.length = 0
      for (let i = 0; i < places.length; i++) {
        const p = places[i] * 3
        const v = Math.max(Math.abs(now[p] - (against ? against[3 * i] : f0)), Math.abs(now[p + 1] - (against ? against[3 * i + 1] : f1)), Math.abs(now[p + 2] - (against ? against[3 * i + 2] : f2)))
        if (v <= 5) continue
        const [sx, sy] = [places[i] % w, Math.floor(places[i] / w)]
        mass += v
        mx += v * sx
        my += v * sy
        if (v > peak) peak = v
        seen.push(sx, sy, v)
      }
      if (!mass) {
        spots.push({ f, mass: 0, peak: 0, x: 0, y: 0, w: 0, h: 0 })
        continue
      }
      mx /= mass
      my /= mass
      let [vx, vy] = [0, 0]
      for (let k = 0; k < seen.length; k += 3) {
        vx += seen[k + 2] * (seen[k] - mx) ** 2
        vy += seen[k + 2] * (seen[k + 1] - my) ** 2
      }
      spots.push({ f, mass, peak, x: mx, y: my, w: Math.sqrt((12 * vx) / mass), h: Math.sqrt((12 * vy) / mass) })
    }

    const heaviest = most(spots.map((p) => p.mass))
    const full = most(spots.map((p) => p.peak))
    const shown = spots.filter((p) => p.mass > heaviest * 0.01)
    const range = (key: 'x' | 'y' | 'w' | 'h') => most(shown.map((p) => p[key])) - least(shown.map((p) => p[key]))
    const [key, travel] = shown.length ? (['w', 'h', 'x', 'y'] as const).map((k) => [k, range(k)] as const).sort((p, q) => q[1] - p[1])[0] : (['w', 0] as const)
    // Under 1.5 pixels of travel the thing stands still: what changes is how much of it shows.
    const still = travel < 1.5
    // A Frame that repeats the one before it (drawn in steps, or dropped by a phone) says nothing about the curve.
    const fresh = (p: Spot) => p.f < first || p.f > last || g.at.has(p.f)
    const points = still ? spots.filter(fresh).map((p) => ({ f: p.f, v: heaviest ? p.mass / heaviest : 0, weight: 1 })) : shown.filter(fresh).map((p) => ({ f: p.f, v: p[key], weight: p.mass / heaviest }))
    const best = points.length ? fit(points, first, last) : null
    const faint = least(spots.filter((p) => p.f >= first && p.f <= last).map((p) => p.peak)) < full * 0.7
    return {
      ...out,
      way,
      how: still ? 'fades' : [key === 'w' || key === 'h' ? 'grows or shrinks' : 'slides', way !== 'moves' && faint ? 'and fades' : ''].filter(Boolean).join(' '),
      start: round(best?.start ?? first - 1),
      long: round(best?.long ?? last - first + 1),
      curve: best?.curve ?? 'none',
      off: round(best?.off ?? 0, 1000),
      by: still || !best ? {} : { [key]: px(best.b) },
      progress: best && this.progress ? points.filter((p) => p.f >= first - 1 && p.f <= last).map((p) => ({ frame: p.f, at: round((p.v - best.a) / best.b) })) : [],
    }
  }
}
