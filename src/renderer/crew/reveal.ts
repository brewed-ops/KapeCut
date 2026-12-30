/**
 * Which rows of the Timeline a hand may work in (ADR 0022): those one can see. A film of many Parts has more rows than the panel is high, so the hands work
 * group by group: what is in view first, then the Timeline scrolls once to the next. Pure: show.ts asks, show-ui.ts and unsaved-ui.ts scroll.
 */
export type Span = { t: number; b: number }

/** The whole row is in view, but for a hair. */
export const inView = (row: Span, view: Span) => row.t >= view.t - 2 && row.b <= view.b + 2

const ROOM = 12 // px left free beside the group, for the tags

/** How far to scroll, down or up, so the first of these rows is in view, and as many of the others, in their order, as fit with it. As little as does it. */
export function scrollFor(rows: readonly Span[], view: Span): number {
  if (!rows.length) return 0
  const high = view.b - view.t
  let { t, b } = rows[0]
  for (const row of rows.slice(1)) {
    const [top, bottom] = [Math.min(t, row.t), Math.max(b, row.b)]
    if (bottom - top + 2 * ROOM <= high) [t, b] = [top, bottom]
  }
  const room = Math.max(0, Math.min(ROOM, (high - (b - t)) / 2))
  if (t - room < view.t) return t - room - view.t
  return Math.max(0, b + room - view.b)
}
