import type { Play } from './strips'

/** How far music goes down under a voice until somebody sets it: this much of its volume, 12 dB. */
export const HOW_FAR = 0.75

/** Seconds of a sound, from and to. */
export type Span = [from: number, to: number]
/** What main needs of the page to turn music down under a voice (ADR 0043). strips: sceneLayout's. lengths: seconds each sound file is long. loud: by file, for each sound that is a voice, where it is loud. */
export type SpeechNow = { strips: { file: string; start: number; play?: Play }[]; lengths: Record<string, number>; loud: Record<string, Span[]> }

const TOP = 0.995 // of its buckets are quieter than its loud moments, so one short sentence in a long recording still counts
const FLOOR = 0.1 // of them are no louder than the room
const UNDER = 0.1 // of its loud moments, 20 dB down: quieter is a pause
const OVER = 3 // times as loud as the room
const HUSH = 0.003 // of full scale: silence
const GAP = 0.15 // s between two words
const CLICK = 0.06 // s

/**
 * When somebody speaks in a voice nobody listened to, by how loud it is alone (ADR 0043): a clap counts as a word, and a voice over a loud room may have none.
 * peaks: the loudest of each bucket, `per` of them a second.
 */
export function loudPieces(peaks: readonly number[], per: number): Span[] {
  const sorted = Float32Array.from(peaks).sort()
  const [floor, top] = [FLOOR, TOP].map((part) => sorted[Math.floor(sorted.length * part)] ?? 0)
  const least = Math.max(HUSH, top * UNDER, floor * OVER)
  const pieces: Span[] = []
  peaks.forEach((p, i) => {
    if (p < least) return
    const [from, to, last] = [i / per, (i + 1) / per, pieces.at(-1)]
    if (last && from - last[1] < GAP) last[1] = to
    else pieces.push([from, to])
  })
  return pieces.filter(([from, to]) => to - from >= CLICK)
}
