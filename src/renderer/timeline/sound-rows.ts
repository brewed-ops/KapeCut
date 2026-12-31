/** shares: what it may share a row with, others of that kind; absent: nothing. */
type Laid = { shares?: 'voice' | 'soft'; pieces: readonly { start: number; end: number }[] }

const EPS = 1e-6

/**
 * The row each sound is drawn in, counted from 0, -1 for a voice the film does not show. The voices of clips (ADR 0017) that are never heard
 * at the same time share one, and so do KapeCut's soft sounds (ADR 0039), so ten clips one after the other are one row; any other sound has its own.
 */
export function soundRows(sounds: readonly Laid[]): number[] {
  const rows: { shares?: Laid['shares']; pieces: { start: number; end: number }[] }[] = []
  return sounds.map(({ shares, pieces }) => {
    if (shares && !pieces.length) return -1
    const apart = (row: (typeof rows)[number]) => row.shares === shares && row.pieces.every((a) => pieces.every((b) => a.end <= b.start + EPS || b.end <= a.start + EPS))
    const at = shares ? rows.findIndex(apart) : -1
    if (at < 0) return rows.push({ shares, pieces: [...pieces] }) - 1
    rows[at].pieces.push(...pieces)
    return at
  })
}
