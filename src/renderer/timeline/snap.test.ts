import { describe, expect, it } from 'vitest'
import { snap, type SnapPoint } from './snap'

const at = (time: number, label = 'Cut', of = 'cut'): SnapPoint => ({ time, label, kind: 'cut', of })

describe('snap', () => {
  it('moves an edge onto a point within 8 px, and leaves it alone past that', () => {
    expect(snap([2.07], [at(2)], 100)).toMatchObject({ point: { time: 2 }, edge: 0 })
    expect(snap([2.07], [at(2)], 100)!.by).toBeCloseTo(-0.07, 9)
    expect(snap([1.93], [at(2)], 100)!.by).toBeCloseTo(0.07, 9)
    expect(snap([2.09], [at(2)], 100)).toBeUndefined()
    expect(snap([2], [], 100)).toBeUndefined()
  })

  it.each([5, 40, 100, 1200])('feels the same at %i px a second: 7 px catches, 9 px does not', (pps) => {
    expect(snap([3 + 7 / pps], [at(3)], pps)).toBeDefined()
    expect(snap([3 - 7 / pps], [at(3)], pps)).toBeDefined()
    expect(snap([3 + 9 / pps], [at(3)], pps)).toBeUndefined()
    expect(snap([3 - 9 / pps], [at(3)], pps)).toBeUndefined()
  })

  it('takes the edge and the point that are nearest, whichever edge that is', () => {
    const points = [at(1), at(4.02, 'drop', 'marker 0')]
    expect(snap([1.05, 4.05], points, 100)).toMatchObject({ edge: 1, point: { label: 'drop' } })
    expect(snap([1.01, 4.09], points, 100)).toMatchObject({ edge: 0, point: { time: 1 } })
  })

  it('of points at one time it names the first of the list, whatever the rounding', () => {
    expect(snap([0.31], [at(0.3, 'Playhead', 'playhead'), at(0.1 + 0.2)], 100)!.point.label).toBe('Playhead')
    expect(snap([0.29], [at(0.3, 'Playhead', 'playhead'), at(0.1 + 0.2 - 1e-12)], 100)!.point.label).toBe('Playhead')
  })

  it('passes over a point the caller cannot go to, and takes the next', () => {
    const points = [at(0), at(0.05, 'Beat: hit', 'beat')]
    expect(snap([0.01], points, 100, (by) => 0.01 + by > 0)).toMatchObject({ point: { label: 'Beat: hit' } })
    expect(snap([0.01], points, 100, () => false)).toBeUndefined()
  })
})
