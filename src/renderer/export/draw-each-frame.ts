import type { SceneLayout } from '../viewer/scene-layout'

/** A Scene page open for the Export. */
export type Scene = { renderAt: (t: number) => unknown }

type Options<S extends Scene> = {
  /** The film, from the lengths the open pages report. */
  layout: SceneLayout
  /** The one page of a Scene, however many Strips it has. */
  page: (file: string) => S
  fps: number
  /** Encodes what scene's canvas shows now as the Frame at Project time t lasting d seconds. */
  add: (scene: S, t: number, d: number) => Promise<unknown>
  signal: AbortSignal
  onProgress: (done: number) => void
}

/**
 * Draws every Frame of the film in order and hands each to the encoder as one video. Whole-video Frame n is Project time
 * n / fps, and the layout says which Scene shows then and at which Scene time, as for the viewer.
 * The canvas is captured right after renderAt resolves, with no task in between, so a WebGL canvas without
 * preserveDrawingBuffer still holds the Frame, as long as renderAt resolves in the task that drew (ADR 0001).
 */
export async function drawEachFrame<S extends Scene>({ layout, page, fps, add, signal, onProgress }: Options<S>) {
  const { frames } = layout
  if (!(frames >= 1)) throw new Error('Video has no length: set window.TOTAL to each Scene\'s duration in seconds')
  for (let n = 0; n < frames; n++) {
    signal.throwIfAborted()
    const { file, sceneTime } = layout.locate(n / fps)
    const scene = page(file)
    await scene.renderAt(sceneTime)
    await add(scene, n / fps, 1 / fps)
    onProgress((n + 1) / frames)
  }
}
