import type { FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { frameAt, frameCount } from '../viewer/project-time'
import { hasPiece } from './replay'

/** Where a piece is cut from, in that picture's own pixels. */
type Cut = { from: HTMLCanvasElement; x: number; y: number; w: number; h: number }
/** A Scene of the film as a Replay build shows it. whole: one true Frame. soft: the same, blurred, small. cuts: a piece each, in the plan's order. */
export type Picture = { whole: HTMLCanvasElement; soft: HTMLCanvasElement; cuts: Cut[] }
/** scenes: null for one that could not draw. first: the Frame the film plays from. */
export type Pictures = { scenes: (Picture | null)[]; first: HTMLCanvasElement | null; free(): void }

type Film = { scenes: readonly { file: string; start: number; end: number }[]; parts: readonly FilmPart[] }

const REST = 0.65 // how far into its time a Part is surely in place: most come in slowly and leave fast
const TURN = 0.25 // s: less than this is one Part giving way to the next
const MOST = 32 * 2 ** 20 // pixels of all pictures together, so 128 MB
const SOFT = 160 // px, the long side of a blurred picture
const WAIT = 10_000 // ms for one Frame; a Scene that takes longer plays without its picture

/** When one Strip's pictures are, in seconds from its start as the film plays it: `whole` with as many of its pieces in place as ever are, the later the better, and one for each piece, which is `whole` if it is on then. */
export function pictureTimes({ start, end }: { start: number; end: number }, own: readonly FilmPart[], fps: number) {
  const last = Math.max(0, frameCount(end - start, fps) - 1)
  const rest = (from: number, to: number) => Math.min(last, frameAt(from + (to - from) * REST, fps)) / fps
  const pieces = own.filter(hasPiece).map((p) => ({ from: p.start - start, to: p.end - start }))
  const cuts = [...new Set(pieces.flatMap((p) => [p.from, p.to]))].sort((a, b) => a - b)
  const spans = cuts.slice(1).map((to, i) => ({ from: cuts[i], to, on: pieces.filter((p) => p.from <= cuts[i] && p.to >= to).length }))
  const long = spans.filter((s) => s.to - s.from >= TURN)
  const best = (long.length ? long : spans).reduce<(typeof spans)[number] | null>((a, b) => (!a || b.on >= a.on ? b : a), null)
  const whole = best ? rest(best.from, best.to) : rest(0, end - start)
  return { whole, pieces: pieces.map((p) => (p.from <= whole && whole < p.to ? whole : rest(p.from, p.to))) }
}

/**
 * What to draw: a plan per Strip, one for all that show the same, null for a Strip that is off. moment: the Scene time
 * the Stage shows at a Project time, so a trim, a speed and a hold are in the pictures too.
 */
export function picturePlans(film: Film, fps: number, moment: (time: number) => number) {
  const plans = new Map<string, { file: string; start: number; own: FilmPart[]; times: ReturnType<typeof pictureTimes> }>()
  const strips = film.scenes.map((s, i) => {
    if (s.end <= s.start) return null
    const own = film.parts.filter((p) => p.scene === i && hasPiece(p))
    const { whole, pieces } = pictureTimes(s, own, fps)
    const times = { whole: moment(s.start + whole), pieces: pieces.map((t) => moment(s.start + t)) }
    const key = JSON.stringify([s.file, times, own.map((p) => [p.from, p.to, p.box])])
    if (!plans.has(key)) plans.set(key, { file: s.file, start: moment(s.start), own, times })
    return key
  })
  return { plans, strips }
}

/** How large to keep pictures worth `count` whole Frames, on a Stage `wide` screen pixels wide: 1 is the Design size. */
export const pictureScale = (size: Size, wide: number, count: number) => Math.min(1, wide / size.w, Math.sqrt(MOST / (count * size.w * size.h)))

const canvas = (w: number, h: number) => {
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })
  const g = c.getContext('2d')
  if (!g) throw new Error('No 2D canvas for a picture')
  g.imageSmoothingQuality = 'high'
  return { c, g }
}

/** The picture blurred over its own mean colour: drawn large, it is the ground the pieces land on. */
function soften(whole: HTMLCanvasElement) {
  const k = SOFT / Math.max(whole.width, whole.height)
  const { c, g } = canvas(whole.width * k, whole.height * k)
  const small = canvas(c.width, c.height)
  small.g.drawImage(whole, 0, 0, c.width, c.height)
  const one = canvas(1, 1)
  one.g.drawImage(small.c, 0, 0, 1, 1)
  g.drawImage(one.c, 0, 0, c.width, c.height)
  g.globalAlpha = 0.55
  g.filter = 'blur(9px)'
  g.drawImage(small.c, 0, 0)
  return c
}

/**
 * Draws the film's Scenes at the few moments a Replay build shows, and keeps copies. Nothing is asked of a Scene but its
 * own Frames. frame: draws one and gives its canvas, which the next one draws over. wide: the Stage in screen pixels.
 * Between two Frames the window gets its turn: `on` hears how many pictures are done, and says false to stop there (null).
 */
export async function makePictures(film: Film, size: Size, fps: number, wide: number, moment: (time: number) => number, frame: (file: string, t: number) => Promise<HTMLCanvasElement>, on: (done: number, of: number) => boolean): Promise<Pictures | null> {
  const { plans, strips } = picturePlans(film, fps, moment)
  const going = () => on(made.size, plans.size)
  let area = 1 // in whole Frames: the first one, each Scene's, and the pieces cut from another moment
  for (const { own, times } of plans.values()) area += 1 + own.reduce((sum, p, i) => sum + (times.pieces[i] === times.whole ? 0 : (p.box!.w * p.box!.h) / (size.w * size.h)), 0)
  const k = pictureScale(size, wide, area)

  const kept: HTMLCanvasElement[] = []
  const free = () => {
    for (const c of kept) c.width = c.height = 0
  }
  /** One moment of a Scene, or a box of it, as it is on screen; Design px. */
  const take = async (file: string, t: number, box = { x: 0, y: 0, ...size }) => {
    await new Promise((r) => setTimeout(r))
    if (!going()) throw new Error('stopped')
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error(`${file} took too long to draw`)), WAIT)))
    const from = await Promise.race([frame(file, t), late]).finally(() => clearTimeout(timer))
    const { c, g } = canvas(box.w * k, box.h * k)
    g.drawImage(from, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height)
    kept.push(c)
    return c
  }
  const made = new Map<string, Picture | null>()
  let first: HTMLCanvasElement | null = null
  for (const [key, { file, start, own, times }] of plans) {
    if (!going()) break
    try {
      if (!made.size) first = await take(file, start)
      const whole = await take(file, times.whole)
      const cuts: Cut[] = []
      for (const [i, p] of own.entries()) {
        const box = p.box!
        const [kx, ky] = [whole.width / size.w, whole.height / size.h]
        if (times.pieces[i] === times.whole) cuts.push({ from: whole, x: box.x * kx, y: box.y * ky, w: box.w * kx, h: box.h * ky })
        else {
          const from = await take(file, times.pieces[i], box)
          cuts.push({ from, x: 0, y: 0, w: from.width, h: from.height })
        }
      }
      const soft = soften(whole)
      kept.push(soft)
      made.set(key, { whole, soft, cuts })
    } catch {
      made.set(key, null) // it plays as it is, with its Scene error if it has one
    }
  }
  if (!going()) return free(), null
  return { scenes: strips.map((key) => (key && made.get(key)) || null), first, free }
}
