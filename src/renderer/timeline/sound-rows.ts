type Laid = { voice: boolean; pieces: readonly { start: number; end: number }[] }

const EPS = 1e-6

/**
 * The row each sound is drawn in, counted from 0, -1 for a voice the film does not show. The voices of clips (ADR 0017) that are never heard
 * at the same time share one, so ten clips one after the other are one row; any other sound has its own.
 */
export function soundRows(sounds: readonly Laid[]): number[] {
  const rows: { voice: boolean; pieces: { start: number; end: number }[] }[] = []
  return sounds.map(({ voice, pieces }) => {
    if (voice && !pieces.length) return -1
    const apart = (row: (typeof rows)[number]) => row.voice && row.pieces.every((a) => pieces.every((b) => a.end <= b.start + EPS || b.end <= a.start + EPS))
    const at = voice ? rows.findIndex(apart) : -1
    if (at < 0) return rows.push({ voice, pieces: [...pieces] }) - 1
    rows[at].pieces.push(...pieces)
    return at
  })
}
