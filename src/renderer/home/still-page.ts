import { nearest, openVideo } from '../video/kc-video'
import { editKey } from '../viewer/edits'
import { projectUrl, scaleSize } from '../viewer/project'
import { canvasIn, NO_CANVAS, openScene, type SceneWindow } from '../viewer/scene'
import { sceneLayout } from '../viewer/scene-layout'
import { fileOf, stripOf } from '../viewer/strips'
import type { StillJob, StillMade } from './film'

// The page of the hidden window that makes a film's still for Home (ADR 0034, src/main/home/still-window.ts). It takes the bridge before any Scene loads.
const bridge = (window as unknown as { kapecutLook: { take(): { job(): Promise<StillJob>; done(made: StillMade): void } } }).kapecutLook.take()
const job = await bridge.job()
const { size, fps } = job

const SIDE = 480 // px, the longer side: twice what a card shows
const QUALITY = 0.82
const PLAIN = 12 // of 255: a picture whose pixels are no further apart than this shows nothing yet

// What a Scene asks the page around it for (ADR 0007, 0015): the same as in the editor, but for the captions.
Object.assign(window, {
  kapecutVideo: (url: string) => openVideo(url, nearest(fps)),
  kapecutEdits: (href: string) => {
    const { pathname } = new URL(href)
    if (!pathname.startsWith('/project/')) return
    return { size, edits: job.edits[editKey(decodeURIComponent(pathname.slice('/project/'.length)))] ?? {}, captions: [] }
  },
})

/** Opens a Scene small, or as large as it is when it cannot be small, has it used, and closes it. */
async function inScene<T>(file: string, use: (win: SceneWindow, total: number) => T | Promise<T>): Promise<T> {
  const small = Math.min(1, SIDE / Math.max(size.w, size.h))
  for (const scale of small < 1 ? [small, 1] : [1]) {
    const { w, h } = scaleSize(size, scale)
    const frame = Object.assign(document.createElement('iframe'), { width: String(w), height: String(h) })
    try {
      const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }))
      frame.src = `${projectUrl(file)}?scale=${scale}`
      document.body.append(frame)
      await loaded
      const win = frame.contentWindow as unknown as SceneWindow
      const { total } = await openScene(win, size, 0, scale)
      return await use(win, total)
    } catch (e) {
      if (scale === 1) throw e
    } finally {
      frame.remove()
    }
  }
  throw new Error('not reached')
}

/** The Scene at a moment as a JPEG. plain: it is nearly all one colour. */
async function take(win: SceneWindow, at: number) {
  await win.renderAt!(at)
  const canvas = canvasIn(win.document)
  if (!canvas) throw new Error(NO_CANVAS)
  const k = Math.min(1, SIDE / Math.max(canvas.width, canvas.height))
  const copy = new OffscreenCanvas(Math.round(canvas.width * k), Math.round(canvas.height * k))
  const g = copy.getContext('2d', { alpha: false, willReadFrequently: true })!
  const { body, documentElement } = win.document as Document
  g.fillStyle = [documentElement, body].map((el) => getComputedStyle(el).backgroundColor).filter((c) => !/, 0\)$|^transparent$/.test(c)).at(-1) ?? 'black' // behind what the Scene leaves clear
  g.fillRect(0, 0, copy.width, copy.height)
  g.drawImage(canvas, 0, 0, copy.width, copy.height) // in the task that drew it: a WebGL canvas is empty later (ADR 0001)
  const { data } = g.getImageData(0, 0, copy.width, copy.height)
  const light = Array.from({ length: Math.floor(data.length / 28) }, (_, i) => (data[i * 28] + data[i * 28 + 1] + data[i * 28 + 2]) / 3)
  const mean = light.reduce((a, b) => a + b, 0) / light.length
  const plain = Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / light.length) < PLAIN
  return { plain, picture: new Uint8Array(await (await copy.convertToBlob({ type: 'image/jpeg', quality: QUALITY })).arrayBuffer()) }
}

const totals = new Map<string, number>()
for (const file of new Set(job.scenes.filter((s) => !stripOf(s).off).map(fileOf)))
  await inScene(file, (_win, total) => totals.set(file, total)).catch((e) => console.warn(`[kapecut] ${file} does not open:`, e))
const film = sceneLayout(job.scenes.map((s) => ({ ...stripOf(s), ...(totals.has(fileOf(s)) ? { total: totals.get(fileOf(s)) } : { error: 'does not open' }) })), fps)
const whole = [...job.scenes].every((s) => stripOf(s).off || totals.has(fileOf(s)))

// The middle of the first Scene, where its words mostly are; when nothing is to be seen there, further on in the film.
const first = film.rows().find((r) => !r.off && !r.error)
let picture: Uint8Array | undefined
for (const t of first ? [(first.start + first.end) / 2, film.duration / 2, film.duration * 0.75] : []) {
  const { file, sceneTime } = film.locate(t)
  if (!totals.has(file)) continue
  const taken = await inScene(file, (win) => take(win, sceneTime)).catch(() => undefined)
  if (taken) picture = !picture || !taken.plain ? taken.picture : picture
  if (taken && !taken.plain) break
}
bridge.done({ picture, ...(whole && { seconds: film.duration }) })
