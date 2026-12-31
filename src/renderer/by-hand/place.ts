import type { Size } from '../viewer/project'

// Where a clip or a photo lies in the film (ADR 0031). Pure: main writes a page with it, and the buttons on the Stage change one by it.

/** fill: nothing of the film is left free, so some of the clip is cut off. fit: all of it is seen. blur: the same, on a soft copy of itself. */
export const FITS = ['fill', 'fit', 'blur'] as const
export type Fit = (typeof FITS)[number]
export type Box = { x: number; y: number; w: number; h: number }

const round = (n: number) => Math.round(n * 100) / 100
/** Whether it lies on its side at this turn, so that its height is what counts across. */
const onSide = (turn: number) => Math.abs(Math.round(turn / 90)) % 2 === 1

/** The box of a clip of this size, in the middle of the film. turn: degrees, as its Part has them; the box is what is turned. */
export function boxFor(fit: Fit, clip: Size, film: Size, turn = 0): Box {
  const seen = onSide(turn) ? { w: clip.h, h: clip.w } : clip
  const by = [film.w / seen.w, film.h / seen.h]
  const k = fit === 'fill' ? Math.max(...by) : Math.min(...by)
  const [w, h] = [clip.w * k, clip.h * k]
  return { x: round((film.w - w) / 2), y: round((film.h - h) / 2), w: round(w), h: round(h) }
}

const MOST_CUT = 0.25 // of a clip: with more than that gone the first look at it is a wrong one
/** How a clip comes in: over the whole film, unless too much of it would be cut off. */
export function fitFor(clip: Size, film: Size): Fit {
  const { w, h } = boxFor('fill', clip, film)
  return (film.w * film.h) / (w * h) >= 1 - MOST_CUT ? 'fill' : 'blur'
}

/** Seconds a photo is shown until the user says otherwise. */
export const PHOTO_SECONDS = 4
/** Seconds its page can show it: the end of its Strip can be pulled out that far. */
export const PHOTO_LENGTH = 600

/** What the user can have a photo do, or a clip: slowly nearer, away, or along. */
export const MOVES = ['in', 'out', 'left', 'right'] as const
export type Move = (typeof MOVES)[number]
const MOVE_SECONDS = 30
const NEARER = 0.02 // of its size, each second
type Points = { points: [number, number, 'even'?][] }

/** A slow move from this box on, as points of its place and size (ADR 0015). As fast in a short photo as in a long one, so it stays right when its end is pulled. */
export function moveOf(move: Move, box: Box, film: Size): Record<keyof Box, Points> {
  const [mx, my] = [box.x + box.w / 2, box.y + box.h / 2]
  const at = (k: number, dx = 0): Box => ({ x: round(mx + dx - (box.w * k) / 2), y: round(my - (box.h * k) / 2), w: round(box.w * k), h: round(box.h * k) })
  const most = 1 + NEARER * MOVE_SECONDS
  const along = film.w * 0.08 // each way, in the first ten seconds; a little larger, so no edge comes in
  const [a, b, seconds] =
    move === 'in' ? [at(1), at(most), MOVE_SECONDS]
    : move === 'out' ? [at(1.2), at(1), 10]
    : [at(1.16, move === 'left' ? along : -along), at(1.16, move === 'left' ? -along : along), 10]
  const to = (name: keyof Box): Points => ({ points: [[0, a[name]], [seconds, b[name]]] })
  return { x: to('x'), y: to('y'), w: to('w'), h: to('h') }
}
