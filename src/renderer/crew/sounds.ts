/**
 * The sounds of the Crew (ADR 0026), all made here from sines and noise: no file, no sample, nothing licensed. Each is as loud as
 * the others at gain 1, and hits at its own start, so a cue is where its picture is. sound-ui.ts plays them.
 */
export const SFX = ['key', 'pop', 'jug', 'bubble', 'click', 'tick', 'air', 'flit', 'chime', 'splash', 'rise', 'keys', 'shake', 'low'] as const
export type Sfx = (typeof SFX)[number]

const { sin, exp, min, max, PI, sqrt, tanh } = Math
const LEVEL = 0.25 // of the loudest 80 ms of each, as RMS

/** A plain loop: `Float32Array.from` takes ten times as long, and these are made on the window's own thread. */
const fill = (n: number, f: (i: number) => number) => {
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) x[i] = f(i)
  return x
}
/** The same noise every time. */
const noise = (n: number, seed: number) => {
  let a = seed * 0x9e3779b1
  return fill(n, () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 31 - 1
  })
}
/** One pass of a second-order filter; f may move. */
const filter = (x: Float32Array, rate: number, kind: 'low' | 'high' | 'band', f: number | ((t: number) => number), q = 0.707) => {
  const y = new Float32Array(x.length)
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  let [b0, b1, b2, a1, a2] = [0, 0, 0, 0, 0]
  for (let i = 0; i < x.length; i++) {
    if (i === 0 || (typeof f === 'function' && i % 32 === 0)) {
      const w = (2 * PI * min(rate * 0.45, typeof f === 'function' ? f(i / rate) : f)) / rate
      const [c, al] = [Math.cos(w), sin(w) / (2 * q)]
      const a0 = 1 + al
      ;[b0, b1, b2] = (kind === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : kind === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [al, 0, -al]).map((b) => b / a0)
      a1 = (-2 * c) / a0
      a2 = (1 - al) / a0
    }
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    ;[x2, x1, y2, y1] = [x1, x[i], y1, v]
    y[i] = v
  }
  return y
}

type Make = (rate: number) => Float32Array
const tone = (rate: number, len: number, freq: (t: number) => number, env: (t: number) => number, over = 0) => {
  let turn = 0
  return fill(Math.round(len * rate), (i) => {
    const t = i / rate
    turn += (2 * PI * freq(t)) / rate
    return (sin(turn) + over * sin(2 * turn)) * env(t)
  })
}
const air = (rate: number, len: number, seed: number, low: number, high: number, env: (t: number) => number) => {
  const x = filter(filter(filter(filter(noise(Math.round(len * rate), seed), rate, 'high', low), rate, 'high', low), rate, 'low', high), rate, 'low', high)
  return x.map((v, i) => v * env(i / rate))
}
const add = (...all: [Float32Array, number?, number?][]) => {
  const out = new Float32Array(max(...all.map(([x, , at = 0]) => x.length + at)))
  for (const [x, g = 1, at = 0] of all) for (let i = 0; i < x.length; i++) out[i + at] += x[i] * g
  return out
}
/** Rises in `up` s, then falls to a third each `down` s. */
const hit = (up: number, down: number) => (t: number) => min(1, t / up) * exp(-max(0, t - up) / down)
const hill = (peak: number, len: number, sharp = 2) => (t: number) => (t < peak ? sin((t / peak) * (PI / 2)) ** sharp : Math.cos(min(1, (t - peak) / (len - peak)) * (PI / 2)) ** sharp)
const at = (rate: number, s: number) => Math.round(rate * s)

const MAKE: Record<Sfx, Make> = {
  /** A key goes down, and comes up. */
  key: (r) => add([tone(r, 0.17, (t) => 123 + 110 * exp(-t / 0.05), hit(0.003, 0.034), 0.15)], [tone(r, 0.07, () => 225, hit(0.003, 0.014), 0.1), 0.5, at(r, 0.12)], [air(r, 0.02, 3, 900, 3000, hit(0.001, 0.004)), 0.8]),
  pop: (r) => tone(r, 0.08, (t) => 480 + 620 * min(1, t / 0.03), hit(0.003, 0.015)),
  /** Hollow and round, a clip of the film set down. */
  jug: (r) => add([tone(r, 0.34, (t) => 190 + 30 * exp(-t / 0.008), hit(0.008, 0.095), 0.04)], [air(r, 0.015, 5, 700, 2500, hit(0.001, 0.003)), 0.35]),
  bubble: (r) => tone(r, 0.09, (t) => 178 * (680 / 178) ** min(1.15, t / 0.05), (t) => hill(0.03, 0.075, 1.4)(t)),
  click: (r) => add([air(r, 0.04, 7, 1700, 2700, hit(0.0008, 0.005))], [tone(r, 0.03, () => 2180, hit(0.0008, 0.004)), 0.35], [air(r, 0.05, 8, 6200, 8000, hit(0.002, 0.012)), 0.35]),
  tick: (r) => add([air(r, 0.03, 9, 3900, 6400, hit(0.0008, 0.007))], [air(r, 0.05, 10, 5600, 8200, hit(0.002, 0.012)), 0.5, at(r, 0.024)]),
  /** Cards on their way. */
  air: (r) => air(r, 0.36, 11, 380, 760, hill(0.08, 0.27)),
  flit: (r) => air(r, 0.1, 12, 560, 840, hill(0.028, 0.08)),
  chime: (r) => {
    const all = [2217, 2637, 2960, 3520, 4435, 5274, 5920, 6645].map((f, i): [Float32Array, number, number] => [tone(r, 0.4, () => f, hit(0.01, 0.075)), 0.8 + 0.05 * i, at(r, 0.018 * ((i * 5) % 8))])
    return add(...all, [air(r, 0.7, 13, 4000, 7500, hill(0.12, 0.55)), 1.1])
  },
  /** Many small drops at once, first dense, then few. */
  splash: (r) => {
    const n = noise(90, 14)
    const drops = Array.from({ length: 45 }, (_, i): [Float32Array, number, number] => {
      const f = [330, 620, 1300, 3200][i % 4] * (1 + 0.25 * n[i])
      return [tone(r, 0.06, (t) => f * (1 + 2 * t), hit(0.002, 0.014)), 0.5 + 0.4 * n[i + 45], at(r, 0.42 * (i / 45) ** 1.5)]
    })
    return add(...drops, [air(r, 0.5, 15, 500, 3200, hit(0.004, 0.11)), 1.6])
  },
  rise: (r) => filter(filter(noise(at(r, 1.3), 16), r, 'band', (t) => 2300 * (6200 / 2300) ** (t / 1.3), 1.4), r, 'high', 1200).map((v, i) => v * (i / r / 1.3) ** 2.4 * min(1, (1.3 - i / r) / 0.012)),
  /** A soft electric piano on middle C; another rate is another note. */
  keys: (r) => {
    const f = 261.626
    return fill(at(r, 1.7), (i) => {
      const q = i / r
      return (sin(2 * PI * f * q + 1.3 * exp(-q * 5) * sin(4 * PI * f * q)) + 0.25 * sin(2 * PI * f * 3.01 * q) * exp(-q * 9)) * exp(-q * 2.1) * min(1, q / 0.006) * min(1, (1.7 - q) / 0.1)
    })
  },
  shake: (r) => air(r, 0.07, 17, 3500, 8000, (t) => sin((PI * min(t, 0.07)) / 0.07) ** 2),
  low: (r) => tone(r, 0.33, () => 261.626, (t) => hit(0.008, 0.25)(t) * min(1, (0.33 - t) / 0.06), 0.3).map((v) => tanh(1.4 * v)),
}

/** One sound, mono. */
export function makeSound(sfx: Sfx, rate: number): Float32Array<ArrayBuffer> {
  const x = MAKE[sfx](rate)
  const loud = x.map((v) => v * v).sort().slice(-at(rate, 0.08))
  const k = LEVEL / sqrt(loud.reduce((a, b) => a + b, 0) / loud.length || 1)
  const n = at(rate, 0.004)
  return fill(x.length, (i) => x[i] * k * min(1, (x.length - 1 - i) / n)) // never a click at its end
}
