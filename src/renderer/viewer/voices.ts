import type { PlacedLane } from './audio'
import { playSound } from './sounds'

// A clip's voice may be 20 minutes long and the film use 3 seconds of it. Decoded, a minute takes some 23 MB, so the page decodes only what
// is heard. Its length and its wave come from main (voice-wave.ts), which worked them out from all of it.

export const WAVE_PER_SECOND = 50 // waveform buckets per second of audio: sharp enough at the Timeline's usual zooms
const MARGIN = 5 // seconds decoded on each side of what is heard, so most trims have their sound at once
const SLICE = 30 // seconds decoded at a time: what the decoder needs for itself stays small
const EPS = 1e-3

/** What main says of a voice. samples: of one channel, `rate` a second. peaks: the loudest of each bucket, 0 to 32768. */
export type VoiceWave = { samples: number; rate: number; peaks: number[] }
/** Some of a sound file, decoded. at: the second of the file it begins with. */
export type Part = { at: number; buffer: AudioBuffer }
/** A voice in the page, shared by all sounds cut from it. seconds: how long the file is. peaks: its whole wave, 0 to 1. parts: what is decoded of it. */
export type Voice = { seconds: number; rate: number; peaks: number[]; parts: Part[] }

/** The very length decodeAudioData gives the whole file, as the Export goes by it: it leaves out what does not fill a last sample. */
export const asVoice = ({ samples, rate, peaks }: VoiceWave, to: number): Voice => ({ seconds: Math.trunc(samples / (rate / to)) / to, rate, peaks: peaks.map((p) => p / 32768), parts: [] })

type Span = [from: number, to: number]
const holds = ({ at, buffer }: Part, [from, to]: Span) => at <= from + EPS && at + buffer.duration >= to - EPS
/** The part that has all of these seconds. */
export const partWith = (parts: Part[], from: number, to: number) => parts.find((p) => holds(p, [from, to]))

/** What to decode so that all these pieces have a part: with the margin, and as one where they meet. */
export function missingSpans(pieces: Span[], { parts, seconds }: Pick<Voice, 'parts' | 'seconds'>): Span[] {
  const spans: Span[] = []
  for (const [from, to] of pieces.filter((p) => !parts.some((part) => holds(part, p))).sort((a, b) => a[0] - b[0])) {
    const [a, b] = [Math.max(0, from - MARGIN), Math.min(seconds, to + MARGIN)]
    const last = spans.at(-1)
    if (last && a <= last[1]) last[1] = Math.max(last[1], b)
    else spans.push([a, b])
  }
  return spans
}

/** Decodes seconds `from` to `to` of a voice. One channel when both are the same, as most voices are: that sounds the same and takes half. */
export async function decodePart(ctx: BaseAudioContext, url: string, rate: number, [from, to]: Span): Promise<Part> {
  const slice = async (a: number, b: number): Promise<Part> => {
    const res = await fetch(`${url}?from=${a}&to=${b}`, { cache: 'no-store' })
    const at = Number(res.headers.get('x-from') ?? NaN)
    if (!res.ok || !Number.isFinite(at)) throw new Error('could not be read')
    return { at, buffer: await ctx.decodeAudioData(await res.arrayBuffer()) }
  }
  // At another rate each slice is worked out anew at its ends, which could be heard where two meet: then it is one.
  const step = rate === ctx.sampleRate ? SLICE : Infinity
  const first = await slice(from, Math.min(to, from + step))
  const { at } = first
  const length = step === Infinity ? first.buffer.length : Math.max(first.buffer.length, Math.ceil((to - at) * ctx.sampleRate - EPS))
  let whole: AudioBuffer | undefined
  let done = 0 // samples
  for (let next = first; ; ) {
    const { buffer } = next
    const skip = Math.round((at - next.at) * ctx.sampleRate) + done // the slice begins with a block that is there already
    if (skip < 0 || skip >= buffer.length) throw new Error('could not be read')
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).subarray(skip, skip + length - done))
    const same = channels.every((c) => c === channels[0] || c.every((v, i) => v === channels[0][i]))
    if (!whole || (!same && whole.numberOfChannels === 1)) {
      const had: AudioBuffer | undefined = whole
      whole = ctx.createBuffer(same ? 1 : channels.length, length, ctx.sampleRate)
      if (had) for (let c = 0; c < whole.numberOfChannels; c++) whole.copyToChannel(had.getChannelData(0), c)
    }
    for (let c = 0; c < whole.numberOfChannels; c++) whole.copyToChannel(channels[c] ?? channels[0], c, done)
    done += channels[0].length
    if (done >= length) return { at, buffer: whole }
    const second = at + done / ctx.sampleRate
    next = await slice(second, Math.min(to, second + step))
  }
}

/**
 * Decodes what is heard of each voice and not decoded yet, and lets go of what no piece uses any more. True: there was something to decode.
 * One that cannot be read in parts after all is decoded as any other sound is, by `whole`.
 */
export async function fillVoices(placed: PlacedLane[], decode: (file: string, voice: Voice, span: Span) => Promise<Part>, whole: (file: string) => Promise<AudioBuffer | undefined>) {
  const uses = new Map<Voice, { file: string; pieces: Span[] }>()
  for (const lane of placed) {
    if (!lane.voice) continue
    const use = uses.get(lane.voice) ?? { file: lane.file, pieces: [] }
    uses.set(lane.voice, use)
    const { from, len } = playSound(lane, lane.voice.seconds)
    if (len) use.pieces.push([from, from + len])
  }
  const todo = [...uses].map(([voice, { file, pieces }]) => ({ voice, file, pieces, spans: missingSpans(pieces, voice) }))
  const fresh = await Promise.all(
    todo.map(async ({ voice, file, spans }) => {
      try {
        const parts: Part[] = []
        for (const span of spans) parts.push(await decode(file, voice, span))
        return parts
      } catch {
        const buffer = await whole(file)
        return buffer ? [{ at: 0, buffer }] : []
      }
    }),
  )
  for (const [i, { voice, pieces }] of todo.entries()) voice.parts = [...voice.parts, ...fresh[i]].filter((part) => pieces.some((p) => holds(part, p)))
  return todo.some(({ spans }) => spans.length > 0)
}
