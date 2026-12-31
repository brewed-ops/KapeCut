import type { SceneEdits } from '../viewer/edits'
import type { ShippedFont } from '../over/fonts'
import type { OverItem } from '../over/over'
import type { OverFilm } from '../viewer/effects'
import type { Audio, Size } from '../viewer/project'
import type { SceneState } from '../viewer/scene-layout'
import type { PlatformId } from '../zone/zone'
import type { Look, Seen } from './film'

/** All a check of the film needs of the editor, as plain data: it is done in a window of its own (ADR 0021). */
export type LookJob = {
  look: Look
  size: Size
  fps: number
  platforms: PlatformId[]
  /** The Strips as the editor lays them out, with the lengths of their Scenes. */
  strips: SceneState[]
  /** The effects over stretches of the film. */
  effects: OverFilm[]
  /** What the user laid over the film (ADR 0031), with the values set by hand. */
  over: { items: OverItem[]; edits: SceneEdits }
  audio: Audio[]
  /** By Scene file (editKey): the user's own values and the captions, which the Scene asks for as it opens. */
  given: Record<string, { edits: SceneEdits; captions: object[] }>
  /** The files of the film's Brand (ADR 0041). */
  fonts?: ShippedFont[]
  /** Seconds of each Audio file that could be read. */
  lengths: Record<string, number>
}
/** Where the check is: at this Scene, the n-th of so many that show. */
export type LookAt = { file: string; n: number; of: number }

/** What the preload gives the page that checks (src/preload/look.ts). */
export type LookBridge = { job(): Promise<LookJob>; at(at: LookAt): void; done(seen: Seen[]): void }
