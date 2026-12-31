import { brandFaults, logoMissing, watchBrand } from '../brand/kept'
import { errorText } from '../dom'
import { frameNear } from '../viewer/project-time'
import { editKey } from '../viewer/edits'
import { OVER_PAGE, withHand } from '../over/over'
import { createPicture, type Page } from '../viewer/joins'
import type { Size } from '../viewer/project'
import { readParts, type Part } from '../viewer/parts'
import { sceneLayout } from '../viewer/scene-layout'
import { canvasIn, openScene, sceneBeats, type SceneWindow } from '../viewer/scene'
import { isVoiceOf, outOfStep } from '../viewer/sounds'
import { momentAt, playStrip } from '../viewer/strips'
import type { Seen } from './film'
import type { LookAt, LookJob } from './look-job'
import { atRest, heavy, jumpIn, linesOf, whoseWords, wordFaults, type Slow, type Theirs, type Word } from './look-rules'

// KapeCut draws the film for the AI that made it, which can start no browser (#118, ADR 0021). This runs in a hidden window (look-page.ts), so the editor
// goes on meanwhile; each Scene opens once more in a page of its own there. The words are read from the Scene alone, where what was drawn is known; the pictures are the film's own, as the Export has
// them. Pure rules: look-rules.ts.

const LIMIT = 15_000 // ms, as for a Scene to open
const PICTURES = 6
export const LATE = 100 // ms
const FAINT = 0.3 // what is seen less than this hides nothing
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

const kept = new WeakMap<object, ReturnType<typeof watchBrand>>()
/** A Scene's page is there, and none of its scripts has run: what it draws is compared with the film's Brand. */
export const opens = (win: Window) => void kept.set(win, watchBrand(win))

const seeThrough = (style: unknown) => {
  if (typeof style !== 'string') return 0.5 // a gradient or a pattern: it may be
  if (/^#[0-9a-f]{6}$/i.test(style)) return 1 // how the canvas gives an opaque colour back
  return Number(/([\d.]+)\)$/.exec(style)?.[1] ?? 1)
}
const right = (b: Word['box']) => b.x + b.w
/** Whether a plate is that of a caption, which lies around the middle of its place: what it hides of the AI's words is a fault, not a way to take them off. */
const ofCaption = (plate: Word['box'], theirs: Theirs[]) =>
  theirs.some(({ by, box: b }) => by === 'caption' && Math.abs(plate.x + right(plate) - b.x - right(b)) < 4 && Math.abs(plate.y * 2 + plate.h - b.y * 2 - b.h) < 4 && plate.w < b.w * 1.1)
/**
 * Writes down the words a page draws on its canvas, but for those it covers again. Words behind a mask are left out: how much of them shows is not known.
 * all: on each canvas of that size, covered or not, as KapeCut's own page draws a thing apart that comes in or goes.
 */
function readWords(win: Window & typeof globalThis, canvas: HTMLCanvasElement, all = false) {
  const proto = win.CanvasRenderingContext2D.prototype
  let words: (Word & { corners: DOMPoint[] })[] = []
  let masked = [false]
  let theirs: Theirs[] = []
  const mine = (g: CanvasRenderingContext2D) => g.canvas === canvas || (all && g.canvas.width === canvas.width && g.canvas.height === canvas.height)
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
    if (masked.at(-1) || g.globalAlpha * seeThrough(g[style]) < FAINT) return
    const m = g.measureText(String(said))
    const wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
    const k = typeof most === 'number' && m.width > most ? most / m.width : 1
    const corners = placed(g, x - m.actualBoundingBoxLeft * k, y - m.actualBoundingBoxAscent, wide * k, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
    const t = g.getTransform()
    words.push({ text: String(said), corners, box: boxOf(corners), size: (Number(/([\d.]+)px/.exec(g.font)?.[1]) || 16) * Math.hypot(t.c, t.d) })
  }
  const covers = (hides: (w: (typeof words)[number]) => boolean) => void (all || (words = words.filter((w) => !hides(w))))
  const rectCovers = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    const b = boxOf(placed(g, Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h)))
    if (ofCaption(b, theirs)) return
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
  return {
    /** Before each draw, with what of the user is there then. */
    fresh: (now: Theirs[] = []) => ((words = []), (masked = [false]), (theirs = now)),
    lines: () => linesOf(whoseWords(words, theirs)),
  }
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

type Live = { at?(id: string, t: number): Record<string, unknown> | undefined }
type SceneWin = Window & typeof globalThis & SceneWindow
const isBox = (v: Record<string, unknown> | undefined): v is Record<string, unknown> & Word['box'] => !!v && [v.x, v.y, v.w, v.h].every((n) => typeof n === 'number')
/** The place of a Part at a moment, turned ones with all they reach. */
function placeOf({ x, y, w, h, turn }: Word['box'] & { turn?: unknown }): Word['box'] {
  const a = ((Number(turn) || 0) * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))]
  const [wide, high] = [w * cos + h * sin, w * sin + h * cos]
  return { x: x + (w - wide) / 2, y: y + (h - high) / 2, w: wide, h: high }
}
const valuesIn = (win: SceneWindow, id: string, t: number) => (win.kcParts?.live as Live | undefined)?.at?.(id, t)

type Opened = Page & { win: SceneWin; total: number; words: ReturnType<typeof readWords>; slow: ReturnType<typeof readSlow>; asked: [string, number][] }
/** Opens a page of the film with all it draws written down. */
async function openPage(url: string, size: Size, frame: HTMLIFrameElement, all = false): Promise<Opened | { total: number }> {
  const head = await fetch(url, { method: 'HEAD' })
  if (!head.ok) throw new Error(head.status === 404 ? 'The file is not there' : 'The file could not be read')
  document.body.append(frame) // its empty page loads at once, so what is waited for comes after
  const loaded = new Promise<unknown>((r) => frame.addEventListener('load', r, { once: true }))
  // Asked for by the clips it opens, some of them before it has loaded.
  const asked: [string, number][] = []
  seconds.set(frame.contentWindow!, asked) // the same object once the page is in it
  frame.src = `${url}?look=${Date.now()}`
  await within(loaded, 'Loading the page')
  const win = frame.contentWindow as SceneWin
  const canvas = canvasIn(win.document)
  const words = canvas && readWords(win, canvas, all)
  const slow = readSlow(win)
  const { total } = await openScene(win, size)
  return canvas && words ? { win, canvas, total, words, slow, asked, renderAt: (t) => win.renderAt!(t) } : { total }
}

/** Draws the whole film, a Scene at a time, and says what is wrong with it. One Seen for each Strip that shows, in order; all of a Scene is said at its first. */
export async function lookAt(job: LookJob, urlOf: (file: string) => string, at: (at: LookAt) => void): Promise<Seen[]> {
  const seen: Seen[] = []
  const strips = job.strips.flatMap((s, i) => (s.off ? [] : [i]))
  const film = openFilm(job, urlOf)
  const logos = job.over.items.map((o) => o.file ?? '')
  try {
    for (const [n, i] of strips.entries()) {
      const { file } = job.strips[i]
      at({ file, n: n + 1, of: strips.length })
      film.keep(i)
      seen.push(await lookAtOne(job, film, i, seen.every((s) => s.file !== file), !n, job.look.jumps[n] ?? [], logos))
    }
    const none = job.look.brand && !seen.some((s) => s.faults.some((f) => f.kind === 'broken')) && logoMissing(job.look.brand, logos)
    if (none && seen.length) seen.at(-1)!.faults.push({ kind: 'brand', scene: seen.at(-1)!.file, why: none })
  } finally {
    film.close()
  }
  return seen
}

/** The film as it is exported, on pages that are open only while they are needed: a Strip's own, and those of its joins. */
function openFilm(job: LookJob, urlOf: (file: string) => string) {
  const { size, fps } = job
  let strips = job.strips
  let layout = sceneLayout(strips, fps, job.effects)
  const pages = new Map<string, { frame: HTMLIFrameElement; page: Promise<Opened | { total: number }>; there?: Opened }>()
  const newFrame = () => Object.assign(document.createElement('iframe'), { className: 'export', width: String(size.w), height: String(size.h) })
  const drop = (frame: HTMLIFrameElement) => void setTimeout(() => frame.remove(), LATE) // what it logged last is told by then, and as its own
  /** What a page said as it opened is where the film lies from here. */
  const laid = (file: string, now: { total?: number; error?: string }) => {
    strips = strips.map((s) => (s.file === file ? { ...s, error: undefined, ...now } : s))
    layout = sceneLayout(strips, fps, job.effects)
  }
  const open = (file: string) => {
    const has = pages.get(file)
    if (has) return has.page
    const frame = newFrame()
    const page = openPage(urlOf(file), size, frame).then((p) => {
      if ('canvas' in p) one.there = p
      laid(file, 'canvas' in p ? { total: p.total } : { total: p.total, error: 'It has no canvas' })
      return p
    }, (e) => (laid(file, { error: errorText(e) }), Promise.reject(e)))
    const one: { frame: HTMLIFrameElement; page: typeof page; there?: Opened } = { frame, page }
    pages.set(file, one)
    return page
  }

  // What the user laid over the film. One that cannot be shown is told to the user in the editor; the AI has no part in it.
  const items = withHand(job.over.items, job.over.edits, size)
  const overFrame = newFrame()
  let over: Promise<Opened | undefined> | undefined
  let overNow: Opened | undefined
  const openOver = async () => {
    if (!items.length) return
    return (overNow = await (over ??= openPage(OVER_PAGE, size, overFrame, true).then((p) => ('canvas' in p ? p : undefined), () => undefined)))
  }
  const layer: Page = {
    get canvas() {
      return overNow!.canvas
    },
    renderAt: async (t) => {
      try {
        await overNow!.renderAt(t)
      } catch {
        over = Promise.resolve((overNow = undefined))
      }
    },
  }
  const picture = createPicture({
    film: size,
    layout: () => layout,
    page: (file) => {
      const { canvas, renderAt } = pages.get(file)!.there!
      return { canvas, renderAt: async (t) => void (await Promise.resolve(renderAt(t)).catch((e) => Promise.reject(Object.assign(new Error(errorText(e)), { scene: file })))) }
    },
    over: () => overNow && layer,
    missing: () => {}, // it is told in the editor; the picture is then without
    size: smallOf(size), // no larger than it is shown to the AI
  })

  return {
    get layout() {
      return layout
    },
    open,
    /** The film at a Project time. */
    async at(t: number) {
      await openOver()
      const { out, in: into } = layout.drawnAt(t)?.pictures ?? {}
      for (const side of [out, into]) if (side) await open(side.file).catch(() => {}) // one that does not open is told at its own, and has no join from here
      return within(picture.at(t), `The picture at ${t.toFixed(2)} s`)
    },
    /** What the user laid over the film in Strip i and stands still there, with the Scene time it lies over. */
    async above(i: number): Promise<{ sceneTime: number; words: Word[] }[]> {
      const [start, end] = [layout.sceneStart(i), layout.sceneEnd(i)]
      if (!items.some((o) => o.from < end && o.to > start)) return []
      const page = await openOver()
      if (!page) return []
      const list: { sceneTime: number; words: Word[] }[] = []
      const step = Math.max(0.2, (end - start) / 40)
      let before: Word[] = []
      for (let n = 0; start + n * step < end - 1e-6; n++) {
        const t = frameNear(start + n * step, fps) / fps
        const on = items.flatMap((o) => {
          const v = t >= o.from && t < o.to ? valuesIn(page.win, o.id, t) : undefined
          return isBox(v) && Number(v.opacity ?? 1) >= FAINT ? [{ o, box: placeOf(v) }] : []
        })
        page.words.fresh(on.flatMap(({ o, box }) => (o.kind === 'words' ? [{ by: 'over' as const, text: o.text, box }] : [])))
        try {
          await within(Promise.resolve(page.renderAt(t)), 'What lies over the film')
        } catch {
          return list
        }
        // One that hides half of the picture and more is there to hide it. Beside a speaker who is cut out the film shows (ADR 0033). Lines, arrows and ticks are drawn at the words they are about.
        const things = on.flatMap(({ o, box }): Word[] =>
          o.kind === 'words' || o.cut || (o.kind === 'shape' && !['box', 'circle'].includes(String(o.shape))) || box.w * box.h > (size.w * size.h) / 2 ? [] : [{ text: o.label ?? o.file?.split('/').pop() ?? String(o.shape), box, size: 0, by: 'over', what: o.kind }])
        const now = [...page.words.lines().filter((w) => w.by), ...things]
        if (!layout.mixAt(t)) list.push({ sceneTime: layout.locate(t).sceneTime, words: atRest(now, before) })
        before = now
      }
      return list
    },
    /** Closes the pages that Strip i has no use for. */
    keep(i: number) {
      const needed = new Set([i, ...layout.cuts().filter((c) => c.join && (c.scene === i || c.before === i)).flatMap((c) => [c.scene, c.before])].map((n) => strips[n].file))
      for (const [file, { frame }] of pages) if (!needed.has(file)) (pages.delete(file), drop(frame))
    },
    close() {
      for (const { frame } of pages.values()) drop(frame)
      drop(overFrame)
      picture.close()
    },
  }
}
type Film = ReturnType<typeof openFilm>

/** What of the user is in a Scene's own picture at a Scene time: its captions, and the Parts with values set by hand. */
function theirsIn(film: LookJob, { win, total }: Opened, file: string, parts: Part[]) {
  const { edits, captions } = film.given[editKey(file)]
  const said = new Map((captions as { id: string }[]).map((c) => [c.id, 'caption' as const]))
  const own = parts.flatMap((p) => (p.id && (said.has(p.id) || Object.hasOwn(edits, p.id)) ? [{ p, id: p.id, by: said.get(p.id) ?? ('hand' as const) }] : []))
  return (t: number): Theirs[] =>
    own.flatMap(({ p, id, by }) => {
      if (by === 'caption' && !(t >= p.from && (t < p.to || p.to >= total))) return []
      const v = valuesIn(win, id, t)
      const box = isBox(v) ? placeOf(v) : p.box
      return box ? [{ by, box, ...(typeof v?.text === 'string' && { text: v.text }) }] : []
    })
}

/** logos: hears which files of a logo it draws. */
async function lookAtOne(job: LookJob, film: Film, i: number, whole: boolean, first: boolean, cuts: number[], logos: string[]): Promise<Seen> {
  const strip = job.strips[i]
  const { file } = strip
  const { size, fps } = job
  const out: Seen = { file, total: null, frames: 0, faults: [], notes: [], jumps: [], picture: null }
  const broken = (why: string, scene = file) => out.faults.push({ kind: 'broken', scene, why })
  try {
    const page = await film.open(file)
    const { total } = page
    out.total = total
    const play = playStrip(strip, total, fps)
    out.frames = play.frames
    if (!('canvas' in page)) return out
    const { win, canvas, words, slow, asked } = page
    let theirs: (t: number) => Theirs[] = () => []
    const draw = async (t: number) => {
      words.fresh(theirs(t))
      asked.length = 0
      await within(Promise.resolve(page.renderAt(Math.max(0, Math.min(t, total)))), `renderAt(${t.toFixed(2)})`)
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
    out.beats = sceneBeats(win, total)

    let problems: string[]
    let parts: Part[] = []
    try {
      ;({ parts, problems } = readParts(win.PARTS, { total, size, ids: !!win.kcParts?.live }))
    } catch {
      problems = ['PARTS could not be read']
    }
    problems.slice(0, 5).forEach((why) => broken(why))
    theirs = theirsIn(job, page, file, parts)

    const step = Math.max(0.2, total / 40)
    const samples: { t: number; lines: Word[]; above: Word[] }[] = []
    const pictures: Slow[] = []
    let [empty, opensEmpty] = [0, false]
    slow()
    for (let i = 0; i * step < Math.max(total, 0.01); i++) {
      await draw(i * step)
      samples.push({ t: i * step, lines: words.lines(), above: [] })
      pictures.push(slow())
      if (!flat(small(canvas, w, h))) continue
      empty++
      if (!i) opensEmpty = true
    }
    for (const [n, s] of job.strips.entries())
      if (s.file === file && !s.off) for (const { sceneTime, words } of await film.above(n)) samples[Math.min(samples.length - 1, Math.ceil(sceneTime / step - 1e-6))].above.push(...words) // the first one at which what stood still by then still does
    if (empty === samples.length && !samples.some((s) => s.above.length)) out.faults.push({ kind: 'blank', scene: file, why: `Nothing is seen from its start to its end, ${total} s: one flat colour` })
    else if (first && opensEmpty) out.notes.push('The film opens on an empty picture: something should be there from the first Frame')
    const said = wordFaults(file, samples, { size, platforms: job.platforms })
    out.faults.push(...said.faults)
    out.notes.push(...said.notes)
    const drawn = kept.get(win)?.take()
    if (job.look.brand && drawn) {
      const { edits, captions } = job.given[editKey(file)] ?? { edits: {}, captions: [] }
      const theirs = [...Object.values(edits), ...(captions as { font?: unknown }[])].flatMap((v) => (typeof v.font === 'string' ? [v.font] : []))
      logos.push(...drawn.logos.map((l) => l.file))
      for (const why of brandFaults(job.look.brand, drawn, parts, theirs)) out.faults.push({ kind: 'brand', scene: file, why })
    }
    const much = heavy(pictures)
    if (much) out.notes.push(much)

    for (const voice of job.audio.filter((a) => isVoiceOf(a, file))) {
      const length = job.lengths[voice.file]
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
    if (job.look.pictures && film.layout.sceneEnd(i) > film.layout.sceneStart(i)) {
      const start = frameNear(film.layout.sceneStart(i), fps)
      out.picture = await sheet(film, size, Array.from({ length: PICTURES }, (_, n) => (start + Math.round((Math.max(0, play.frames - 1) * n) / (PICTURES - 1))) / fps))
    }
  } catch (e) {
    broken(errorText(e), (e as { scene?: string } | null)?.scene)
  }
  return out
}

const smallOf = (size: Size): Size => {
  const k = Math.min(1, SIDE / Math.min(size.w, size.h))
  return { w: Math.round(size.w * k), h: Math.round(size.h * k) }
}
/** Frames of the film side by side, at these Project times, the Scene time under each. */
async function sheet(film: Film, size: Size, times: number[]) {
  const { w, h } = smallOf(size)
  const cols = w > h ? 3 : times.length
  const [gap, line] = [6, 24]
  const to = new OffscreenCanvas(cols * (w + gap) - gap, Math.ceil(times.length / cols) * (h + line))
  const g = to.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, to.width, to.height)
  g.font = '16px sans-serif'
  g.textBaseline = 'middle'
  for (const [i, t] of times.entries()) {
    const picture = await film.at(t)
    const [x, y] = [(i % cols) * (w + gap), Math.floor(i / cols) * (h + line)]
    g.fillStyle = '#000' // what a Scene leaves clear is black in the Export
    g.fillRect(x, y, w, h)
    g.drawImage(picture, x, y, w, h)
    g.fillText(`${film.layout.locate(t).sceneTime.toFixed(2)} s`, x + 4, y + h + line / 2)
    await breathe()
  }
  return new Uint8Array(await (await to.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer())
}
