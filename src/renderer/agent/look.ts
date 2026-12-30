import { errorText } from '../dom'
import { frameNear } from '../viewer/project-time'
import { editKey } from '../viewer/edits'
import type { Size } from '../viewer/project'
import { readParts } from '../viewer/parts'
import { openScene, type SceneWindow } from '../viewer/scene'
import { isVoiceOf, outOfStep } from '../viewer/sounds'
import { momentAt, playStrip, stripOf } from '../viewer/strips'
import type { Fault, Seen } from './film'
import type { LookAt, LookJob } from './look-job'
import { heavy, jumpIn, linesOf, wordFaults, type Slow, type Word } from './look-rules'

// KapeCut draws the film for the AI that made it, which can start no browser (#118, ADR 0021). This runs in a hidden window (look-page.ts), so the editor
// goes on meanwhile; each Scene opens once more in a page of its own there. Pure rules: look-rules.ts.

const LIMIT = 15_000 // ms, as for a Scene to open
const PICTURES = 6
export const LATE = 100 // ms
const SIDE = 270 // px, the shorter side of a picture on the sheet

/** Lets the page live between two draws. Not a timer, which a hidden window slows to one a second. */
const breathe = () => new Promise<void>((done) => {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = () => (port1.close(), done())
  port2.postMessage(0)
})
const within = <T>(work: Promise<T>, what: string) => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error(`${what} never finished (waited ${LIMIT / 1000} s)`)), LIMIT)))]).finally(() => clearTimeout(timer))
}

const seconds = new WeakMap<object, [string, number][]>()
/** Notes which second of a clip a page that is looked at asks for, to compare it with the clip's voice. */
export function watched<T extends { frameAt(t: number): unknown }>(video: T, url: string, from?: Window): T {
  const asked = from && seconds.get(from)
  if (!asked) return video
  const own = video.frameAt.bind(video)
  return Object.assign(video, { frameAt: (t: number) => (asked.push([url, t]), own(t)) })
}

const seeThrough = (style: unknown) => {
  if (typeof style !== 'string') return 0.5 // a gradient or a pattern: it may be
  if (/^#[0-9a-f]{6}$/i.test(style)) return 1 // how the canvas gives an opaque colour back
  return Number(/([\d.]+)\)$/.exec(style)?.[1] ?? 1)
}
/** Writes down the words a page draws on its canvas, but for those it covers again. Words behind a mask are left out: how much of them shows is not known. */
function readWords(win: Window & typeof globalThis, canvas: HTMLCanvasElement) {
  const proto = win.CanvasRenderingContext2D.prototype
  let words: (Word & { corners: DOMPoint[] })[] = []
  let masked = [false]
  const mine = (g: CanvasRenderingContext2D) => g.canvas === canvas
  const placed = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    const m = g.getTransform()
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => m.transformPoint({ x: a, y: b }))
  }
  const boxOf = (points: DOMPoint[]) => {
    const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)]
    const [x, y] = [Math.min(...xs), Math.min(...ys)]
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  const around = (name: keyof CanvasRenderingContext2D, see: (g: CanvasRenderingContext2D, args: any[]) => void) => {
    const own = proto[name] as (...args: unknown[]) => unknown
    ;(proto as unknown as Record<string, unknown>)[name] = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      const result = own.apply(this, args)
      if (mine(this)) try {
        see(this, args)
      } catch {} // the page draws on, whatever is not understood of it
      return result
    }
  }
  const text = (style: 'fillStyle' | 'strokeStyle') => (g: CanvasRenderingContext2D, [said, x, y, most]: any[]) => {
    if (masked.at(-1) || g.globalAlpha * seeThrough(g[style]) < 0.3) return
    const m = g.measureText(String(said))
    const wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
    const k = typeof most === 'number' && m.width > most ? most / m.width : 1
    const corners = placed(g, x - m.actualBoundingBoxLeft * k, y - m.actualBoundingBoxAscent, wide * k, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
    const t = g.getTransform()
    words.push({ text: String(said), corners, box: boxOf(corners), size: (Number(/([\d.]+)px/.exec(g.font)?.[1]) || 16) * Math.hypot(t.c, t.d) })
  }
  const covers = (hides: (w: (typeof words)[number]) => boolean) => void (words = words.filter((w) => !hides(w)))
  const rectCovers = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    const b = boxOf(placed(g, Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h)))
    covers(({ box }) => box.x >= b.x - 1 && box.y >= b.y - 1 && box.x + box.w <= b.x + b.w + 1 && box.y + box.h <= b.y + b.h + 1)
  }
  const solid = (g: CanvasRenderingContext2D) => !masked.at(-1) && g.globalCompositeOperation === 'source-over' && g.globalAlpha > 0.95
  around('save', () => masked.push(masked.at(-1)!))
  around('restore', () => masked.length > 1 && masked.pop())
  around('clip', () => (masked[masked.length - 1] = true))
  around('fillText', text('fillStyle'))
  around('strokeText', text('strokeStyle'))
  around('clearRect', (g, [x, y, w, h]) => rectCovers(g, x, y, w, h))
  around('fillRect', (g, [x, y, w, h]) => solid(g) && seeThrough(g.fillStyle) > 0.95 && rectCovers(g, x, y, w, h))
  around('drawImage', (g, [image, ...n]) => solid(g) && (n.length === 8 ? rectCovers(g, n[4], n[5], n[6], n[7]) : rectCovers(g, n[0], n[1], n[2] ?? image.displayWidth ?? image.width, n[3] ?? image.displayHeight ?? image.height)))
  around('fill', (g, args) => {
    if (!solid(g) || seeThrough(g.fillStyle) <= 0.95) return
    const path = args[0] instanceof win.Path2D ? args[0] : undefined
    covers(({ corners }) => corners.every((p) => (path ? g.isPointInPath(path, p.x, p.y) : g.isPointInPath(p.x, p.y))))
  })
  return { fresh: () => ((words = []), (masked = [false])), lines: () => linesOf(words) }
}

/** Counts what a page draws the slow way, on any canvas of its own. */
function readSlow(win: Window & typeof globalThis) {
  let slow: Slow = { soft: 0, large: 0 }
  const wide = (g: CanvasRenderingContext2D, [image, ...n]: any[]) => {
    if (g.imageSmoothingQuality !== 'high' || !g.imageSmoothingEnabled) return false
    const m = g.getTransform()
    const [from, to] = n.length === 8 ? [n[2] * n[3], n[6] * n[7]] : [image.width * image.height, (n[2] ?? image.width) * (n[3] ?? image.height)]
    const area = Math.abs(to * (m.a * m.d - m.b * m.c))
    return area > Math.abs(from) * 1.1 && area > (g.canvas.width * g.canvas.height) / 4
  }
  for (const proto of [win.CanvasRenderingContext2D.prototype, win.OffscreenCanvasRenderingContext2D.prototype] as CanvasRenderingContext2D[])
    for (const name of ['fillText', 'strokeText', 'fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage'] as const) {
      const own = proto[name] as (...args: unknown[]) => void
      ;(proto as unknown as Record<string, unknown>)[name] = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
        if (this.filter !== 'none') slow.soft++
        else if (name === 'drawImage' && wide(this, args)) slow.large++
        return own.apply(this, args)
      }
    }
  return () => [slow, (slow = { soft: 0, large: 0 })][0]
}

function small(canvas: HTMLCanvasElement, w: number, h: number) {
  const g = Object.assign(new OffscreenCanvas(w, h)).getContext('2d', { willReadFrequently: true })!
  g.drawImage(canvas, 0, 0, w, h)
  return g.getImageData(0, 0, w, h).data
}
const flat = (d: Uint8ClampedArray) => {
  let [low, high] = [[255, 255, 255], [0, 0, 0]]
  for (let i = 0; i < d.length; i++) if (i % 4 < 3) (low[i % 4] = Math.min(low[i % 4], d[i])), (high[i % 4] = Math.max(high[i % 4], d[i]))
  return high.every((v, i) => v - low[i] < 12)
}
const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / (a.length * 0.75)

/** Draws the whole film, a Scene at a time, and says what is wrong with it. One Seen for each Strip that shows, in order; all of a Scene is said at its first. */
export async function lookAt(job: LookJob, urlOf: (file: string) => string, at: (at: LookAt) => void): Promise<Seen[]> {
  const seen: Seen[] = []
  const strips = job.scenes.map(stripOf).filter((s) => !s.off)
  for (const [i, strip] of strips.entries()) {
    at({ file: strip.file, n: i + 1, of: strips.length })
    seen.push(await lookAtOne(job, urlOf(strip.file), strip, seen.every((s) => s.file !== strip.file), !i, job.look.jumps[i] ?? []))
  }
  return seen
}

async function lookAtOne(film: LookJob, url: string, strip: ReturnType<typeof stripOf>, whole: boolean, first: boolean, cuts: number[]): Promise<Seen> {
  const { file } = strip
  const { size, fps } = film
  const out: Seen = { file, total: null, frames: 0, faults: [], notes: [], jumps: [], picture: null }
  const broken = (why: string) => out.faults.push({ kind: 'broken', scene: file, why })
  const frame = Object.assign(document.createElement('iframe'), { className: 'export', width: String(size.w), height: String(size.h) })
  try {
    const head = await fetch(url, { method: 'HEAD' })
    if (!head.ok) throw new Error(head.status === 404 ? 'The file is not there' : 'The file could not be read')
    document.body.append(frame) // its empty page loads at once, so what is waited for comes after
    const loaded = new Promise<unknown>((r) => frame.addEventListener('load', r, { once: true }))
    // Asked for by the clips it opens, some of them before it has loaded.
    const asked: [string, number][] = []
    seconds.set(frame.contentWindow!, asked) // the same object once the page is in it
    frame.src = `${url}?look=${Date.now()}`
    await within(loaded, 'Loading the page')
    const win = frame.contentWindow as Window & typeof globalThis & SceneWindow
    const canvas = win.document.getElementById('c') as HTMLCanvasElement | null
    const words = canvas && readWords(win, canvas)
    const slow = readSlow(win)
    const { total } = await openScene(win, size)
    out.total = total
    const play = playStrip(strip, total, fps)
    out.frames = play.frames
    if (!canvas || !words) return out
    const draw = async (t: number) => {
      words.fresh()
      asked.length = 0
      await within(Promise.resolve(win.renderAt!(Math.max(0, Math.min(t, total)))), `renderAt(${t.toFixed(2)})`)
      await breathe()
    }
    const [w, h] = size.w > size.h ? [64, Math.max(1, Math.round((64 * size.h) / size.w))] : [Math.max(1, Math.round((64 * size.w) / size.h)), 64]

    // Where the video to follow cuts inside this Scene.
    for (const cut of cuts) {
      const from = Math.max(1, frameNear(cut, fps) - 6)
      const shots: Uint8ClampedArray[] = []
      for (let f = from - 1; f <= from + 11 && f < play.frames; f++) await draw(momentAt(play, f / fps, fps)), shots.push(small(canvas, w, h))
      const at = shots.length > 1 ? jumpIn(shots.slice(1).map((s, i) => apart(shots[i], s))) : undefined
      if (at !== undefined) out.jumps.push((from + at) / fps)
    }
    if (!whole) return out

    let problems: string[]
    let parts: ReturnType<typeof readParts>['parts'] = []
    try {
      ;({ parts, problems } = readParts(win.PARTS, { total, size, ids: !!win.kcParts?.live }))
    } catch {
      problems = ['PARTS could not be read']
    }
    problems.slice(0, 5).forEach(broken)

    const step = Math.max(0.2, total / 40)
    const samples: { t: number; lines: Word[] }[] = []
    const pictures: Slow[] = []
    let [empty, opensEmpty] = [0, false]
    slow()
    for (let i = 0; i * step < Math.max(total, 0.01); i++) {
      await draw(i * step)
      samples.push({ t: i * step, lines: words.lines() })
      pictures.push(slow())
      if (!flat(small(canvas, w, h))) continue
      empty++
      if (!i) opensEmpty = true
    }
    if (empty === samples.length) out.faults.push({ kind: 'blank', scene: file, why: `Nothing is seen from its start to its end, ${total} s: one flat colour` })
    else if (first && opensEmpty) out.notes.push('The film opens on an empty picture: something should be there from the first Frame')
    const { edits } = film.given[editKey(file)]
    const said = wordFaults(file, samples, { size, platforms: film.platforms, mine: parts.flatMap((p) => (p.id && p.box && Object.hasOwn(edits, p.id) ? [p.box] : [])) })
    out.faults.push(...said.faults)
    out.notes.push(...said.notes)
    const much = heavy(pictures)
    if (much) out.notes.push(much)

    for (const voice of film.audio.filter((a) => isVoiceOf(a, file))) {
      const length = film.lengths[voice.file]
      const long = Math.min(voice.to ?? Infinity, length ?? Infinity) - (voice.from ?? 0)
      const end = Math.min(long === Infinity ? total - voice.start : long, total - voice.start)
      for (const into of [2 / fps, end / 2, end - 3 / fps]) {
        if (into < 0 || voice.start + into < 0) continue
        await draw(voice.start + into)
        const why = outOfStep(voice, voice.start + into, asked, fps, length)
        if (!why) continue
        out.faults.push({ kind: 'voice', scene: file, why })
        break
      }
    }
    if (film.look.pictures) out.picture = await sheet(canvas, draw, size, Array.from({ length: PICTURES }, (_, i) => momentAt(play, (Math.max(0, play.frames - 1) * i) / (PICTURES - 1) / fps, fps)))
  } catch (e) {
    broken(errorText(e))
  } finally {
    setTimeout(() => frame.remove(), LATE) // what it logged last is told by then, and as its own
  }
  return out
}

/** Frames of a Scene side by side, the Scene time under each. */
async function sheet(canvas: HTMLCanvasElement, draw: (t: number) => Promise<void>, size: Size, times: number[]) {
  const k = Math.min(1, SIDE / Math.min(size.w, size.h))
  const [w, h] = [Math.round(size.w * k), Math.round(size.h * k)]
  const cols = w > h ? 3 : times.length
  const [gap, line] = [6, 24]
  const to = new OffscreenCanvas(cols * (w + gap) - gap, Math.ceil(times.length / cols) * (h + line))
  const g = to.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, to.width, to.height)
  g.font = '16px sans-serif'
  g.textBaseline = 'middle'
  for (const [i, t] of times.entries()) {
    await draw(t)
    const [x, y] = [(i % cols) * (w + gap), Math.floor(i / cols) * (h + line)]
    g.drawImage(canvas, x, y, w, h)
    g.fillStyle = '#000'
    g.fillText(`${t.toFixed(2)} s`, x + 4, y + h + line / 2)
  }
  return new Uint8Array(await (await to.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer())
}
