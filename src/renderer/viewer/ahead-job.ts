import type { SceneEdits } from './edits'
import type { Size } from './project'

/** What the page around a Scene gives it (ADR 0015). ground: what shows where its canvas is clear. */
export type Given = { edits: SceneEdits; captions: object[]; ground: string }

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
} & ({ at: number } | { judge: number[] })

/**
 * picture: the JPEG of that moment. light: whether the Scene draws in time by itself, so it needs no pictures. no: this moment (or, when judging,
 * this Scene) cannot be drawn there.
 */
export type AheadAnswer = { picture: Uint8Array<ArrayBuffer> } | { light: boolean } | { no: string }

/** What the preload gives the page of that window (src/preload/look.ts). */
export type AheadBridge = { onAsk(cb: (id: number, ask: AheadAsk) => void): void; answer(id: number, answer: AheadAnswer): void }
