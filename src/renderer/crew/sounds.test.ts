import { expect, test } from 'vitest'
import { makeSound, SFX, type Sfx } from './sounds'

// What each Crew sound is like, by its numbers (ADR 0026): how long, how high, where it hits. Ranges come from the measured character
// the sounds were asked to have, not from the code that makes them.
const RATE = 48000
const power = (x: Float32Array, from: number, to: number) => {
  let sum = 0
  const [a, b] = [Math.round(from * RATE), Math.min(x.length, Math.round(to * RATE))]
  for (let i = a; i < b; i++) sum += x[i] ** 2
  return sum
}
/** Power per band, a plain DFT at `f`. */
const at = (x: Float32Array, f: number) => {
  let [re, im] = [0, 0]
  for (let i = 0; i < x.length; i++) (re += x[i] * Math.cos((2 * Math.PI * f * i) / RATE)), (im += x[i] * Math.sin((2 * Math.PI * f * i) / RATE))
  return re * re + im * im
}
/** The middle of its spectrum, in Hz. */
const centre = (x: Float32Array) => {
  let [sum, all] = [0, 0]
  for (let f = 40; f < 9000; f += f < 1000 ? 20 : 60) {
    const p = at(x, f) * (f < 1000 ? 20 : 60)
    sum += f * p
    all += p
  }
  return sum / all
}
/** s until 90 % of it was heard. */
const heard = (x: Float32Array) => {
  const all = power(x, 0, 9)
  let sum = 0
  for (let i = 0; i < x.length; i++) if ((sum += x[i] ** 2) > 0.9 * all) return i / RATE
  return 0
}

test.each<[Sfx, number, number, number]>([
  // Hz of its middle from, to, and s it lasts at most
  ['key', 150, 420, 0.2], ['pop', 600, 950, 0.05], ['jug', 170, 260, 0.2], ['bubble', 300, 650, 0.08], ['click', 1900, 3300, 0.05], ['tick', 3800, 6500, 0.08],
  ['air', 450, 900, 0.3], ['flit', 600, 1000, 0.1], ['chime', 3300, 5500, 0.6], ['splash', 700, 3800, 0.5], ['rise', 3000, 6700, 1.31],
])('%s: its height and length', (sfx, low, high, long) => {
  const x = makeSound(sfx, RATE)
  const middle = centre(x)
  expect(middle).toBeGreaterThan(low)
  expect(middle).toBeLessThan(high)
  expect(heard(x)).toBeLessThan(long)
})

test('a sound that marks a moment is there within a Frame of it, and none ends in a click', () => {
  for (const sfx of ['key', 'pop', 'jug', 'bubble', 'click', 'tick', 'splash', 'low', 'keys'] as const) {
    const x = makeSound(sfx, RATE)
    const most = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0)
    expect(x.findIndex((v) => Math.abs(v) > most * 0.25) / RATE, sfx).toBeLessThan(1 / 60)
  }
  for (const sfx of SFX) expect(Math.abs(makeSound(sfx, RATE).at(-1)!), sfx).toBeLessThan(1e-3)
})

test('nothing booms: next to nothing under 80 Hz', () => {
  for (const sfx of SFX) {
    const x = makeSound(sfx, RATE)
    const [low, all] = [[20, 30, 40, 50, 60, 70], [100, 130, 160, 190, 225, 262, 350, 500, 700, 1000, 2000, 4000, 6000]].map((fs) => Math.max(...fs.map((f) => at(x, f))))
    expect(low, sfx).toBeLessThan(all * 0.12)
  }
})
