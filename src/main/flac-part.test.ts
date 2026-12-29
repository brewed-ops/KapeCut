import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { flacPart, readFlac } from './flac-part'

let dir: string
const at = (name: string) => join(dir, name)
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-nostdin', ...args], { timeout: 30_000, maxBuffer: 2 ** 28 })
/** Every sample of a file, all channels, as 16 bit numbers. */
const samples = (file: string) => ffmpeg('-xerror', '-i', file, '-f', 's16le', 'pipe:1')
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-flac-'))
  // Two channels that differ, and a length that is no whole number of blocks.
  ffmpeg('-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=0.3:r=48000:d=61.2345:seed=1', '-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=0.3:r=48000:d=61.2345:seed=2', '-filter_complex', 'amerge', '-sample_fmt', 's16', '-c:a', 'flac', at('v.flac'))
})
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))

test('a part is a FLAC of its own with the very samples of the file, from the second it says', async () => {
  const all = samples(at('v.flac'))
  const total = all.length / 4
  expect(await readFlac(at('v.flac'))).toMatchObject({ rate: 48000, samples: total })
  for (const [from, to] of [[0, 3], [12.34, 15], [29.999, 30.001], [58, 61.2345], [60, 99], [0, 99]]) {
    const part = (await flacPart(at('v.flac'), from, to))!
    const first = Math.round(part.at * 48000)
    expect(part.at).toBeLessThanOrEqual(from)
    expect(from - part.at).toBeLessThan(0.2)
    writeFileSync(at('part.flac'), part.data)
    const got = samples(at('part.flac'))
    expect(first + got.length / 4).toBeGreaterThanOrEqual(Math.min(total, Math.floor(to * 48000)))
    expect(got.equals(all.subarray(first * 4, first * 4 + got.length))).toBe(true)
    expect((await readFlac(at('part.flac')))!.samples).toBe(got.length / 4)
  }
})

test('nothing for a file it cannot cut for sure: no FLAC, cut short, damaged, gone, or a part past its end', async () => {
  const good = readFileSync(at('v.flac'))
  expect(await flacPart(at('v.flac'), 70, 80)).toBeNull()
  expect(await flacPart(at('v.flac'), NaN, 3)).toBeNull()
  expect(await flacPart(at('gone.flac'), 0, 3)).toBeNull()
  writeFileSync(at('text.flac'), 'not a sound')
  expect([await readFlac(at('text.flac')), await flacPart(at('text.flac'), 0, 3)]).toEqual([null, null])
  writeFileSync(at('short.flac'), good)
  truncateSync(at('short.flac'), Math.round(good.length / 2))
  expect(await flacPart(at('short.flac'), 55, 58)).toBeNull()
  writeFileSync(at('hole.flac'), good.fill(0, Math.round(good.length * 0.4), Math.round(good.length * 0.6)))
  expect(await flacPart(at('hole.flac'), 30, 32)).toBeNull()
  appendFileSync(at('text.flac'), Buffer.alloc(100))
  expect(await readFlac(at('text.flac'))).toBeNull()
})

test('a file that is silent, whose blocks are a few bytes each, up to its last one', async () => {
  ffmpeg('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=100', '-sample_fmt', 's16', '-c:a', 'flac', at('still.flac'))
  const { samples: total, block } = (await readFlac(at('still.flac')))!
  const last = (Math.ceil(total / block) - 1) * block
  expect((await flacPart(at('still.flac'), last / 48000, 100))!.at).toBe(last / 48000)
  expect((await flacPart(at('still.flac'), 50, 51))!.at).toBeCloseTo(50, 0)
})
