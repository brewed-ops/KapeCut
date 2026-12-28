const TABLE = 4_000_000 // cells: a rewrite of 2000 lines by 2000, a few milliseconds

/** The lines of `after` (from 0) that a save changed or added. A removed line leaves nothing to mark. */
export function changedLines(before: string[], after: string[]): Set<number> {
  let top = 0
  while (top < before.length && top < after.length && before[top] === after[top]) top++
  let [b, a] = [before.length, after.length]
  while (b > top && a > top && before[b - 1] === after[a - 1]) (b--, a--)
  const [rows, cols] = [b - top, a - top]
  const changed = new Set<number>()
  // shortcut: past the cap a line counts as changed only when the old file has it nowhere, so a moved line goes unmarked.
  if (rows * cols > TABLE) {
    const had = new Set(before.slice(top, b))
    for (let i = top; i < a; i++) if (!had.has(after[i])) changed.add(i)
    return changed
  }
  // The longest run of lines both share, in order; what is not in it changed. same[r][c]: its length from there on.
  const wide = cols + 1
  const same = new Uint32Array((rows + 1) * wide)
  for (let r = rows - 1; r >= 0; r--)
    for (let c = cols - 1; c >= 0; c--)
      same[r * wide + c] = before[top + r] === after[top + c] ? same[(r + 1) * wide + c + 1] + 1 : Math.max(same[(r + 1) * wide + c], same[r * wide + c + 1])
  for (let r = 0, c = 0; c < cols; ) {
    if (r < rows && before[top + r] === after[top + c]) (r++, c++)
    else if (r < rows && same[(r + 1) * wide + c] >= same[r * wide + c + 1]) r++
    else changed.add(top + c++)
  }
  return changed
}
