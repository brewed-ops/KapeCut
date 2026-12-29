import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { box, closer, film, person, photo, plain, shoot, W, type At } from './made-films'
import { measure } from './measure'

// Every number checked here is known, as the films are painted from numbers. Written as H.264 with grain, as real ones are.
const dir = mkdtempSync(join(tmpdir(), 'kapecut-camera-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
let made = 0
const never = new AbortController().signal

const LONG = { timeout: 180_000 }
const [ground, skin] = [photo(3), photo(20, 170, 420)]
const ease = (t: number) => ((x) => x * x * (3 - 2 * x))(Math.min(1, Math.max(0, t)))
const hand = (f: number): At => ({ x: 0.006 * Math.sin(f / 2.8) + 0.003 * Math.sin(f / 1.2), y: 0.004 * Math.sin(f / 2.1 + 1) + 0.002 * Math.sin(f / 0.9), turn: 0.3 * Math.sin(f / 3.7) })

/** The camera of a film of one shot. */
const cameraOf = async (frames: number, draw: (f: number) => Float32Array, crf?: number) => {
  const m = await measure({ file: await film(join(dir, `${++made}.mp4`), frames, draw, { crf }) }, { stop: never })
  expect(m.cuts).toEqual([])
  return m.scenes[0].camera
}

test('a still camera is still, also with a large person or thing that moves in front of it', LONG, async () => {
  const still = { state: 'still', moves: [], shake: null }
  expect(await cameraOf(60, () => shoot(ground, {}))).toMatchObject(still)
  expect(await cameraOf(110, (f) => person(shoot(ground, {}), f, skin))).toMatchObject(still)
  // Half of the picture, all of it going one way, from one side to the other.
  expect(await cameraOf(90, (f) => box(shoot(ground, {}), [W * (-0.8 + (1.9 * f) / 90), 60, 170, 420], skin))).toMatchObject(still)
})

test.each([
  { name: 'a slow push in', frames: 120, at: (f: number) => ({ zoom: 1 + (0.05 * f) / 120 }), kind: 'zoom', way: 'in', size: 1.05, within: 0.005, start: 0, long: 119, curve: 'linear' },
  { name: 'a pan that eases', frames: 100, at: (f: number) => ({ x: -0.2 + 0.4 * ease((f - 20) / 50) }), kind: 'pan', way: 'right', size: 0.4, within: 0.01, start: 20, long: 50, curve: 'in-out-2' },
  { name: 'a tilt', frames: 80, at: (f: number) => ({ y: 0.12 - (0.24 * f) / 80 }), kind: 'tilt', way: 'up', size: 0.237, within: 0.01, start: 0, long: 79, curve: 'linear' },
  { name: 'a turn', frames: 80, at: (f: number) => ({ turn: (6 * f) / 80 }), kind: 'turn', way: 'clockwise', size: 5.925, within: 0.2, start: 0, long: 79, curve: 'linear' },
])('$name: kind, way, size, time and curve', LONG, async ({ frames, at, ...known }) => {
  const { state, moves, shake } = await cameraOf(frames, (f) => shoot(ground, at(f)))
  expect(state).toBe('moves')
  expect(shake).toBe(null)
  expect(moves).toHaveLength(1)
  expect(moves[0]).toMatchObject({ kind: known.kind, way: known.way, curve: known.curve, whip: false })
  expect(Math.abs(moves[0].size - known.size)).toBeLessThanOrEqual(known.within)
  expect(Math.abs(moves[0].start - known.start)).toBeLessThanOrEqual(4)
  expect(Math.abs(moves[0].long - known.long)).toBeLessThanOrEqual(8)
})

// Other pictures too: with one, how it is written (the ffmpeg of this computer) decides which of its Frames can be followed.
test.each([[3, 23], [3, 18], [7, 23], [11, 27]])('a whip pan of 8 Frames, smeared as a real one (photo %i, crf %i)', LONG, async (seed, crf) => {
  const over = photo(seed)
  const { moves } = await cameraOf(80, (f) => {
    const t = (f - 40) / 8
    return shoot(over, { x: -0.6 + 1.2 * ease(t) }, { x: t > 0 && t < 1 ? (0.6 * 6 * t * (1 - t)) / 8 : 0, y: 0 })
  }, crf)
  expect(moves).toHaveLength(1)
  expect(moves[0]).toMatchObject({ kind: 'pan', way: 'right', whip: true })
  expect(Math.abs(moves[0].size - 1.2)).toBeLessThan(0.05)
  expect(Math.abs(moves[0].start - 40)).toBeLessThanOrEqual(1.5)
})

test('a hand that shakes is told as that, and a push in made by hand as both', LONG, async () => {
  const steady = await cameraOf(110, (f) => person(shoot(ground, hand(f)), f, skin))
  expect(steady.state).toBe('moves')
  expect(steady.moves).toEqual([])
  expect(steady.shake!.size).toBeGreaterThan(0.003)
  expect(steady.shake!.size).toBeLessThan(0.02)
  const push = await cameraOf(120, (f) => closer(person(shoot(ground, hand(f)), f, skin), 1 + (0.12 * f) / 120))
  expect(push.shake).not.toBe(null)
  const zoom = push.moves.filter((m) => m.kind === 'zoom')
  expect(zoom).toHaveLength(1)
  expect(Math.abs(zoom[0].size - 1.12)).toBeLessThan(0.025)
})

test('a photo that slides over a plain ground is a thing, not the camera', LONG, async () => {
  expect(await cameraOf(80, (f) => box(plain([230, 220, 210]), [f, 100, 190, 300], skin))).toMatchObject({ state: 'unsure', moves: [] })
})
