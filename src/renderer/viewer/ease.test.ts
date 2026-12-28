import { describe, expect, it } from 'vitest'
import { EASES } from './ease'
import { PART_EASES } from './parts'

const steps = Array.from({ length: 101 }, (_, i) => i / 100)

describe('the easings a Part can name (SKILL.md, Parts)', () => {
  it('has a curve for every name, from the start to the resting place', () => {
    expect(Object.keys(EASES).sort()).toEqual([...PART_EASES].sort())
    for (const ease of Object.values(EASES)) {
      expect(ease(0)).toBe(0)
      expect(Math.abs(ease(1) - 1)).toBeLessThan(0.01)
    }
  })

  it('pop shoots past its place, spring does so more softly, settle and calm never do', () => {
    const top = (name: keyof typeof EASES) => Math.max(...steps.map(EASES[name]))
    expect(top('pop')).toBeGreaterThan(top('spring'))
    expect(top('spring')).toBeGreaterThan(1.05)
    for (const name of ['settle', 'calm'] as const) {
      expect(top(name)).toBeLessThanOrEqual(1)
      for (const p of steps.slice(1)) expect(EASES[name](p)).toBeGreaterThanOrEqual(EASES[name](p - 0.01))
    }
    expect(EASES.settle(0.3)).toBeGreaterThan(EASES.calm(0.3)) // settle arrives fast
  })
})
