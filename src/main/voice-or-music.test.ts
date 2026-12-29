import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { isVoice, RATE, traitsOf, type Traits } from './voice-or-music'

type Put = (at: number, seconds: number, wave: (t: number) => number) => void
/** A sound made here, 1 as loud as it gets. */
function made(seconds: number, fill: (put: Put) => void) {
  const x = new Int16Array(seconds * RATE)
  fill((at, len, wave) => {
    for (let i = 0, s = Math.round(at * RATE); i < len * RATE && s + i < x.length; i++) x[s + i] = Math.max(-32768, Math.min(32767, x[s + i] + 20_000 * wave(i / RATE)))
  })
  return x
}
const noise = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1)(7)
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)
const sine = (f: number, t: number) => Math.sin(2 * Math.PI * f * t)
const pluck = (note: number, v = 0.4, d = 5) => (t: number) => v * Math.exp(-d * t) * Math.min(1, t * 200) * (sine(hz(note), t) + 0.5 * sine(2 * hz(note), t))
const kick = (t: number) => 0.8 * Math.exp(-14 * t) * sine(50 + 60 * Math.exp(-30 * t), t)
const snare = (t: number) => 0.4 * Math.exp(-20 * t) * noise()
const steps = (seconds: number, each: number, at: (t: number, i: number) => void) => Array.from({ length: Math.floor(seconds / each) }, (_, i) => at(i * each, i))
const CHORDS = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]

const MUSIC: Record<string, Int16Array> = {
  'chords that stay': made(12, (put) => CHORDS.forEach((c, i) => c.forEach((n) => put(i * 3, 3, (t) => 0.2 * Math.min(1, t * 2, (3 - t) * 2) * sine(hz(n), t))))),
  piano: made(10, (put) => steps(10, 0.3, (t, i) => put(t, 1, pluck(CHORDS[(i >> 3) % 4][i % 3] + 12 * (i % 2))))),
  'piano with gaps': made(12, (put) => steps(12, 2, (t, b) => [0, 2, 4, 7].forEach((n, k) => put(t + k * 0.25, 0.4, pluck(60 + n + (b % 3) * 2, 0.4, 7))))),
  drums: made(10, (put) => steps(10, 0.25, (t, i) => (i % 4 === 0 && put(t, 0.25, kick), i % 4 === 2 && put(t, 0.2, snare)))),
  'drums with gaps': made(12, (put) => steps(12, 0.22, (t, i) => i % 16 < 11 && ([0, 3, 6].includes(i % 8) && put(t, 0.25, kick), i % 8 === 4 && put(t, 0.2, snare)))),
  'a band that stops and starts': made(12, (put) => steps(12, 2, (b, n) => steps(1.25, 0.25, (t, i) => (put(b + t, 0.25, kick), i % 2 && put(b + t, 0.2, snare), CHORDS[n % 4].forEach((c) => put(b + t, 0.22, pluck(c, 0.2, 9))))))),
  'a guitar alone': made(12, (put) => steps(12, 0.4, (t, i) => put(t, 0.8, pluck([64, 67, 69, 67, 64, 62, 60, 62][i % 8], 0.4, 3)))),
  'a game of the eighties': made(10, (put) => steps(10, 0.15, (t, i) => i % 7 !== 6 && put(t, 0.13, (u) => 0.2 * Math.sign(sine(hz(60 + [0, 4, 7, 12, 7, 4][i % 6]), u))))),
  bells: made(12, (put) => steps(12, 1.8, (t, i) => put(t, 1.7, (u) => 0.3 * Math.exp(-3 * u) * (sine(800 + 90 * (i % 4), u) + 0.6 * sine(2210, u))))),
  'strings that shake': made(12, (put) => [62, 65, 69, 67, 65, 62].forEach((n, i) => put(i * 2, 2, (t) => [1, 2, 3, 4].reduce((v, h) => v + (0.15 / h) * sine(hz(n) * h, t + 0.0009 * sine(5.5, t)), 0) * Math.min(1, t * 5, (2 - t) * 5)))),
}
const guess = async (x: Int16Array, name = 'recording 3.wav') => isVoice(await traitsOf(x), name)

test('ten kinds of music, with drums and with gaps too, are music', async () => {
  for (const [name, x] of Object.entries(MUSIC)) expect([name, await guess(x)]).toEqual([name, false])
})

test('a pitch that glides from syllable to syllable, with pauses of no beat, is a voice', async () => {
  let phase = 0
  const syllables = [0.1, 0.33, 0.52, 0.8, 1.7, 1.88, 2.2, 2.35, 2.71, 3.9, 4.07, 4.33, 4.5, 4.85, 5.1, 6.2, 6.5, 6.66]
  const talk = made(8, (put) => syllables.forEach((at, i) => put(at, 0.17, (t) => {
    phase += (2 * Math.PI * (120 + 25 * Math.sin(i * 1.7) + 180 * (i % 3 - 0.8) * t)) / RATE
    return 0.3 * Math.sin((Math.PI * t) / 0.17) * [1, 2, 3, 4, 5].reduce((v, h) => v + Math.sin(phase * h) / h, 0)
  })))
  expect(await guess(talk)).toBe(true)
})

test.skipIf(process.platform !== 'darwin')('ten voices of the Mac are voices', { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-voices-'))
  try {
    const has = execFileSync('say', ['-v', '?'], { encoding: 'utf8' })
    for (const [i, voice] of ['Aman', 'Daniel', 'Fred', 'Karen', 'Kathy', 'Moira', 'Rishi', 'Samantha', 'Eddy', 'Grandma'].entries()) {
      if (!new RegExp(`^${voice}\\b`, 'm').test(has)) continue // not every Mac has them all
      const file = join(dir, `${i}.aiff`)
      execFileSync('say', ['-v', voice, '-o', file, 'Good morning. Come in for a cup before work. We roast every bean ourselves.'], { timeout: 20_000 })
      const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { timeout: 20_000 })
      expect([voice, await guess(new Int16Array(new Uint8Array(b).buffer))]).toEqual([voice, true])
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('silence, and next to nothing, is no voice; a name decides only near the line', async () => {
  expect(await guess(new Int16Array(RATE * 3), 'my-voice.wav')).toBe(false)
  expect(await guess(new Int16Array(100), 'my-voice.wav')).toBe(false)
  const near: Traits = { pitched: 0.32, glides: 0.72, beat: 0.5 }
  expect(['a.wav', 'my-voice.m4a', 'soft-music.mp3'].map((name) => isVoice(near, name))).toEqual([true, true, false])
  expect(['a.wav', 'voice.m4a'].map((name) => isVoice({ ...near, pitched: 0.2 }, name))).toEqual([false, true])
  expect(isVoice({ pitched: 0.9, glides: 0.1, beat: 1.4 }, 'voice.wav')).toBe(false)
  expect(isVoice({ pitched: 0.8, glides: 0.95, beat: 0.2 }, 'music.wav')).toBe(true)
})
