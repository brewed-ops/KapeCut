import { HOW_FAR, type SpeechNow, type Span } from '../../renderer/viewer/loud'
import type { Audio } from '../../renderer/viewer/project'
import { tidy } from '../../renderer/viewer/project-time'
import { gainAt, isSoftSound, placedSounds, playSound, type GainPoint, type VolumePoint } from '../../renderer/viewer/sounds'

// Where music goes down under a voice (ADR 0043), as Volume points of its own entry. Pure: film-music.ts reads and writes.

/** spoken: when somebody speaks, in seconds of the file, for each sound that is a voice. fresh: music that has the switch on unless its entry says otherwise. */
export type MusicFilm = Omit<SpeechNow, 'loud'> & { spoken: ReadonlyMap<string, readonly Span[]>; fresh: ReadonlySet<string> }

const EARLY = 0.2 // s before the first word it is down, as a word may begin a little before it was heard
const LATE = 0.3 // s after the last word it stays down
const FALL = 0.35 // s it takes to go down
const RISE = 0.8 // s it takes to come back
const BREATH = 2.5 // s: in a shorter pause it stays down

/** When somebody speaks in the film, in Project time, what a breath parts as one. */
function speechIn(audio: Audio[], { strips, lengths, spoken }: MusicFilm): Span[] {
  const all = placedSounds(audio, strips, (file) => lengths[file]).flatMap((a): Span[] => {
    if (a.muted) return []
    const { from = 0, to = Infinity, pace = 1 } = a
    return (spoken.get(a.of ?? a.file) ?? []).map(([s, e]): Span => [Math.max(from, s / pace), Math.min(to, e / pace)]).filter(([s, e]) => e > s).map(([s, e]) => [a.start + s - from, a.start + e - from])
  })
  const joined: Span[] = []
  for (const [s, e] of all.sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1)
    if (last && s - last[1] < BREATH) last[1] = Math.max(last[1], e)
    else joined.push([s, e])
  }
  return joined
}

/** The points of music that is `down` where somebody speaks. None when nobody does while it plays. */
function pointsOf(a: Audio, down: number, length: number, speech: Span[]): VolumePoint[] {
  const { from, len } = playSound(a, length)
  const low = a.volume * (1 - down)
  const line = speech.flatMap(([s, e]): GainPoint[] => [{ time: s - EARLY - FALL, gain: a.volume }, { time: s - EARLY, gain: low }, { time: e + LATE, gain: low }, { time: e + LATE + RISE, gain: a.volume }]).map((p) => ({ ...p, time: p.time - a.start }))
  if (!line.length || !len) return []
  // Only where it plays: a point before second 0 of the file could not be written.
  const heard = [{ time: 0, gain: gainAt(line, 0) }, ...line.filter((p) => p.time > 1e-3 && p.time < len - 1e-3), { time: len, gain: gainAt(line, len) }]
  const kept = heard.filter((p, i) => [heard[i - 1], heard[i + 1]].some((q) => q && q.gain !== p.gain)) // the line is level without the others
  if (!kept.length) return heard[0].gain === low && low !== a.volume ? [{ time: tidy(from), volume: tidy(low) }] : []
  return kept.map((p) => ({ time: tidy(from + p.time), volume: tidy(p.gain) }))
}

/** The film's sounds with the points of its music where they belong now. ours: whether KapeCut wrote these points; any others are the user's or the AI's, and that music stays as it is. */
export function withMusicDown(audio: Audio[], film: MusicFilm, ours: (points: VolumePoint[]) => boolean): Audio[] {
  const speech = speechIn(audio, film)
  return audio.map((a) => {
    if (a.scene !== undefined || isSoftSound(a) || a.locked || (a.points && !ours(a.points))) return a
    const { points: was, ...plain } = a
    const down = a.down ?? (film.fresh.has(a.file) ? HOW_FAR : 0)
    if (!down || film.spoken.has(a.file)) return was ? plain : a
    const length = film.lengths[a.file]
    if (length === undefined) return a // it did not open
    const points = pointsOf(plain, down, length, speech)
    return { ...plain, down, ...(points.length && { points }) }
  })
}
