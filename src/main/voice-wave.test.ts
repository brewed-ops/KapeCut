import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { peaks } from '../renderer/viewer/audio'
import { WAVE_PER_SECOND } from '../renderer/viewer/voices'
import { dropWave, voiceWave } from './voice-wave'

let dir: string
const FILE = 'footage/me.voice.flac'
const KEPT = '.kapecut/waves/me.voice.flac.json'
const make = (seconds: number, seed = 1) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-nostdin', '-f', 'lavfi', '-i', `anoisesrc=c=pink:a=0.5:r=48000:d=${seconds}:seed=${seed}`, '-ac', '2', '-sample_fmt', 's16', '-c:a', 'flac', join(dir, FILE)], { timeout: 30_000 })
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-wave-'))
  mkdirSync(join(dir, 'footage'))
  make(3.217)
})
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))

test('the length and the wave of a voice are what the page gets from all of its sound, and are worked out once', async () => {
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', join(dir, FILE), '-f', 's16le', 'pipe:1'], { maxBuffer: 2 ** 28 })
  const channels = [0, 1].map((c) => Float32Array.from({ length: pcm.length / 4 }, (_, i) => pcm.readInt16LE(i * 4 + c * 2) / 32768))
  const wave = (await voiceWave(dir, FILE, true))!
  expect([wave.samples, wave.rate]).toEqual([pcm.length / 4, 48000])
  expect(wave.peaks.map((p) => p / 32768)).toEqual(peaks(channels, Math.ceil((wave.samples / 48000) * WAVE_PER_SECOND)))
  expect(await voiceWave(dir, FILE, false)).toEqual(wave) // kept: nothing is needed to read it again
})

test('a voice that was changed is worked out anew; what is kept of it is checked', async () => {
  const before = await voiceWave(dir, FILE, true)
  make(2, 5)
  expect(await voiceWave(dir, FILE, false)).toBeNull()
  const after = (await voiceWave(dir, FILE, true))!
  expect(after.samples).toBe(96000)
  expect(after).not.toEqual(before)
  const kept = JSON.parse(readFileSync(join(dir, KEPT), 'utf8'))
  for (const bad of ['{', JSON.stringify({ ...kept, peaks: [1, 2] }), JSON.stringify({ ...kept, peaks: kept.peaks.map(() => 'x') }), JSON.stringify({ ...kept, samples: 5 })]) {
    writeFileSync(join(dir, KEPT), bad)
    expect(await voiceWave(dir, FILE, false)).toBeNull()
    expect(await voiceWave(dir, FILE, true)).toEqual(after)
  }
})

test('nothing for a file that is no voice of a clip, is gone, or is damaged, and nothing is kept of it', async () => {
  utimesSync(join(dir, FILE), 1, 1)
  for (const file of ['footage/gone.voice.flac', 'music.flac', 'footage/../footage/me.voice.flac', '../me.voice.flac', 7, null]) expect(await voiceWave(dir, file, true)).toBeNull()
  truncateSync(join(dir, FILE), 100_000)
  expect(await voiceWave(dir, FILE, true)).toBeNull()
  expect(existsSync(join(dir, KEPT))).toBe(false)
  if (process.platform === 'win32') return
  symlinkSync(tmpdir(), join(dir, 'footage/out.voice.flac'))
  expect(await voiceWave(dir, 'footage/out.voice.flac', true)).toBeNull()
})

test('asked twice at once it is worked out once, and it goes with its clip', async () => {
  const [a, b] = await Promise.all([voiceWave(dir, FILE, true), voiceWave(dir, FILE, true)])
  expect(a).toBe(b)
  await dropWave(dir, FILE)
  expect(existsSync(join(dir, KEPT))).toBe(false)
})
