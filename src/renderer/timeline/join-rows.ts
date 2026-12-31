import { JOINS, type Join, type JoinKind, type Side } from '../viewer/strips'

// The joins a user can pick (#107, ADR 0032): the rows of Scene > Join at the cut, the small window over a join, and the tiles of the Effects tab.
type JoinRow = { id: string; label: string; like: Omit<Join, 'length'> }
/** Every kind, by the name the app gives it, in the order of the tiles. */
export const JOIN_NAMES: Record<JoinKind, string> = {
  fade: 'Cross fade', dip: 'Dip to a colour', blur: 'Blur over', flash: 'Flash', push: 'Push', slide: 'Slide over', whip: 'Whip', zoom: 'Zoom through', 'zoom-out': 'Zoom out', spin: 'Spin', flip: 'Flip',
  wipe: 'Wipe', circle: 'Circle', doors: 'Doors', clock: 'Clock', stripes: 'Stripes', page: 'Page turn', paper: 'Torn paper', ink: 'Ink', burn: 'Film burn', glitch: 'Glitch',
}
export const JOIN_KINDS = Object.keys(JOIN_NAMES) as JoinKind[]
export const SIDE_NAMES: Record<Side, string> = { right: 'the right', left: 'the left', top: 'the top', bottom: 'the bottom' }
export const takes = (kind: JoinKind, what: 'side' | 'color') => JOINS[kind].includes(what)
const sided = (kind: 'push' | 'wipe'): JoinRow[] =>
  (Object.keys(SIDE_NAMES) as Side[]).map((side) => ({ id: `${kind}-${side}`, label: `${JOIN_NAMES[kind]} from ${SIDE_NAMES[side]}`, like: { kind, ...(side !== 'right' && { side }) } }))
const OLD: readonly JoinKind[] = ['fade', 'dip', 'push', 'wipe']
/** Those of the menu. A side or a colour that is not here is picked in the small window. */
export const JOIN_ROWS: readonly JoinRow[] = [
  { id: 'fade', label: 'Cross fade', like: { kind: 'fade' } },
  { id: 'dip-black', label: 'Dip to black', like: { kind: 'dip' } },
  { id: 'dip-white', label: 'Dip to white', like: { kind: 'dip', color: '#ffffff' } },
  { id: 'dip', label: 'Dip to a colour...', like: { kind: 'dip' } },
  ...sided('push'),
  ...sided('wipe'),
  ...JOIN_KINDS.filter((kind) => !OLD.includes(kind)).map((kind) => ({ id: kind, label: JOIN_NAMES[kind], like: { kind } })),
]

export const colourOf = (join: Join) => join.color?.toLowerCase() ?? (join.kind === 'flash' ? '#ffffff' : '#000000')
/** The row a join is, of the menu. */
export const rowOf = (join: Join) =>
  join.kind === 'push' || join.kind === 'wipe' ? `${join.kind}-${join.side ?? 'right'}` : join.kind !== 'dip' ? join.kind : ({ '#000000': 'dip-black', '#ffffff': 'dip-white' }[colourOf(join)] ?? 'dip')
/** What a join is called, side and all. */
export const nameOf = (join: Join) => {
  if (join.kind === 'dip') return JOIN_ROWS.find((r) => r.id === rowOf(join) && r.id !== 'dip')?.label ?? JOIN_NAMES.dip
  return JOIN_NAMES[join.kind] + (takes(join.kind, 'side') ? ` from ${SIDE_NAMES[join.side ?? 'right']}` : '')
}
/** A join of this kind, with the length of the one before it, and its side where it takes one too. What the file leaves out is left out. */
export const joinLike = (kind: JoinKind, { length, side }: Pick<Join, 'length' | 'side'>): Join => ({ kind, ...(side && side !== 'right' && takes(kind, 'side') && { side }), length })
/** The same with another side or colour. */
export function withSide({ side: _, ...join }: Join, side: Side): Join {
  return { ...join, ...(side !== 'right' && { side }) }
}
export function withColour({ color: _, ...join }: Join, color: string): Join {
  return color.toLowerCase() === colourOf(join) ? join : { ...join, color }
}
