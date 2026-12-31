// Where a clip carried along the Timeline would land (docs/design/editor-by-hand.md, 4). Times are Project time.

type Row = { start: number; end: number; off?: boolean }

/** The place clip `i` has once it is let go `by` seconds from where it is: past every other whose middle one of its ends went over. */
export function placeOf(rows: readonly Row[], i: number, by: number) {
  const [start, end] = [rows[i].start + by, rows[i].end + by]
  let to = i
  rows.forEach((r, j) => {
    if (r.off || j === i) return // one that is off takes no time, so there is nothing to go past
    const middle = (r.start + r.end) / 2
    if (j > i && end > middle) to = j
    else if (j < i && j < to && start < middle) to = j
  })
  return to
}

/** Where clip `j` goes when `from` goes to `to`: the one carried there, those between one place back. */
export const placeAfter = (from: number, to: number, j: number) => (j === from ? to : j > from && j <= to ? j - 1 : j < from && j >= to ? j + 1 : j)

/** The list with its entry `from` at `to`. */
export function carried<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** The gap the others leave for clip `i` at `to`: when it starts, and how far each of them moves. */
export function gapFor(rows: readonly Row[], i: number, to: number) {
  const long = rows[i].end - rows[i].start
  return {
    start: to > i ? rows[to].end - long : rows[to].start,
    shift: (j: number) => (j > i && j <= to ? -long : j < i && j >= to ? long : 0),
  }
}

/** px the view scrolls in a Frame of the screen with the pointer `x` px into it: from nothing `ZONE` px from a side to STEP at it, faster the nearer. */
const [ZONE, STEP] = [72, 15]
export function edgeScroll(x: number, width: number) {
  const zone = Math.min(ZONE, width / 4)
  const near = (d: number) => Math.min(1, Math.max(0, 1 - d / zone)) * STEP
  return near(width - x) - near(x) || 0
}
