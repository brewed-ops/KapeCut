import type { Point, PartEdit, SceneEdits } from '../viewer/edits'
import type { FilmPart, Part } from '../viewer/parts'
import { frameCount, onFrame } from '../viewer/project-time'
import type { Size } from '../viewer/project'
import type { CutOut } from '../cut-out/cut-out'
// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/over.mjs'

// Words, pictures, clips and shapes over the whole film, across its cuts (ADR 0031): types of over.mjs, and where they sit in the film.

export type OverKind = 'words' | 'picture' | 'clip' | 'shape'
/** One of them, with every value it can have. from, to: Project time. cut: the speaker of a clip alone, for those seconds of it (ADR 0033). The rest is as a Scene gives kcParts, in pixels of the film. */
export type OverItem = PartEdit & { id: string; kind: OverKind; lane: Part['lane']; label?: string; file?: string; start?: number; speed?: number; cut?: Omit<CutOut, 'of'>; from: number; to: number; x: number | { points: Point[] }; y: number | { points: Point[] }; w: number | { points: Point[] }; h: number | { points: Point[] } }
/** One as project.json has it: what it leaves out is as usual. */
export type OverEntry = Partial<OverItem> & Pick<OverItem, 'id' | 'kind'>

/** What their Parts have for a file, and for a Strip. */
export const OVER: string = rules.OVER
export const OVER_STRIP = -1
export const OVER_TOTAL: number = rules.OVER_TOTAL
export const DEFAULTS: Record<OverKind, PartEdit> = rules.DEFAULTS
export const readOver: (list: unknown) => { items: OverItem[]; problems: string[] } = rules.readOver
export const withHand: (items: OverItem[], edits: SceneEdits, size: Size) => OverItem[] = rules.withHand

export const isOver = (part: { scene: number }) => part.scene === OVER_STRIP
/** Whether KapeCut made it of what is heard: `idOf` in the skill's captions.mjs names a caption. */
export const isCaption = (part: { scene: number; id?: string }) => !isOver(part) && !!part.id?.startsWith('says-')
/** The Lane of the Timeline a Part is in: captions and what lies over the film have one each, above the clips. */
export const laneOf = (part: { scene: number; lane: Part['lane']; id?: string }) => (isOver(part) ? 'over' : isCaption(part) ? 'captions' : part.lane)

/** Their Parts where they are in the film, by start. One that begins after its end is not there. */
export const overParts = (parts: readonly Part[], duration: number, fps: number): FilmPart[] =>
  [...parts]
    .filter((p) => p.from < duration)
    .sort((a, b) => a.from - b.from)
    .map((p) => {
      const end = Math.min(p.to, duration)
      const endFrame = Math.max(frameCount(end, fps), 1)
      return {
        ...p, file: OVER, scene: OVER_STRIP, start: p.from, end, begins: true, firstFrame: Math.min(frameCount(p.from, fps), endFrame - 1), endFrame,
        ...(p.moves && { points: p.moves.map((t) => ({ t, time: p.from + t })).filter(({ time }) => time < end + 1e-6) }),
      }
    })

/** The seconds of its file a clip shows in the film. duration: of the film; seconds: of the file, whose last picture is held after its end. */
export function usedOf({ from, to, start = 0, speed = 1 }: OverItem, duration: number, seconds: number) {
  const first = Math.max(0, Math.min(start, seconds - 0.1))
  return { from: first, to: Math.max(first + 0.1, Math.min(seconds, start + (Math.min(to, duration) - from) * speed)), speed }
}

/** How time passes for them: as in the film. */
export const overClock = (duration: number, fps: number) => ({ start: 0, end: duration, until: duration, speed: 1, at: (t: number) => onFrame(t, fps, 1e-6), of: (t: number) => t })

/** A name none of them has, nor any edit kept from one that went. */
export function freshId(kind: OverKind, taken: readonly string[]) {
  for (let n = 1; ; n++) if (!taken.includes(`${kind}-${n}`)) return `${kind}-${n}`
}

/** The page that draws them, KapeCut's own (public/kc-over.html). */
export const OVER_PAGE = '/kc-over.html'
