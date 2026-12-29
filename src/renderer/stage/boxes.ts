import { snap, type SnapPoint } from '../timeline/snap'
import type { Size } from '../viewer/project'

// Where the boxes of Parts go on the Stage as they are clicked, moved and sized (#103). All of it in Design size pixels.
export type Rect = { x: number; y: number; w: number; h: number }
type Point = { x: number; y: number }
type Axis = 'x' | 'y'
/** What a box caught on: a line over the whole picture at that x or y. */
export type Guide = { axis: Axis; at: number; label: string }
export const CORNERS = ['nw', 'ne', 'se', 'sw'] as const
export type Corner = (typeof CORNERS)[number]

type Room = {
  size: Size
  /** Screen pixels a Design pixel takes: a catch feels the same at any window size. */
  k: number
  /** False: nothing is caught. */
  snap: boolean
  /** The safe zone's free area, as boxes from the top down; none while it does not show. */
  free?: readonly Rect[]
}

const SIDE = { x: 'w', y: 'h' } as const
const LEAST = 8 // px: the smallest a corner makes a box
/** How much of a box has to stay in the picture, so that it can be got hold of again. */
const keepIn = (size: Size) => Math.max(1, Math.min(size.w, size.h) * 0.02)

/** The boxes under a point, the one a click takes first: the smallest, and of two alike the later one. least: a thinner box counts as this thick. */
export function hits(boxes: readonly Rect[], p: Point, least: number): number[] {
  const under = (b: Rect, axis: Axis) => Math.abs(p[axis] - (b[axis] + b[SIDE[axis]] / 2)) <= Math.max(b[SIDE[axis]], least) / 2
  return [...boxes.keys()].filter((i) => under(boxes[i], 'x') && under(boxes[i], 'y')).sort((a, b) => boxes[a].w * boxes[a].h - boxes[b].w * boxes[b].h || b - a)
}

export const around = (boxes: readonly Rect[]): Rect => {
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))]
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y }
}

/** What an edge of `b` can catch on. The zone is as wide as it is at the height of the box: TikTok's gets narrower on the way down. */
function edges(axis: Axis, b: Rect, { size, free = [] }: Room): SnapPoint[] {
  const beside = axis === 'y' ? free : free.filter((r) => b.y < r.y + r.h && b.y + b.h > r.y)
  const [from, to] = [beside.map((r) => r[axis]), beside.map((r) => r[axis] + r[SIDE[axis]])]
  const zone = axis === 'y' ? [Math.min(...from), Math.max(...to)] : [...from, ...to]
  return [
    ...[0, size[SIDE[axis]]].map((time) => ({ time, label: 'Edge', of: '' })),
    ...(beside.length ? [...new Set(zone)].map((time) => ({ time, label: 'Safe zone', of: '' })) : []),
  ]
}

/** The most a move of these can be without one of them leaving the picture. */
function held(boxes: readonly Rect[], axis: Axis, by: number, size: Size) {
  const [side, keep] = [SIDE[axis], keepIn(size)]
  const least = Math.min(0, Math.max(...boxes.map((b) => keep - (b[axis] + b[side]))))
  const most = Math.max(0, Math.min(...boxes.map((b) => size[side] - keep - b[axis])))
  return Math.min(Math.max(by, least), most)
}

/** These boxes moved together, `dx` and `dy` under the pointer: how far they go, and on what they caught. */
export function moved(boxes: readonly Rect[], dx: number, dy: number, room: Room): { dx: number; dy: number; guides: Guide[] } {
  const all = around(boxes)
  const raw = { ...all, x: all.x + dx, y: all.y + dy }
  const guides: Guide[] = []
  const go = (axis: Axis, by: number) => {
    const side = SIDE[axis]
    const free = held(boxes, axis, by, room.size)
    const fits = (more: number) => Math.abs(held(boxes, axis, by + more, room.size) - (by + more)) < 1e-6
    const middle = room.snap && snap([raw[axis] + raw[side] / 2], [{ time: room.size[side] / 2, label: 'Middle', of: '' }], room.k, fits)
    const edge = room.snap && snap([raw[axis], raw[axis] + raw[side]], edges(axis, raw, room), room.k, fits)
    const caught = middle && edge ? (Math.abs(edge.by) < Math.abs(middle.by) ? edge : middle) : middle || edge
    if (!caught) return Math.round(all[axis] + free) - all[axis]
    guides.push({ axis, at: caught.point.time, label: caught.point.label })
    return by + caught.by
  }
  return { dx: go('x', dx), dy: go('y', dy), guides }
}

/** These boxes moved by exactly that much, or as far as they can go. */
export const shifted = (boxes: readonly Rect[], dx: number, dy: number, size: Size) => ({ dx: held(boxes, 'x', dx, size), dy: held(boxes, 'y', dy, size) })

/**
 * A box pulled by one corner, `dx` and `dy` under the pointer; the corner across from it stays. shape: it keeps its
 * proportions. by: how much larger it got, for the size of its words.
 */
export function sized(box: Rect, corner: Corner, dx: number, dy: number, shape: boolean, room: Room): { box: Rect; by: number; guides: Guide[] } {
  const axes = (['x', 'y'] as const).map((axis) => {
    const side = SIDE[axis]
    const way = corner.includes(axis === 'x' ? 'e' : 's') ? 1 : -1
    const still = way === 1 ? box[axis] : box[axis] + box[side]
    // How long the side has to be for the box to stay in the picture; it always may stay as it is.
    const inside = way === 1 ? keepIn(room.size) - still : still - (room.size[side] - keepIn(room.size))
    return { axis, side, way, still, least: Math.min(box[side], Math.max(LEAST, inside)) }
  })
  const pulled = (a: (typeof axes)[number], length: number) => a.still + a.way * length
  const by = { x: dx, y: dy }
  let lengths: number[]
  let guides: Guide[] = []
  const raw = axes.map((a) => box[a.side] + a.way * by[a.axis])
  /** The nearest catch of a side that would be `length` long: the length it then gets. */
  const caughtAt = (a: (typeof axes)[number], length: number) => {
    const caught = room.snap ? snap([pulled(a, length)], edges(a.axis, box, room), room.k, (more) => length + a.way * more >= a.least) : undefined
    return caught && { length: length + a.way * caught.by, far: Math.abs(caught.by), guide: { axis: a.axis, at: caught.point.time, label: caught.point.label } }
  }
  if (!shape) {
    lengths = axes.map((a, i) => {
      const caught = caughtAt(a, raw[i])
      if (caught) guides.push(caught.guide)
      return caught?.length ?? Math.max(a.least, Math.round(raw[i]))
    })
  } else {
    // Along the line through both corners: the pointer's nearest point on it.
    const least = Math.max(...axes.map((a) => a.least / box[a.side]))
    const grown = Math.max(least, 1 + (axes[0].way * dx * box.w + axes[1].way * dy * box.h) / (box.w ** 2 + box.h ** 2))
    const [best] = axes
      .flatMap((a) => {
        const caught = caughtAt(a, box[a.side] * grown)
        return caught && caught.length / box[a.side] >= least ? [{ ...caught, k: caught.length / box[a.side] }] : []
      })
      .sort((a, b) => a.far - b.far)
    if (best) guides = [best.guide]
    const k = best?.k ?? grown
    lengths = axes.map((a) => box[a.side] * k)
    if (!best) lengths = lengths.map(Math.round)
  }
  const [w, h] = lengths
  return { box: { x: axes[0].way === 1 ? box.x : axes[0].still - w, y: axes[1].way === 1 ? box.y : axes[1].still - h, w, h }, by: w / box.w, guides }
}

/** As it is saved: no more than two decimals. */
export const neat = (n: number) => Math.round(n * 100) / 100
