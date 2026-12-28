import type { PartEase } from './parts'

/**
 * How a Part with each easing comes in: p from 0 to 1 is how far through it is, the result how far it has come (0 at the
 * start, 1 at its place, over 1 past it). The shapes are the ones SKILL.md describes to the Agent.
 */
export const EASES: Record<PartEase, (p: number) => number> = {
  spring: (p) => 1 - Math.exp(-6 * p) * Math.cos(8 * p),
  pop: (p) => 1 - Math.exp(-7 * p) * Math.cos(11 * p),
  settle: (p) => 1 - Math.exp(-6.5 * p) * (1 + 3 * p),
  calm: (p) => 1 - (1 - p) ** 3,
}
