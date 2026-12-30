import { nearest, openVideo } from '../video/kc-video'
import type { AheadAnswer, AheadAsk, AheadBridge, Given } from './ahead-job'
import { projectUrl, scaleSize } from './project'
import { openScene, setEdits, type SceneWindow } from './scene'

// The page of the hidden window that draws the film ahead of Play (ADR 0025, src/main/ahead-window.ts). It takes the bridge before any Scene loads.
const bridge = (window as unknown as { kapecutLook: { take(): { ahead: AheadBridge } } }).kapecutLook.take().ahead

const LIMIT = 15_000 // ms, as for a Scene to open
const PAGES = 2 // open at once, for a join: a Scene may hold a WebGL context, of which there are few
const LIGHT = 0.5 // of a Frame's time at most, drawn at full size, for a Scene that needs no pictures: a join draws two
const QUALITY = 0.85

type Page = { file: string; v: number; scale: number; frame: HTMLIFrameElement; win: SceneWindow; canvas: HTMLCanvasElement; total: number; given: Given; said: string }
let pages: Page[] = [] // the one used last at the end
let opening: { file: string; given: Given } | undefined
let fps = 30

// What a Scene asks the page around it for (ADR 0007, 0015): the same as in the editor.
Object.assign(window, {
  kapecutVideo: (url: string) => openVideo(url, nearest(fps)),
  kapecutEdits: (href: string) => {
    const file = decodeURIComponent(new URL(href).pathname.replace(/^\/project\//, ''))
    const given = opening?.file === file ? opening.given : pages.filter((p) => p.file === file).at(-1)?.given
    return given && { size, edits: given.edits, captions: given.captions }
  },
})
let size: AheadAsk['size']

const within = <T>(work: Promise<T>) => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('It never finished drawing')), LIMIT)))]).finally(() => clearTimeout(timer))
}
const shut = (page: Page) => {
  pages = pages.filter((p) => p !== page)
  page.frame.remove()
}

async function pageOf(ask: AheadAsk): Promise<Page> {
  const said = JSON.stringify([ask.given.edits, ask.given.captions])
  for (const old of pages.filter((p) => p.file === ask.file && p.v !== ask.v)) shut(old)
  const there = pages.find((p) => p.file === ask.file && p.scale === ask.scale)
  if (there) {
    pages = [...pages.filter((p) => p !== there), there]
    if (there.said !== said) {
      Object.assign(there, { given: ask.given, said })
      setEdits(there.win, ask.given.edits, ask.given.captions)
    }
    return there
  }
  while (pages.length >= PAGES) shut(pages[0])
  const { w, h } = scaleSize(ask.size, ask.scale)
  const frame = Object.assign(document.createElement('iframe'), { width: String(w), height: String(h) })
  try {
    opening = { file: ask.file, given: ask.given }
    document.body.append(frame)
    const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }))
    frame.src = `${projectUrl(ask.file)}?scale=${ask.scale}&v=${Date.now()}`
    await within(loaded)
    frame.contentWindow!.performance.setResourceTimingBufferSize(5000)
    const win = frame.contentWindow as unknown as SceneWindow
    const { total } = await openScene(win, ask.size, 0, ask.scale)
    const page = { file: ask.file, v: ask.v, scale: ask.scale, frame, win, canvas: win.document.getElementById('c') as unknown as HTMLCanvasElement, total, given: ask.given, said }
    pages.push(page)
    return page
  } catch (e) {
    frame.remove()
    throw e
  } finally {
    opening = undefined
  }
}

const pixel = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
/** ms until all that was drawn on it is there. */
const waits = (canvas: HTMLCanvasElement) => {
  const from = performance.now()
  pixel.drawImage(canvas, 0, 0, 1, 1)
  pixel.getImageData(0, 0, 1, 1)
  return performance.now() - from
}

/** Whether the Scene would draw each of these moments in time at its full size, by what they take here. */
async function isLight(page: Page, ask: AheadAsk, times: number[]) {
  const most = (LIGHT * 1000) / ask.fps
  let over = 0
  if (times.length) await within(Promise.resolve(page.win.renderAt!(Math.min(times[0], page.total)))) // the first one takes longer
  waits(page.canvas)
  for (const at of times) {
    const from = performance.now()
    await within(Promise.resolve(page.win.renderAt!(Math.min(at, page.total))))
    const script = performance.now() - from
    const card = Math.max(0, waits(page.canvas) - waits(page.canvas)) // reading back takes time too
    if (script + card / ask.scale ** 2 > most && ++over > 1) return false
  }
  return true
}

let copy: OffscreenCanvas | undefined
/** What a Scene leaves clear shows the page behind its canvas, and behind that the Stage. */
const ground = (page: Page) => {
  const doc = page.frame.contentDocument!
  return [doc.documentElement, doc.body].map((el) => page.frame.contentWindow!.getComputedStyle(el).backgroundColor).filter((c) => c && !/, 0\)$|^transparent$/.test(c)).at(-1) ?? page.given.ground
}
async function picture(page: Page, at: number) {
  await within(Promise.resolve(page.win.renderAt!(Math.min(at, page.total))))
  const { width: w, height: h } = page.canvas
  if (copy?.width !== w || copy.height !== h) copy = new OffscreenCanvas(w, h)
  const g = copy.getContext('2d', { alpha: false })!
  g.fillStyle = ground(page)
  g.fillRect(0, 0, w, h)
  g.drawImage(page.canvas, 0, 0) // in the task that drew it: a WebGL canvas is empty later (ADR 0001)
  return new Uint8Array(await (await copy.convertToBlob({ type: 'image/jpeg', quality: QUALITY })).arrayBuffer())
}

async function answer(ask: AheadAsk): Promise<AheadAnswer> {
  ;({ fps, size } = ask)
  Object.assign(window, { kapecutPiece: ask.piece }) // src/preload/look.ts reads it at each stroke
  let page: Page | undefined
  try {
    page = await pageOf(ask)
    return 'judge' in ask ? { light: await isLight(page, ask, ask.judge) } : { picture: await picture(page, ask.at) }
  } catch (e) {
    return { no: String(e) }
  }
}

/** What the Scene's page says it loaded, for what its pictures are kept under (src/main/ahead-seen.ts). */
const loaded = (file: string) => {
  try {
    return pages.filter((p) => p.file === file).at(-1)!.frame.contentWindow!.performance.getEntriesByType('resource').map((e) => e.name)
  } catch {
    return []
  }
}
let queue: Promise<unknown> = Promise.resolve() // one at a time
bridge.onAsk((id, ask) => (queue = queue.then(async () => (await bridge.turn(id), bridge.answer(id, await answer(ask), loaded(ask.file))))))
