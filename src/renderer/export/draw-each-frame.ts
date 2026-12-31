import type { Frames } from '../timeline/range'
import type { Mix } from '../viewer/joins'
import type { SceneLayout } from '../viewer/scene-layout'

/** A Scene page open for the Export. */
export type Scene = { renderAt: (t: number) => unknown }

type Options<S extends Scene> = {
  /** The film, from the lengths the open pages report. */
  layout: SceneLayout
  /** The one page of a Scene, however many Strips it has. */
  page: (file: string) => S
  /** Draws the two moments of a join as one picture (viewer/joins.ts). Left out: a film without joins. */
  mix?: (mix: Mix, page: (file: string) => S) => Promise<S>
  /** What lies over the film: ready draws it at Project time t, lay puts it over the picture of the Scenes. Left out: nothing does. */
  over?: { ready: (t: number) => unknown; lay: (scene: S) => S }
  fps: number
  /** Only these Frames of it. Left out: the whole film. */
  range?: Frames
  /** Encodes what scene's canvas shows now as the Frame at time t of the video lasting d seconds. */
  add: (scene: S, t: number, d: number) => Promise<unknown>
  signal: AbortSignal
  onProgress: (done: number) => void
}

/**
 * Draws every Frame of the film in order and hands each to the encoder as one video. Whole-video Frame n is Project time
 * n / fps (less where a range starts), and the layout says which Scene shows then and at which Scene time, or which two at a join, as for the viewer.
 * The canvas is captured right after renderAt resolves, with no task in between, so a WebGL canvas without
 * preserveDrawingBuffer still holds the Frame, as long as renderAt resolves in the task that drew (ADR 0001).
 */
export async function drawEachFrame<S extends Scene>({ layout, page, mix, over, fps, range, add, signal, onProgress }: Options<S>) {
  const { frames } = layout
  if (!(frames >= 1)) throw new Error('Video has no length: set window.TOTAL to each Scene\'s duration in seconds')
  const [from, to] = range ? [range.from, Math.min(range.to, frames)] : [0, frames]
  if (from >= to) throw new Error('The range is past the end of the film')
  for (let n = from; n < to; n++) {
    signal.throwIfAborted()
    await over?.ready(n / fps) // first, as the picture of a Scene may be gone after a wait
    const { file, sceneTime } = layout.locate(n / fps)
    const both = mix && layout.mixAt(n / fps)
    const scene = both ? await mix(both, page) : page(file)
    if (!both) await scene.renderAt(sceneTime)
    await add(over ? over.lay(scene) : scene, (n - from) / fps, 1 / fps)
    onProgress((n + 1 - from) / (to - from))
  }
}
