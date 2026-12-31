import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { BEAT_KINDS } from '../../renderer/viewer/events'
import { secondsOf, soundFile, variantsOf } from './make'

const all = BEAT_KINDS.flatMap((kind) => Array.from({ length: variantsOf(kind) }, (_, i) => [kind, i] as const))
const samples = (file: Buffer) => Float64Array.from({ length: (file.length - 44) / 2 }, (_, i) => file.readInt16LE(44 + 2 * i) / 32768)
/** What is left of a sound under `hz`, four poles, as a part of all its energy. */
const under = (s: Float64Array, hz: number) => {
  let out = s
  for (let n = 0; n < 4; n++) {
    let y = 0
    out = out.map((x) => (y += (1 - Math.exp((-2 * Math.PI * hz) / 48000)) * (x - y)))
  }
  const energy = (a: Float64Array) => a.reduce((sum, x) => sum + x * x, 0)
  return energy(out) / energy(s)
}

describe.each(all)('%s %i', (kind, variant) => {
  const file = soundFile(kind, variant)
  const s = samples(file)
  const peak = s.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
  test('is quiet, has nothing deep, begins softly and ends in silence', () => {
    expect(20 * Math.log10(peak)).toBeLessThan(-10)
    expect(under(s, 60)).toBeLessThan(0.002)
    expect(s.findIndex((x) => Math.abs(x) > 0.5 * peak) / 48).toBeGreaterThan(1.5) // ms
    expect(Math.abs(s.at(-1)!)).toBeLessThan(0.001)
    expect(secondsOf(kind, variant)).toBeCloseTo(s.length / 48000)
  })
})
test('the same bytes every time, on every computer, and no two alike', () => {
  const marks = all.map(([kind, i]) => soundFile(kind, i).toString('latin1'))
  expect(new Set(marks).size).toBe(all.length)
  expect(createHash('sha256').update(marks.join(''), 'latin1').digest('hex')).toMatchInlineSnapshot(`"163de9e8878d8d9921cfa05aef7f4ba8c843912b1c4cb1fe5e16ffd3f19e91cc"`)
})
