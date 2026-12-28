/** A time in the film an edge can catch on. label: what it is, for the user. of: what it belongs to ('marker 2'), so a drag can leave out its own. */
export type SnapPoint = { time: number; label: string; of: string }
/** Edge `edge` caught on `point`: move what is dragged by `by` seconds more. */
export type Catch = { point: SnapPoint; edge: number; by: number }

/** How near, in screen px, an edge has to be. In px and not seconds, so it feels the same at any zoom. */
export const PULL = 8
const SAME = 1e-3 // px: nearer than this to each other, two points are one place, and the first in the list names it

/**
 * Where something dragged catches: `edges` are the Project times its edges are at under the pointer, `pps` the px a second
 * takes on screen. The nearest pair of edge and point wins. fits: false for a move by that many seconds that cannot be (a
 * sound before the film starts, a Strip under one Frame).
 */
export function snap(edges: readonly number[], points: readonly SnapPoint[], pps: number, fits: (by: number) => boolean = () => true): Catch | undefined {
  let best: Catch | undefined
  let nearest = PULL + SAME
  for (const point of points)
    edges.forEach((time, edge) => {
      const by = point.time - time
      const far = Math.abs(by) * pps
      if (far < nearest - SAME && fits(by)) [best, nearest] = [{ point, edge, by }, far]
    })
  return best
}
