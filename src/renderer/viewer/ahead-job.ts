import type { ShippedFont } from '../over/fonts'
import type { SceneEdits } from './edits'
import type { Size } from './project'

/** What the page around a Scene gives it (ADR 0015). ground: what shows where its canvas is clear. fonts: the files of the film's Brand. */
export type Given = { edits: SceneEdits; captions: object[]; ground: string; fonts?: ShippedFont[] }

/** One thing the hidden window is asked for (ADR 0025), as plain data. v: another one each time the Scene's page may be different. */
export type AheadAsk = {
  file: string
  v: number
  given: Given
  size: Size
  scale: number
  fps: number
  /** ms of the graphics card it takes at once before the editor gets its turn; 0: a whole picture. */
  piece: number
  /** A small one for now, which another takes the place of: not kept on disk. */
  quick: boolean
} & ({ at: number } | { judge: number[] })

/**
 * picture: the JPEG of that moment. light: whether the Scene draws in time by itself, so it needs no pictures. no: this moment (or, when judging,
 * this Scene) cannot be drawn there.
 */
export type AheadAnswer = { picture: Uint8Array<ArrayBuffer> } | { light: boolean } | { no: string }

/** What is kept on disk of a Scene as it is now: its pictures by Scene time (`atKey`). light: it needs none. */
export type AheadKept = { light: boolean; pictures: { at: string; bytes: Uint8Array<ArrayBuffer> }[] }
/** A Scene time as pictures are kept under it. */
export const atKey = (at: number) => at.toFixed(5)

/** What the preload gives the page of that window (src/preload/look.ts). */
export type AheadBridge = {
  onAsk(cb: (id: number, ask: AheadAsk) => void): void
  /** page: the Scene's page that drew it, by the number in its address (src/main/ahead-seen.ts). undefined: none opened. */
  answer(id: number, answer: AheadAnswer, page?: number): void
}
