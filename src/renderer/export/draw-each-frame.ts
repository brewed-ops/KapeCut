import type { Frames } from '../timeline/range'
import type { SceneLayout } from '../viewer/scene-layout'

type Options<P> = {
  /** The film, from the lengths the open pages report. */
  layout: SceneLayout
  /** The whole picture of the film at a Project time (createPicture in viewer/joins.ts). */
  picture: (t: number) => Promise<P>
  fps: number
  /** Only these Frames of it. Left out: the whole film. */
  range?: Frames
  /** Encodes the picture as it is now as the Frame at time t of the video lasting d seconds. */
  add: (picture: P, t: number, d: number) => Promise<unknown>
  signal: AbortSignal
  onProgress: (done: number) => void
  /** This Scene is behind by now, a join with the next one too. It may be drawn again, as another Strip may show it. */
  rest?: (file: string) => void
}

/**
 * Draws every Frame of the film in order and hands each to the encoder as one video. Whole-video Frame n is Project time
 * n / fps (less where a range starts). The picture is captured right after it was drawn, with no task in between, so a WebGL canvas without
 * preserveDrawingBuffer still holds the Frame, as long as its Scene's renderAt resolves in the task that drew (ADR 0001).
 */
export async function drawEachFrame<P>({ layout, picture, fps, range, add, signal, onProgress, rest }: Options<P>) {
  const { frames } = layout
  if (!(frames >= 1)) throw new Error('Video has no length: set window.TOTAL to each Scene\'s duration in seconds')
  const [from, to] = range ? [range.from, Math.min(range.to, frames)] : [0, frames]
  if (from >= to) throw new Error('The range is past the end of the film')
  let [last, now]: (string | null | undefined)[] = []
  for (let n = from; n < to; n++) {
    signal.throwIfAborted()
    const { file } = layout.locate(n / fps)
    if (file !== now) {
      if (last && last !== file) rest?.(last)
      ;[last, now] = [now, file]
    }
    await add(await picture(n / fps), (n - from) / fps, 1 / fps)
    onProgress((n + 1 - from) / (to - from))
  }
}
