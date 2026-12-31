import type { BeatKind } from '../../renderer/viewer/events'

// KapeCut's own soft sounds (ADR 0039), each worked out from nothing: sines and filtered noise, all notes of one key (C, with D, E, G and A), no sample
// of anybody's. The same name gives the same bytes every time.

const RATE = 48_000
const TAU = 2 * Math.PI
const LOUD = 0.055 // the loudest 0.4 s of each, as an average: about -23 LUFS once it plays on two channels
const PEAK = 0.3 // -10.5 dBFS

type Sound = Float64Array
const silence = (seconds: number): Sound => new Float64Array(Math.round(seconds * RATE))

/** Numbers from -1 to 1 that look random and are the same for the same seed. */
function noise(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 31 - 1
  }
}
/** Two poles, which take off 12 dB an octave above `hz` (low) or below it (high). */
function filter(sound: Sound, kind: 'low' | 'high', hz: number): Sound {
  const [cos, alpha] = [Math.cos((TAU * hz) / RATE), Math.sin((TAU * hz) / RATE) / Math.SQRT2]
  const [b1, b0] = kind === 'low' ? [1 - cos, (1 - cos) / 2] : [-1 - cos, (1 + cos) / 2]
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  return sound.map((x) => {
    const y = (b0 * x + b1 * x1 + b0 * x2 + 2 * cos * y1 - (1 - alpha) * y2) / (1 + alpha)
    ;[x2, x1, y2, y1] = [x1, x, y1, y]
    return y
  })
}
/** 0 to 1 over `seconds`, without a corner at either end. */
const rise = (t: number, seconds: number) => (t <= 0 ? 0 : t >= seconds ? 1 : (1 - Math.cos((Math.PI * t) / seconds)) / 2)

/** One note: it comes in over `attack` seconds and dies away, to a third every `decay`. parts: [times its pitch, how loud, how long beside the first]. bend: how far below its pitch it begins. */
function note(to: Sound, at: number, hz: number, { gain = 1, attack = 0.008, decay, parts = [[1, 1, 1]], bend = 0 }: { gain?: number; attack?: number; decay: number; parts?: [number, number, number][]; bend?: number }) {
  for (const [times, loud, long] of parts) {
    let turn = 0
    for (let i = Math.round(at * RATE); i < to.length; i++) {
      const t = i / RATE - at
      turn += (TAU * hz * times * (1 - bend * Math.exp(-t / 0.02))) / RATE
      to[i] += gain * loud * rise(t, attack) * Math.exp(-t / (decay * long)) * Math.sin(turn)
    }
  }
}
/** A breath of noise between two pitches, as loud as `shape` says at each moment. */
function breath(seconds: number, seed: number, [from, to]: [number, number], shape: (t: number) => number): Sound {
  const next = noise(seed)
  const raw = filter(filter(filter(filter(silence(seconds).map(next), 'high', from), 'high', from), 'low', to), 'low', to)
  return raw.map((x, i) => x * shape(i / RATE))
}
const add = (to: Sound, from: Sound, at = 0, gain = 1) => {
  const first = Math.round(at * RATE)
  for (let i = 0; i < from.length && first + i < to.length; i++) to[first + i] += gain * from[i]
  return to
}

const [G3, C4, D4, E4, G4, A4, C5, D5, E5, G5, A5, C6] = [196, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.26, 783.99, 880, 1046.5]
/** How each kind is made: one entry for each way it can sound, so that a row of them does not sound like a machine. */
const MADE: Record<BeatKind, (() => Sound)[]> = {
  tick: [A5, G5, C6].map((hz) => () => {
    const s = silence(0.16)
    note(s, 0, hz, { attack: 0.01, decay: 0.026, parts: [[1, 1, 1], [0.5, 0.5, 1.4]] })
    return s
  }),
  pop: [G4, A4, E4].map((hz) => () => {
    const s = silence(0.28)
    note(s, 0, hz, { attack: 0.012, decay: 0.05, bend: 0.3, parts: [[1, 1, 1], [2, 0.12, 0.5]] })
    return s
  }),
  tap: [C4, D4, G3].map((hz, i) => () => {
    const s = silence(0.34)
    note(s, 0, hz, { attack: 0.011, decay: 0.065, parts: [[1, 1, 1], [2.76, 0.16, 0.35]] })
    return add(s, breath(0.06, 11 + i, [500, 1800], (t) => rise(t, 0.006) * Math.exp(-t / 0.012)), 0, 0.5)
  }),
  slide: [0.42, 0.36].map((long, i) => () => {
    const grain = noise(31 + i)
    const rough = Array.from({ length: 60 }, () => 0.75 + 0.25 * grain()) // paper is not even
    return breath(long, 21 + i, [450, 1900], (t) => rise(t, 0.09) * rise(long - t, long * 0.6) * rough[Math.floor(t / 0.011)])
  }),
  air: [1.1, 0.95].map((long, i) => () => breath(long, 41 + i, [260, 900], (t) => rise(t, long * 0.45) * rise(long - t, long * 0.55))),
  bell: [[C5, G5], [E5, A5], [G4, D5]].map(([hz, over]) => () => {
    const s = silence(1.1)
    const parts: [number, number, number][] = [[1, 1, 1], [2, 0.14, 0.6], [4, 0.1, 0.18]]
    note(s, 0, hz, { attack: 0.01, decay: 0.26, parts })
    note(s, 0.09, over, { attack: 0.012, decay: 0.24, gain: 0.45, parts })
    return s
  }),
  typing: [0, 1].map((i) => () => {
    const s = silence(0.95)
    const next = noise(61 + i)
    for (let at = 0.004, n = 0; at < 0.8; at += 0.115 + 0.035 * next(), n++) {
      const gain = 0.8 + 0.2 * next()
      note(s, at, [A4, G4, C5, A4, E4][n % 5], { attack: 0.008, decay: 0.016, gain: 0.45 * gain })
      add(s, breath(0.04, 70 + 10 * i + n, [600, 2600], (t) => rise(t, 0.007) * Math.exp(-t / 0.01)), at, gain)
    }
    return s
  }),
  end: [() => {
    const s = silence(2.6)
    for (const [i, hz] of [G3, C4, E4, G4, D5].entries())
      for (const off of [0.9985, 1.0015]) note(s, 0.035 * i, hz * off, { attack: 0.14, decay: 0.75, gain: [0.7, 0.9, 0.8, 0.6, 0.28][i], parts: [[1, 1, 1], [2, 0.1, 0.6]] })
    return s
  }],
}
export const variantsOf = (kind: BeatKind) => MADE[kind].length

/** Nothing low, nothing shrill, no click where it ends, and as loud as all the others. */
function finished(sound: Sound): Sound {
  const clean = filter(filter(filter(sound, 'high', 150), 'high', 150), 'low', 5000)
  const long = clean.length / RATE
  const s = clean.map((x, i) => x * rise(long - i / RATE, 0.03))
  let [sum, most, peak] = [0, 0, 0]
  const window = 0.4 * RATE
  for (let i = 0; i < s.length; i++) {
    sum += s[i] ** 2 - (i >= window ? s[i - window] ** 2 : 0)
    most = Math.max(most, sum)
    peak = Math.max(peak, Math.abs(s[i]))
  }
  const gain = Math.min(LOUD / Math.sqrt(most / window), PEAK / peak)
  return s.map((x) => x * gain)
}

const made = new Map<string, Buffer>()
/** The sound file of one way a kind can sound, from 0: a WAV, 48 kHz, one channel. */
export function soundFile(kind: BeatKind, variant: number): Buffer {
  const name = `${kind} ${variant}`
  return made.get(name) ?? made.set(name, written(kind, variant)).get(name)!
}
function written(kind: BeatKind, variant: number) {
  const s = finished(MADE[kind][variant]())
  const file = Buffer.alloc(44 + 2 * s.length)
  file.write('RIFF', 0), file.writeUInt32LE(36 + 2 * s.length, 4), file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16), file.writeUInt16LE(1, 20), file.writeUInt16LE(1, 22), file.writeUInt32LE(RATE, 24), file.writeUInt32LE(2 * RATE, 28), file.writeUInt16LE(2, 32), file.writeUInt16LE(16, 34)
  file.write('data', 36), file.writeUInt32LE(2 * s.length, 40)
  s.forEach((x, i) => file.writeInt16LE(Math.round(x * 32767), 44 + 2 * i))
  return file
}
/** Seconds that file is long. */
export const secondsOf = (kind: BeatKind, variant: number) => (soundFile(kind, variant).length - 44) / 2 / RATE
