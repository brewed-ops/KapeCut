import type { Join, Side } from '../viewer/strips'

// The joins a user can pick (#107), as the rows of Scene > Join at the cut and of the small window over a join.
export type JoinRow = { id: string; label: string; like: Omit<Join, 'length'> }
const FROM: readonly [Side, string][] = [['right', 'the right'], ['left', 'the left'], ['top', 'the top'], ['bottom', 'the bottom']]
const sided = (kind: 'push' | 'wipe', word: string): JoinRow[] =>
  FROM.map(([side, from]) => ({ id: `${kind}-${side}`, label: `${word} from ${from}`, like: { kind, ...(side !== 'right' && { side }) } }))
const DIP: JoinRow = { id: 'dip', label: 'Dip to a colour', like: { kind: 'dip' } }
/** Those of the menu. The colour of a dip that is neither black nor white is picked in the small window. */
export const JOIN_ROWS: readonly JoinRow[] = [
  { id: 'fade', label: 'Cross fade', like: { kind: 'fade' } },
  { ...DIP, id: 'dip-black', label: 'Dip to black' },
  { id: 'dip-white', label: 'Dip to white', like: { kind: 'dip', color: '#ffffff' } },
  { ...DIP, label: 'Dip to a colour...' },
  ...sided('push', 'Push'),
  ...sided('wipe', 'Wipe'),
]
/** Those of the small window, which has the colour beside them. */
export const POP_ROWS: readonly JoinRow[] = JOIN_ROWS.filter((r) => !r.id.startsWith('dip-')).map((r) => (r.id === 'dip' ? DIP : r))

export const colourOf = (join: Join) => join.color?.toLowerCase() ?? '#000000'
/** The row a join is, of the menu. */
export function rowOf(join: Join): JoinRow {
  const id = join.kind === 'fade' ? 'fade' : join.kind !== 'dip' ? `${join.kind}-${join.side ?? 'right'}` : colourOf(join) === '#000000' ? 'dip-black' : colourOf(join) === '#ffffff' ? 'dip-white' : 'dip'
  const row = JOIN_ROWS.find((r) => r.id === id)!
  return id === 'dip' ? DIP : row
}
