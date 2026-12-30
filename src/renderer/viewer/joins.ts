// @ts-expect-error plain JS: it ships in the skill's folder, where the final check draws a join the same way
import * as rules from '../../../skills/kapecut/joins.mjs'
import type { Join } from './strips'

// A join between two Strips (#107, ADR 0013). sceneLayout's mixAt says which two moments show and how far it is; this draws
// them, for the Stage and the Export alike.

type Moment = { scene: number; file: string; sceneTime: number }
/** Two moments at once. p: how far from `out`, the Strip that ends, to `in`, the one that begins: over 0, under 1. */
export type Mix = { join: Join; p: number; out: Moment; in: Moment }
/** x, y, clip: parts of the width and height. (joins.mjs says what each is.) */
export type JoinStep = { side: 'out' | 'in'; x?: number; y?: number; clip?: { x: number; y: number; w: number; h: number }; alpha?: number; cover?: { color: string; alpha: number } }
export const joinSteps: (join: Join, p: number) => JoinStep[] = rules.joinSteps
const paintStep: (g: CanvasRenderingContext2D, w: number, h: number, picture: CanvasImageSource, step: JoinStep) => void = rules.paintStep

type Drawable = { canvas: HTMLCanvasElement | ImageBitmap; renderAt: (t: number) => unknown }

/**
 * Draws joins on a canvas of its own, which the next one draws over. page: the one page of a Scene. Both moments may be of one
 * page, and a WebGL canvas is empty once its page is put on screen (ADR 0001), so each is copied in the task that drew it,
 * before the other draws. One at a time: wait for the last before asking for the next.
 */
export function createMixer() {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { alpha: false })
  return async (mix: Mix, page: (file: string) => Drawable) => {
    if (!g) throw new Error('No 2D canvas for a join')
    for (const [i, step] of joinSteps(mix.join, mix.p).entries()) {
      const { file, sceneTime } = mix[step.side]
      const scene = page(file)
      await scene.renderAt(sceneTime)
      const { width: w, height: h } = scene.canvas
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
      else if (!i) g.clearRect(0, 0, w, h) // a Scene may leave some of its canvas clear
      paintStep(g, w, h, scene.canvas, step)
    }
    return canvas
  }
}
