import { frameCount } from './project-time'
import type { Size } from './project'
import type { SceneLayout } from './scene-layout'
// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/read-parts.mjs'

// The Parts of the Scenes (ADR 0009): what a Scene's window.PARTS may hold, and where each Part sits in the film.
export type PartLane = 'layout' | 'type' | 'camera' | 'light'
export type PartEase = 'spring' | 'pop' | 'settle' | 'calm'
/** A Part as KapeCut keeps it: a checked copy. from, to: Scene time. box: Design size pixels, inside the picture. color: lower case hex. id: it can be edited (ADR 0015). edited: the user changed a value of it. moves: when it has points (#106), in seconds from its own start; a box is then all it goes over. */
export type Part = { id?: string; edited?: true; moves?: number[]; lane: PartLane; label: string; from: number; to: number; box?: { x: number; y: number; w: number; h: number }; ease?: PartEase; color?: string }

/** The Lanes of the Parts, in the Timeline's order. */
export const PART_LANES: readonly PartLane[] = rules.PART_LANES
export const PART_EASES: readonly PartEase[] = rules.PART_EASES
/** One line of plain text out of anything, cut at `max` characters. */
export const plainLine: (text: unknown, max?: number) => string = rules.plainLine
/** A Scene's window.PARTS, untrusted, to its good Parts in the list's order, and a line for each bad one. Never throws. */
export const readParts: (list: unknown, scene: { total: number; size: Size; ids?: boolean }) => { parts: Part[]; problems: string[] } = rules.readParts

/**
 * A Part placed in the film, once in each Strip that shows some of it (ADR 0013). from, to: Scene time, as the Scene gave
 * them. scene: the Strip's place in project.json's `scenes`. start, end: what that Strip shows of it, in Project time.
 * begins: it starts there; false when the Strip comes in later. It is on at whole-video Frame f while firstFrame <= f <
 * endFrame: one Frame or more, all of them its own Strip's.
 * points: those of `moves` the clip shows, with their Project time.
 */
export type FilmPart = Part & { points?: { t: number; time: number }[]; file: string; scene: number; start: number; end: number; begins: boolean; firstFrame: number; endFrame: number }

/** Every Part of the film in Project time: Strip by Strip, in each by start (the later one is drawn on top). partsOf: a Scene's own list. */
export const filmParts = (layout: SceneLayout, partsOf: (file: string) => readonly Part[], fps: number): FilmPart[] =>
  layout.rows().flatMap(({ file, start }, scene) =>
    [...partsOf(file)]
      .sort((a, b) => a.from - b.from)
      .flatMap((part) => {
        const shown = layout.spanIn(scene, part.from, part.to)
        if (!shown) return []
        const endFrame = Math.max(frameCount(shown.end, fps), frameCount(start, fps) + 1)
        const clock = part.moves && layout.clock(scene) // a hold has none: no time passes in it
        const points = clock && part.moves!.map((t) => ({ t, time: clock.of(part.from + t) })).filter(({ time }) => time > shown.start - 1e-6 && time < shown.end + 1e-6)
        return [{ ...part, ...(points && { points }), file, scene, ...shown, firstFrame: Math.min(frameCount(shown.start, fps), endFrame - 1), endFrame }]
      }),
  )

/** The Parts on at whole-video Frame `frame`, the last one started at the end. */
export const partsOn = (film: readonly FilmPart[], frame: number) => film.filter((p) => p.firstFrame <= frame && frame < p.endFrame)

/** The Part the Motion panel shows, of those on: the last one started. Of some that start together, one that gives its easing. */
export function currentPart(on: readonly FilmPart[]): FilmPart | undefined {
  const last = on.at(-1)
  return [...on].reverse().find((p) => p.from === last!.from && p.ease) ?? last
}

/** A Part's colour with six digits, so #f00 and #ff0000 are one. */
export const fullColour = (color: string) => (color.length === 4 ? color.replace(/[0-9a-f]/g, '$&$&') : color)
/** The film's colours: each colour of a light Part once, in film order, with the name it had first. */
export const lightColours = (film: readonly FilmPart[]) => {
  const names = new Map<string, string>()
  for (const { lane, color, label } of film) if (lane === 'light' && color && !names.has(fullColour(color))) names.set(fullColour(color), label)
  return [...names].map(([color, label]) => ({ color, label }))
}
