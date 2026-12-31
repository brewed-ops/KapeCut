import type { PartEdit } from '../viewer/edits'
import type { Size } from '../viewer/project'
import { boxFor, FITS, MOVES, moveOf, type Box, type Fit, type Move } from './place'

// What the buttons for a clip or a photo (ADR 0031) say it does now, and what a press on one makes of its values. Pure.

/** fit, move: undefined when the user put it somewhere of their own. move null: it stays still. */
export type ClipState = { fit?: Fit; move?: Move | null; turn: number; flip: string }

const BOX = ['x', 'y', 'w', 'h'] as const
const near = (a: unknown, b: unknown): boolean =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.02
  : typeof a === 'object' && a && typeof b === 'object' && b ? JSON.stringify(a) === JSON.stringify(b) : false
const numberOf = (v: unknown, or: number) => (typeof v === 'number' ? v : or)
const boxes = (box: Box, move: Move | null, film: Size) => (move ? moveOf(move, box, film) : box)

/** given: its values with their points over time. blurred: its background shows the soft copy. */
export function clipState(given: PartEdit, blurred: boolean, clip: Size, film: Size): ClipState {
  const [turn, flip] = [numberOf(given.turn, 0), typeof given.flip === 'string' ? given.flip : '']
  for (const fit of FITS) {
    if (fit !== 'fill' && blurred !== (fit === 'blur')) continue
    for (const move of [null, ...MOVES]) {
      const is = boxes(boxFor(fit, clip, film, turn), move, film)
      if (BOX.every((k) => near(given[k], is[k]))) return { fit, move, turn, flip }
    }
  }
  return { turn, flip, ...(BOX.every((k) => typeof given[k] === 'number') && { move: null }) }
}

/** Its values once `next` is picked; the rest stays as it was. One the user placed by hand keeps its place unless a fit is picked. */
export function clipChange(given: PartEdit, blurred: boolean, next: Partial<ClipState>, clip: Size, film: Size): PartEdit {
  const now = clipState(given, blurred, clip, film)
  const turn = next.turn ?? now.turn
  const change: PartEdit = { ...(next.turn !== undefined && { turn }), ...(next.flip !== undefined && { flip: next.flip as '' }) }
  if (next.fit === undefined && next.move === undefined && !(next.turn !== undefined && now.fit)) return change
  const fit = next.fit ?? now.fit
  const move = next.move !== undefined ? next.move : (now.move ?? null)
  const own = BOX.every((k) => typeof given[k] === 'number') ? (Object.fromEntries(BOX.map((k) => [k, given[k]])) as Box) : boxFor('fill', clip, film, turn)
  return { ...change, ...boxes(fit ? boxFor(fit, clip, film, turn) : own, move, film) }
}

/** A quarter turn more, to the right or the left, as degrees from 0 to 270. */
export const turnedBy = (turn: number, by: 90 | -90) => ((Math.round(turn / 90) * 90 + by) % 360 + 360) % 360
/** Mirrored the other way in this direction. */
export const flipped = (flip: string, way: 'x' | 'y') => ['x', 'y'].filter((w) => (w === way) !== flip.includes(w)).join('')
