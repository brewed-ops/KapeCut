import type { Mix } from './joins'
import { frameCount } from './project-time'

const ENOUGH = 0.7 // of its Frames: a Frame lost here and there does not show
const LEAST = 0.2 // s of a join to judge by

/**
 * Whether playing keeps up at a join, where two Scenes draw at once (#107). It counts the Frames that were shown, so it sees
 * what the graphics card costs too. slow: told once for each two Scenes that lost too many.
 */
export function createSmooth(fps: number, slow: (out: string, into: string) => void) {
  const told = new Set<string>()
  let pass: { mix: Mix; first: number; last: number; shown: number } | undefined
  const left = () => {
    const was = pass
    pass = undefined
    if (!was || globalThis.document?.hidden) return // nothing is drawn behind other windows
    const [frames, { out, in: into }] = [was.last - was.first + 1, was.mix]
    const pair = `${out.file}\n${into.file}`
    if (frames < frameCount(LEAST, fps) || was.shown >= frames * ENOUGH || told.has(pair)) return
    told.add(pair)
    slow(out.file, into.file)
  }
  return {
    /** Whole-video Frame f of this join is on screen, while the film plays at its own speed. */
    drew(f: number, mix: Mix) {
      if (pass && (pass.mix.in.scene !== mix.in.scene || f < pass.last)) left()
      if (!pass) pass = { mix, first: f, last: f, shown: 1 }
      else if (f > pass.last) ((pass.last = f), pass.shown++)
    },
    /** The film is past the join, or stands still. */
    left,
  }
}
