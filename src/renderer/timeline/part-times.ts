import type { EditChanges, MovingName, PartEdit } from '../viewer/edits'
import { frameAt, frameCount, onFrame } from '../viewer/project-time'
import type { SceneLayout } from '../viewer/scene-layout'
import { shiftedPoints } from './point-edits'

/** A Part being moved: its own times as its Scene has them, which may lie outside what shows, and the clock of the Strip it is moved in. moving: its values, for the points in them. */
export type HeldPart = { file: string; id: string; from: number; to: number; moving?: PartEdit; clock: NonNullable<ReturnType<SceneLayout['clock']>> }
export type PartEnd = 'from' | 'to'

const DUST = 1e-3 // Frames: this near to one, a time is on it, as saved times are cut to a millionth of a second
/** A time to save: short, and never past `t`, or a Part would come a Frame late or go a Frame late. */
const neat = (t: number) => Math.min(t, Math.floor(t * 1e6 + 1e-3) / 1e6)

/**
 * One move of Parts along the Timeline (#102): whole, or one end of a single one. All of it is in seconds of film, `by` from
 * where they were; changes() turns that into the Scene times to save, by each Strip's own cut and speed. The first Part is the
 * one that was grabbed.
 * Whole: none starts before its Scene does, and a Frame of each still shows in its Strip; it may run out past the Scene's end.
 * An end: no further than its Strip shows, and a Frame of the Part stays.
 * Its points (#106) count from its start: moved whole they go with it, and when only the start moves they stay on their moment.
 */
export function partMove(parts: readonly HeldPart[], end: PartEnd | undefined, fps: number) {
  const frame = 1 / fps
  const held = parts.map((p) => {
    const [start, stop] = [onFrame(p.clock.of(p.from), fps, DUST), onFrame(p.clock.of(p.to), fps, DUST)]
    return { ...p, start, stop, left: Math.max(start, p.clock.start), right: Math.min(stop, p.clock.end) } // left, right: of its clip
  })
  const [one] = held
  const ranges = !end
    ? held.map((p) => [Math.max((0 - p.from) / p.clock.speed, p.clock.start + frame - p.stop), p.clock.end - frame - p.start])
    : [end === 'from' ? [one.clock.start - one.left, one.right - frame - one.left] : [one.left + frame - one.right, one.clock.end - one.right]]
  const least = Math.min(0, Math.max(...ranges.map(([a]) => a)))
  const most = Math.max(0, Math.min(...ranges.map(([, b]) => b)))
  const hold = (by: number) => Math.min(Math.max(by, least), most)
  const shows = ({ clock }: HeldPart, t: number) => t >= clock.start - 1e-9 && t <= clock.end + 1e-9
  /** Where the ends are that can catch, `by` seconds on: only those that show then. */
  const ends = (by: number) =>
    end ? [end === 'from' ? one.left : one.right] : held.flatMap((p) => [p.start, p.stop].filter((t) => shows(p, t + by)))
  return {
    edges: (by: number) => ends(by).map((t) => t + by),
    fits: (by: number) => by >= least - 1e-9 && by <= most + 1e-9,
    /** `by`, held to what can be, with the grabbed end (or the first that shows) on a Frame. */
    near(by: number) {
      const at = ends(by)[0] ?? one.start
      return hold(onFrame(at + by, fps) - at)
    },
    /** `by` of a step of `frames` Frames: to the Frame before or after, so a start between two goes to the nearest that way. */
    step(frames: number) {
      const at = held.reduce((a, b) => (b.start < a.start ? b : a)).start
      return hold(((frames < 0 ? frameCount(at, fps) : frameAt(at, fps)) + frames) / fps - at)
    },
    /** What to save when they are `by` seconds on; empty when nothing moved. */
    changes(by: number): EditChanges {
      if (Math.abs(by) < 1e-9) return {}
      const changes: EditChanges = {}
      for (const p of held) {
        const { clock } = p
        const at = (t: number) => Math.max(0, neat(clock.at(t + by)))
        const now = !end ? { from: at(p.start), to: at(p.stop) } : end === 'from' ? { from: at(p.left), ...(p.moving && shiftedPoints(p.moving, at(p.left) - p.from)) } : { to: Math.min(at(p.right), clock.until) }
        changes[p.file] = { ...changes[p.file], [p.id]: now }
      }
      return changes
    },
  }
}
export type PartMove = ReturnType<typeof partMove>

/**
 * What puts a Part's times back to its Scene's, and leaves the rest as it is. Its points go back with a start that was trimmed,
 * so they stay on their moment (#106); of a Part that was moved whole they go along with it.
 */
export function timesBack(now: PartEdit, own: PartEdit): EditChanges[string][string] {
  if (now.from === own.from || now.to !== own.to) return { from: null, to: null }
  const points = Object.entries(shiftedPoints(now, own.from! - now.from!)) as [MovingName, PartEdit[MovingName]][]
  return { from: null, to: null, ...Object.fromEntries(points.map(([n, v]) => [n, JSON.stringify(v) === JSON.stringify(own[n]) ? null : v])) }
}

/** What to save when Parts go `frames` Frames on together. */
export const nudged = (parts: readonly HeldPart[], frames: number, fps: number) => {
  const move = partMove(parts, undefined, fps)
  return move.changes(move.step(frames))
}
