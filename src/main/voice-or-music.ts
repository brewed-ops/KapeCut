// Whether a sound file is somebody speaking or music (ADR 0023), guessed from the sound itself, on this computer and with nothing fetched. The user can say
// otherwise with one click. Speech has a pitch that always moves; a note stays where it is, drums have none, and a beat comes again.

export const RATE = 8000 // samples a second, one channel
/** How much of a sound is looked at. */
export const LOOKED_AT = 45 // seconds
const HOP = RATE / 100
const WIN = 4 * HOP
const QUIET = 25 // dB under its loud moments: a pause
const [HIGHEST, LOWEST] = [18, 116] // samples from one wave of a voice to the next: 440 to 70 Hz

/** pitched: how much of what is heard has one pitch. glides: how much of that moves as a voice does. beat: how well its loudness repeats itself. */
export type Traits = { pitched: number; glides: number; beat: number }

/** The pitch at a moment, 0 when there is none. */
function pitchAt(x: Int16Array, s: number) {
  const like: number[] = []
  for (let lag = HIGHEST; lag <= LOWEST; lag++) {
    let [c, a, b] = [0, 0, 1]
    for (let j = s; j < s + WIN - lag; j++) (c += x[j] * x[j + lag]), (a += x[j] * x[j]), (b += x[j + lag] * x[j + lag])
    like[lag] = c / Math.sqrt(a * b + 1)
  }
  let [best, at] = [0, 0]
  for (let lag = HIGHEST + 1; lag < LOWEST; lag++) if (like[lag] > like[lag - 1] && like[lag] >= like[lag + 1] && like[lag] > best + 0.03) (best = like[lag]), (at = lag)
  if (best < 0.7) return 0
  const [p, q, r] = [like[at - 1], like[at], like[at + 1]]
  return RATE / (at + (p - r) / (2 * (p - 2 * q + r)))
}

/** null: there is too little to hear. Lets others work between its steps, as it runs in the app's main process. */
export async function traitsOf(x: Int16Array): Promise<Traits | null> {
  const n = Math.floor((x.length - WIN) / HOP)
  if (n < 30) return null
  const loud = Array.from({ length: n }, (_, i) => {
    let e = 0
    for (let j = i * HOP + 1.5 * HOP; j < i * HOP + 2.5 * HOP; j++) e += x[j] * x[j]
    return 10 * Math.log10(e / HOP + 1)
  })
  const top = [...loud].sort((a, b) => a - b)[Math.floor(n * 0.95)]
  if (top < 20) return null
  const pitch: number[] = []
  for (let i = 0; i < n; i++) {
    pitch.push(loud[i] < top - QUIET ? 0 : pitchAt(x, i * HOP))
    if (i % 100 === 99) await new Promise((go) => setImmediate(go))
  }
  let [pitched, moves] = [0, 0]
  for (let i = 0; i + 5 < n; i++) {
    const w = pitch.slice(i, i + 6)
    if (!w.every(Boolean)) continue
    pitched++
    const semitones = 12 * Math.log2(Math.max(...w) / Math.min(...w))
    if (semitones >= 0.2 && semitones < 4) moves++
  }
  // Where it gets louder, against the same a while later.
  const rises = loud.map((v, i) => Math.max(0, Math.max(v, top - 30) - Math.max(loud[i - 2] ?? v, top - 30)))
  const mean = rises.reduce((a, b) => a + b, 0) / n
  const off = rises.map((v) => v - mean)
  const all = off.reduce((a, v) => a + v * v, 0) + 1e-9
  let beat = 0
  for (let lag = 20; lag < Math.min(250, n / 2); lag++) {
    let c = 0
    for (let i = 0; i + lag < n; i++) c += off[i] * (off[i + lag] + 0.5 * (off[i + lag - 1] + (off[i + lag + 1] ?? 0)))
    beat = Math.max(beat, c / all)
  }
  return { pitched: pitched / loud.filter((v) => v >= top - QUIET).length, glides: pitched ? moves / pitched : 0, beat }
}

const VOICE = /(^|[^\p{L}])(voice|voices|voiceover|vo|narration|narrator|speech|talk|talking|interview|podcast|boses)([^\p{L}]|$)/iu
const MUSIC = /(^|[^\p{L}])(music|song|beat|beats|bgm|instrumental|soundtrack|loop|jingle|melody|musika|kanta)([^\p{L}]|$)/iu
/** The name only decides where the sound itself is near the line. */
export function isVoice(t: Traits | null, name: string) {
  if (!t) return false
  const near = MUSIC.test(name) ? 0.1 : VOICE.test(name) ? -0.15 : 0
  return t.pitched >= 0.3 + near && t.glides >= 0.7 + near && t.beat < 0.9 - near
}
