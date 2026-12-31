import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import type { Facts } from './shape'
import { framesOf, makeSheets } from './stills'

const dir = mkdtempSync(join(tmpdir(), 'kapecut-stills-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const facts = (n: number, from: number, to: number, more: Partial<Facts> = {}): Facts => ({ n, from, to, begins: { how: 'cut', seconds: 0 }, cuts: [], camera: { state: 'still', moves: [], shake: null }, things: [], rests: [], colors: [], hits: null, ...more })

test('the Frames that matter: how it starts and ends, a thing on its way and at rest; never one of the next moment', () => {
  const f = framesOf(facts(1, 1, 3, { things: [{ id: 1, way: 'in', how: 'slides', from: 1.5, seconds: 0.4, curve: 'out-3', box: [0, 0, 1, 1], by: {} }] }), 30)
  expect(f[0]).toBe(30)
  expect(f.at(-1)).toBe(89)
  expect(f.some((v) => v > 45 && v < 57)).toBe(true) // on its way
  expect(f.some((v) => v >= 57 && v < 62)).toBe(true) // at rest
  expect(f.length).toBeLessThanOrEqual(6)
  expect([...f].sort((a, b) => a - b)).toEqual(f)
  expect(framesOf(facts(1, 1, 1 + 1 / 30), 30)).toEqual([30])
  expect(framesOf(facts(1, 1, 1.3), 30).length).toBeLessThanOrEqual(3)
  expect(framesOf(facts(1, 0, 6), 30).length).toBeGreaterThanOrEqual(4) // nothing measured: spread out
})

test('one sheet for each moment, the very Frames, left to right', { timeout: 60_000 }, async () => {
  const film = join(dir, 'film.mp4')
  // Every Frame has its own grey: 3 levels more than the one before.
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', "nullsrc=s=180x320:r=30:d=2,format=gray,geq=lum='16+3*N'", '-pix_fmt', 'yuv420p', '-crf', '4', film], { timeout: 30_000 })
  const out = join(dir, 'out')
  mkdirSync(out)
  const sheets = await makeSheets({ file: film }, [{ n: 1, frames: [0, 10, 29] }, { n: 2, frames: [30, 59] }], out, new AbortController().signal)
  expect(sheets).toEqual([{ n: 1, file: '001.jpg' }, { n: 2, file: '002.jpg' }])
  expect(readdirSync(out).sort()).toEqual(['001.jpg', '002.jpg']) // and no loose stills
  // The middle of each still, clear of the white between them.
  const greys = (file: string, count: number) => Array.from({ length: count }, (_, i) => execFileSync('ffmpeg', ['-v', 'error', '-i', join(out, file), '-vf', `crop=40:40:${i * 188 + 70}:100,scale=1:1:flags=area,format=gray`, '-f', 'rawvideo', '-'], { timeout: 30_000 })[0])
  const near = (got: number[], frames: number[]) => got.forEach((g, i) => expect(Math.abs(g - (16 + 3 * frames[i])), `${got} for ${frames}`).toBeLessThan(2))
  near(greys('001.jpg', 3), [0, 10, 29])
  near(greys('002.jpg', 2), [30, 59])
})

test('a video with many moments: more stills at once than ffmpeg takes in one flat sum', { timeout: 60_000 }, async () => {
  const film = join(dir, 'long.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=96x64:r=30:d=5', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', film], { timeout: 30_000 })
  const out = join(dir, 'many')
  mkdirSync(out)
  const moments = Array.from({ length: 24 }, (_, i) => ({ n: i + 1, frames: Array.from({ length: 6 }, (_, k) => 6 * i + k) }))
  expect(await makeSheets({ file: film }, moments, out, new AbortController().signal)).toHaveLength(24)
  expect(readdirSync(out)).toHaveLength(24)
})
