// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/strips.mjs'

/** Frames in `len` seconds: Frame f is at f / fps, so a fractional length rounds up. The one rule Export and the viewer share. */
export const frameCount: (len: number, fps: number) => number = rules.frameCount
/** The Frame showing at time t. */
export const frameAt: (t: number, fps: number) => number = rules.frameAt
/** The Frame nearest to time t, for a time that was measured (a cut of a video). */
export const frameNear = (t: number, fps: number) => Math.round(t * fps)
/** Time t moved to the Frame nearest to it, when that is no more than `within` Frames away. */
export function onFrame(t: number, fps: number, within = 1) {
  const f = Math.round(t * fps)
  return Math.abs(t * fps - f) <= within ? f / fps : t
}

/**
 * Lays Scenes of the given lengths (seconds) end to end in Project time. For sceneLayout, which knows what a Strip shows.
 * Each Scene gets a whole number of Frames (Frame f of a Scene is at f / fps), so every Scene starts on a Frame
 * and whole-video Frame f is at Project time f / fps, the same as in the Export.
 */
export function projectTime(lengths: number[], fps: number) {
  const counts = lengths.map((len) => frameCount(len, fps))
  const starts = counts.map((_, i) => counts.slice(0, i).reduce((a, b) => a + b, 0))
  const frames = counts.reduce((a, b) => a + b, 0)
  const lastFrame = Math.max(0, frames - 1)
  return {
    frames,
    lastFrame,
    duration: frames / fps,
    sceneStart: (i: number) => starts[i] / fps,
    sceneEnd: (i: number) => (starts[i] + counts[i]) / fps,
    frameAt: (t: number) => frameAt(t, fps),
    timeOf: (f: number) => f / fps,
    /** The Scene showing at Project time t, and the Scene time in it. t is clamped to the video. */
    locate(t: number) {
      const at = Math.min(Math.max(t, 0), lastFrame / fps)
      const f = frameAt(at, fps)
      const found = counts.findIndex((n, i) => n > 0 && f < starts[i] + n)
      const scene = Math.max(0, found) // no Frames at all: Scene 0
      // frameAt's EPS can pick the next Scene a hair before its start; its Scene time is then 0, never negative.
      return { scene, sceneTime: Math.max(0, at - starts[scene] / fps) }
    },
  }
}

export type ProjectTime = ReturnType<typeof projectTime>

/** A time to save, without the dust of adding up: 0.7 + 0.1 is 0.7999... */
export const tidy = (t: number) => Math.round(t * 1e6) / 1e6
/** The same for what decides which Frames a Strip shows: finer than strips.mjs tells two times apart, so none is won or lost. */
export const tidyFine = (t: number) => Math.round(t * 1e9) / 1e9
