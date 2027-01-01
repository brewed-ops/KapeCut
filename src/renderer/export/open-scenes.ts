import { errorText } from '../dom'
import { projectUrl, type Size } from '../viewer/project'
import { canvasIn, openScene, type SceneWindow } from '../viewer/scene'

/** A Scene page to draw a film from. total: the length the page itself reports. */
export type OpenScene = { canvas: HTMLCanvasElement; renderAt: (t: number) => unknown; total: number; rest?: () => void }
/** By Scene file. */
export type OpenScenes = { scenes: Map<string, OpenScene>; close(): void }

/** A Scene page's output canvas and renderAt (ADR 0001), or null when it has lost either. */
export function drawable(frame: HTMLIFrameElement, total: number): OpenScene | null {
  const canvas = frame.contentDocument && canvasIn(frame.contentDocument)
  const win = frame.contentWindow as unknown as SceneWindow | null
  const renderAt = win?.renderAt
  return canvas && typeof renderAt === 'function' ? { canvas, renderAt, total, rest: () => win?.rest?.() } : null
}

/**
 * Opens each Scene again, one after another, in a hidden page of its own at ?scale=, so the Export draws every Frame at
 * the Export resolution rather than upscaling. Each page reads its Scene file as it is now. close() removes them.
 * shortcut: every Scene has two pages while exporting (WebGL Scenes hold two contexts each; main/index.ts lets a window keep 64);
 * open one at a time during the encode if films of 30 such Scenes and more lose theirs, once saves can be held back for it.
 * url: where a page is, when it is not the film's own (a Template being saved, #85).
 */
export async function openScenes(size: Size, files: string[], resolution: Size & { scale: number }, signal: AbortSignal, url = projectUrl): Promise<OpenScenes> {
  const frames: HTMLIFrameElement[] = []
  const close = () => frames.forEach((f) => f.remove())
  // Cancel stops the wait at once; a page still opening is removed and its own timeout settles unseen.
  const cancelled = new Promise<never>((_, fail) => signal.addEventListener('abort', () => fail(new Error('Export cancelled')), { once: true }))
  const open = async () => {
    const scenes: OpenScenes['scenes'] = new Map()
    for (const file of files) {
      signal.throwIfAborted()
      const frame = Object.assign(document.createElement('iframe'), { className: 'export', width: String(resolution.w), height: String(resolution.h) })
      frame.dataset.export = file
      frames.push(frame)
      document.body.append(frame)
      const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }))
      frame.src = `${url(file)}?scale=${resolution.scale}&v=${Date.now()}` // ?v=: never a cached copy from before a save
      await loaded
      // One at a time, so each Scene gets openScene's whole 15 s however many there are.
      const { total } = await openScene(frame.contentWindow as unknown as SceneWindow, size, 0, resolution.scale).catch((e) =>
        Promise.reject(new Error(`${file}: ${errorText(e)}`)),
      )
      const scene = drawable(frame, total)
      if (!scene) throw new Error(`${file}: Scene lost its canvas#c or renderAt`)
      scene.rest?.() // until the film gets there: a hundred of them in 4K are more than a computer has
      scenes.set(file, scene)
    }
    return scenes
  }
  try {
    return { scenes: await Promise.race([open(), cancelled]), close }
  } catch (e) {
    close()
    throw e
  }
}
