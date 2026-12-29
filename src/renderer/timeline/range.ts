import { frameAt, frameCount } from '../viewer/project-time'

/** Whole-video Frames `from` up to `to`, which is the first one after them. */
export type Frames = { from: number; to: number }
/** The in and the out point as the user set them. One left out is that end of the film, wherever that is. */
export type Marks = Partial<Frames>

/** The range (GLOSSARY.md) in a film of so many Frames; undefined when none is set or the film ends before it. */
export function rangeIn({ from, to }: Marks, frames: number): Frames | undefined {
  if (from === undefined && to === undefined) return
  const range = { from: from ?? 0, to: Math.min(to ?? frames, frames) }
  return range.from < range.to ? range : undefined
}

/** It starts at `frame`. An out point that is not after it goes. */
export const withStart = ({ to }: Marks, frame: number): Marks => ({ from: frame, ...(to !== undefined && to > frame && { to }) })
/** `frame` is the last one in it. An in point after that goes. */
export const withEnd = ({ from }: Marks, frame: number): Marks => ({ ...(from !== undefined && from <= frame && { from }), to: frame + 1 })

/** The whole of it from Frame `from`, or as near as the film lets it. */
export function movedTo(range: Frames, from: number, frames: number): Frames {
  const length = range.to - range.from
  from = Math.max(0, Math.min(from, frames - length))
  return { from, to: from + length }
}

/** The same times in a film that now has another frame rate; a Frame it covers in part is in it. */
export const rescaled = ({ from, to }: Marks, was: number, fps: number): Marks => ({
  ...(from !== undefined && { from: frameAt(from / was, fps) }),
  ...(to !== undefined && { to: frameCount(to / was, fps) }),
})
