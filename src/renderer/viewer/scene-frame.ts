import { pointTimes } from '../timeline/point-edits'
import { merge, type SceneEdits } from './edits'
import { projectUrl, scaleSize, type Size } from './project'
import { askedOutside, canvasIn, NO_CANVAS, openScene, ownValues, sceneBeats, sceneParts, setEdits, type SceneWindow } from './scene'
import type { ScenePage } from './scene-pages'
import { smallCopy } from './small'

export type SceneFrame = ScenePage & {
  frame: HTMLIFrameElement
  readonly win: SceneWindow
  /** The Scene's output canvas (ADR 0001), as the DOM element, so it can be drawn from. null when the page has none. */
  canvas(): HTMLCanvasElement | null
  /** Once the graphics card has drawn what the canvas was given: the Scene's script is done long before. A second at most. */
  painted(): Promise<unknown>
}

const loaded = (frame: HTMLIFrameElement) => new Promise((r) => frame.addEventListener('load', r, { once: true }))
const inFrame = (frame: HTMLIFrameElement) => frame.contentWindow as unknown as SceneWindow

/** A Scene's page in an iframe. now: its hand edits and captions as they are. src: where it is, when it is no file of the Project. */
export function sceneFrame(file: string, size: Size, now: () => { edits: SceneEdits; captions: object[] }, src = projectUrl(file)): SceneFrame {
  const frame = Object.assign(document.createElement('iframe'), { width: String(size.w), height: String(size.h), allow: "fullscreen 'none'" }) // the screen is for the film, never for a Scene alone
  frame.dataset.scene = file
  const why = (e: unknown) => Promise.reject(askedOutside(inFrame(frame)) ?? e)
  return {
    frame,
    get win() {
      return inFrame(frame)
    },
    canvas: () => canvasIn(inFrame(frame).document),
    async painted() {
      const canvas = canvasIn(inFrame(frame).document)
      if (canvas) await Promise.race([smallCopy(canvas), new Promise((r) => setTimeout(r, 1000))])
    },
    async open(t) {
      const head = await fetch(src, { method: 'HEAD' })
      if (!head.ok) throw new Error(`Scene file ${file} ${head.status === 404 ? 'not found in the Project' : 'could not be read'}`)
      const there = loaded(frame)
      frame.src = `${src}?v=${Date.now()}` // each save a fresh fetch
      await there
      // The canvas is the Scene's output (ADR 0001): show it alone at 0,0, as Export does, whatever the page's own CSS.
      frame.contentDocument?.head.insertAdjacentHTML('beforeend', '<style>html,body{margin:0!important;overflow:hidden!important}#c{display:block}</style>')
      const { total } = await openScene(inFrame(frame), size, t)
      return { total, beats: sceneBeats(inFrame(frame), total) }
    },
    give(total) {
      const win = inFrame(frame)
      const { edits, captions } = now()
      const skipped = setEdits(win, edits, captions)
      const own = ownValues(win)
      const isEdited = (id: string) => Object.hasOwn(edits, id) && Object.hasOwn(own, id) && Object.keys(edits[id]).some((name) => name in own[id])
      const parts = sceneParts(win, total, size).map((p) => {
        if (!p.id || !isEdited(p.id)) return p
        const moves = pointTimes(merge(own[p.id], edits[p.id], { total, size }))
        return { ...p, edited: true as const, ...(moves.length && { moves }) }
      })
      return { parts, skipped }
    },
    draw(t) {
      try {
        const later = inFrame(frame).renderAt?.(t)
        return later && Promise.resolve(later).catch(why)
      } catch (e) {
        throw askedOutside(inFrame(frame)) ?? e
      }
    },
    rest: () => inFrame(frame).rest?.(),
    close: () => frame.remove(),
  }
}

const SMALL = 384 // px, the longest side: twice what is kept, so its edges stay smooth
const SMALL_LATE = 15_000 // ms

/** Small pictures of a Scene at these times, from a page of its own that is as small as they are. null: it cannot be opened small, or its picture says nothing (it threw). */
export async function smallApart(file: string, size: Size, times: readonly number[]): Promise<string[] | null> {
  const scale = SMALL / Math.max(size.w, size.h)
  const { w, h } = scaleSize(size, scale)
  const frame = Object.assign(document.createElement('iframe'), { className: 'export', width: String(w), height: String(h) })
  try {
    document.body.append(frame)
    const there = loaded(frame)
    frame.src = `${projectUrl(file)}?scale=${scale}&v=${Date.now()}`
    await there
    const page = inFrame(frame)
    const copy = () => {
      const canvas = canvasIn(page.document)
      if (!canvas) throw new Error(NO_CANVAS) // a draw may take it out
      return smallCopy(canvas)
    }
    const take = async () => {
      await openScene(page, size, times[0], scale)
      const taken = [copy()]
      for (const at of times.slice(1)) taken.push((await page.renderAt!(at), copy()))
      return Promise.all(taken)
    }
    const made = await Promise.race([take(), new Promise<null>((r) => setTimeout(r, SMALL_LATE, null))]) // the next ones wait for this
    return made?.every(Boolean) ? made : null
  } catch {
    return null
  } finally {
    frame.remove()
  }
}
