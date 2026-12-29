import { eachSound, type Source } from './frames.ts'

/** A moment a sound starts. db: how loud it is there (0 is the loudest there is). */
export type Sound = { time: number; db: number }

const HZ = 16_000
const HOP = HZ / 100
const BANDS = 3 // under 200 Hz, up to 2000 Hz, and over

const db = (power: number) => 10 * Math.log10(power + 1e-10)

/** Loudness of the whole and of each band, every 10 ms: a hit over steady music shows in one band only. */
async function loudness(source: Source, stop: AbortSignal) {
  const all: number[] = []
  const bands: number[][] = Array.from({ length: BANDS }, () => [])
  const [low, mid] = [200, 2000].map((hz) => 1 - Math.exp((-2 * Math.PI * hz) / HZ))
  const s = new Float64Array(4) // two passes each: a steeper edge between the bands
  const sums = new Float64Array(BANDS + 1)
  let n = 0
  await eachSound(source, HZ, stop, (samples) => {
    for (const raw of samples) {
      const v = raw / 32768
      s[0] += low * (v - s[0])
      s[1] += low * (s[0] - s[1])
      s[2] += mid * (v - s[2])
      s[3] += mid * (s[2] - s[3])
      sums[0] += s[1] * s[1]
      sums[1] += (s[3] - s[1]) ** 2
      sums[2] += (v - s[3]) ** 2
      sums[3] += v * v
      if (++n < HOP) continue
      n = 0
      for (let b = 0; b < BANDS; b++) bands[b].push(db(sums[b] / HOP))
      all.push(db(sums[3] / HOP))
      sums.fill(0)
    }
  })
  return { all, bands }
}

/** Moments a sound starts: it gets clearly louder within 20 ms, as a whole or in one band. */
export async function soundStarts(source: Source, stop: AbortSignal): Promise<Sound[]> {
  const { all, bands } = await loudness(source, stop)
  const before = (of: number[], i: number, back: number) => {
    let most = -60
    for (let k = Math.max(0, i - back); k < i - 1; k++) most = Math.max(most, of[k])
    return most
  }
  const out: Sound[] = []
  for (let i = 0; i < all.length; i++) {
    if (all[i] <= -40 || i / 100 - (out.at(-1)?.time ?? -1) < 0.12) continue
    if (all[i] - before(all, i, 6) > 6 || bands.some((b) => b[i] > all[i] - 15 && b[i] - before(b, i, 12) > 9)) out.push({ time: i / 100, db: Math.round(all[i]) })
  }
  return out
}
