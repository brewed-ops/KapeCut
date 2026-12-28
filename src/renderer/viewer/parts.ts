import { frameCount } from './project-time'
import type { Size } from './project'
// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/read-parts.mjs'

// The Parts of the Scenes (ADR 0009): what a Scene's window.PARTS may hold, and where each Part sits in the film.
export type PartLane = 'layout' | 'type' | 'camera' | 'light'
export type PartEase = 'spring' | 'pop' | 'settle' | 'calm'
/** A Part as KapeCut keeps it: a checked copy. from, to: Scene time. box: Design size pixels, inside the picture. color: lower case hex. */
export type Part = { lane: PartLane; label: string; from: number; to: number; box?: { x: number; y: number; w: number; h: number }; ease?: PartEase; color?: string }

/** The Lanes of the Parts, in the Timeline's order. */
export const PART_LANES: readonly PartLane[] = rules.PART_LANES
/** A Scene's window.PARTS, untrusted, to its good Parts in the list's order, and a line for each bad one. Never throws. */
export const readParts: (list: unknown, scene: { total: number; size: Size }) => { parts: Part[]; problems: string[] } = rules.readParts

/** Anyone's text as a label shows it: one short line of plain text, '' for anything else. */
export const oneLine: (text: unknown) => string = rules.oneLine

/**
 * A Part placed in the film. from, to: Scene time, as the Scene gave them. start, end: the same in Project time. It is
 * on at whole-video Frame f while firstFrame <= f < endFrame: one Frame or more, all of them its own Scene's.
 */
export type FilmPart = Part & { file: string; scene: number; start: number; end: number; firstFrame: number; endFrame: number }

/** Every Part of the film in Project time: Scene by Scene, in each by start (the later one is drawn on top). */
export const filmParts = (scenes: { file: string; start: number; end: number; parts: readonly Part[] }[], fps: number): FilmPart[] =>
  scenes.flatMap((s, scene) =>
    [...s.parts]
      .sort((a, b) => a.from - b.from)
      .map((part) => {
        const [start, end] = [s.start + part.from, Math.min(s.start + part.to, s.end)]
        const endFrame = frameCount(end, fps)
        return { ...part, file: s.file, scene, start, end, firstFrame: Math.min(frameCount(start, fps), endFrame - 1), endFrame }
      }),
  )
