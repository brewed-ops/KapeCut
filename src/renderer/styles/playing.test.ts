import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// The Stage's title row and the clock's are written on every picture of a film that plays. A rule that asks :has() of a title row is
// looked up anew each time, with all that stands in it: one cost half as much again as all other styles, and a slow computer
// left out pictures of the film.
it('no rule asks :has() of a title row, which is written on every picture', () => {
  const sheets = readdirSync('src/renderer', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'))
  expect(sheets.length).toBeGreaterThan(20)
  const asks = sheets.flatMap((f) => (readFileSync(join('src/renderer', f), 'utf8').match(/\.titlebar[^\s,{>]*:has\([^{]*/g) ?? []).map((rule) => `${f}: ${rule}`))
  expect(asks).toEqual([])
})
