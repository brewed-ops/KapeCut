import type { CutAsk, CutLook } from './cut-out'

// Between main (src/main/cut-out.ts) and the page of the hidden window that works a cut-out out (cut-out-page.ts).

/**
 * What finds the person. A picture goes in as large as `short` for its shorter side, both sides a multiple of `step`, each colour from -1 to 1, and how much of each
 * pixel is the person comes out, 0 to 1. Another model is another one of these, with its files in src/main/cut-out-tools.ts.
 */
export const MODEL = { file: 'person.onnx', short: 512, step: 32 }
/** What runs it, under its maker's own names: the first loads the others by them. */
export const ENGINE = ['ort.webgpu.min.mjs', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']

/** Seconds in one piece: what a crash costs at most. */
export const PIECE = 5

/** Of one piece. frames: in it. nobody: of them, without a person. near, jumps: its edge (mask.ts). */
export type PieceSeen = { seconds: number; frames: number; nobody: number; near: number; jumps: number }
/** look: a still first, and a wait for go. pieces: how many are there already. processor: the graphics card is not to be used. */
export type CutJob = Pick<CutAsk, 'file' | 'from' | 'to' | 'fps'> & { look: boolean; pieces: number; processor: boolean }

export type CutNews =
  | { kind: 'looked'; look: CutLook }
  | { kind: 'nobody' }
  | { kind: 'at'; done: number; left?: number }
  | { kind: 'piece'; n: number; data: Uint8Array; seen: PieceSeen }
  /** Of the whole file, once all pieces are there. */
  | { kind: 'write'; data: Uint8Array; position: number }
  /** `fps` is as in CutOut. */
  | { kind: 'done'; from: number; to: number; fps?: number }
  | { kind: 'wrong'; why: string }

export type CutBridge = {
  job(): Promise<CutJob>
  /** Resolves once main has dealt with it: a piece is on the disk then. */
  tell(news: CutNews): Promise<void>
  /** Resolves when the user wants it. */
  go(): Promise<void>
}
