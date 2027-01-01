import { merge, valuesAt, type PartEdit, type PartValues, type SceneEdits } from '../viewer/edits'
import type { Size } from '../viewer/project'
import { ownValues, setEdits, type SceneWindow } from '../viewer/scene'
import type { Rect } from './boxes'

// Whether the words of a Part still fit in its box (#103). KapeCut does not know how a Scene draws them, so it looks: the
// Frame with the words, the same one without, and where the two differ.
type Pixels = { data: Uint8ClampedArray; width: number; height: number }

const LONG = 540 // px: the longest side of the copies compared
const SAME = 60 // of 765: two pixels this near in colour are one, so a soft shadow is no word
const HAIR = 0.006 // of the longest side of the film: sticking out by less is nothing to see

/** The box around all that differs, in Design pixels. k: how many of them a pixel of the copies is. */
export function reachOf(a: Pixels, b: Pixels, k: number): Rect | undefined {
  let [left, top, right, bottom] = [a.width, a.height, -1, -1]
  for (let y = 0, i = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++, i += 4) {
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) <= SAME) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  return right < 0 ? undefined : { x: left * k, y: top * k, w: (right + 1 - left) * k, h: (bottom + 1 - top) * k }
}

type Drawn = { box: Rect; reach?: Rect }
const over = ({ box, reach }: Drawn) => (reach ? [box.x - reach.x, box.y - reach.y, reach.x + reach.w - box.x - box.w, reach.y + reach.h - box.y - box.h] : [0, 0, 0, 0])

/** Whether words go past their box. own: the same for the words the Scene came with, which may overhang on purpose; scale: how much larger they are now. */
export function past(now: Drawn, own: Drawn & { scale: number }, size: Size): boolean {
  if (!now.reach) return false
  const hair = Math.max(size.w, size.h) * HAIR
  const were = over(own)
  if (over(now).some((by, i) => by > Math.max(0, were[i]) * own.scale + hair)) return true
  // At the picture's edge they are cut off, and nothing more can be seen: told by whether they touch it.
  const touches = ({ box, reach }: Drawn) => (reach ? [reach.x <= hair / 4 && box.x >= 0, reach.y <= hair / 4 && box.y >= 0, reach.x + reach.w >= size.w - hair / 4 && box.x + box.w <= size.w, reach.y + reach.h >= size.h - hair / 4 && box.y + box.h <= size.h] : [])
  const did = touches(own)
  return touches(now).some((is, i) => is && !did[i])
}

const boxOf = (v: PartValues): Rect => ({ x: v.x!, y: v.y!, w: v.w!, h: v.h! })
/** A time the Part is in its place: past most of its way in, before its way out. */
const atRest = (v: Pick<PartValues, 'from' | 'to'>, total: number) => {
  const [from, to] = [Math.max(0, v.from!), Math.min(v.to!, total)]
  return from + (to - from) * 0.6
}

/**
 * Draws an open Scene a few times and says whether the words of Part `id` go past its box. The caller draws its own Frame again
 * after. For a Scene that draws in one go nothing of it is seen: it all runs before the next paint. Over one that waits
 * (a video) `cover` lays the picture that was there, and takes it off when it returns.
 */
export async function goesPast(win: SceneWindow, canvas: HTMLCanvasElement, o: { id: string; edits: SceneEdits; size: Size; total: number; cover(): () => void }): Promise<boolean> {
  const own = ownValues(win)[o.id]
  const edit = o.edits[o.id] ?? {}
  if (own?.text === undefined || own.x === undefined) return false
  const small = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
  const k = Math.min(1, LONG / Math.max(o.size.w, o.size.h)) // not the canvas's: a page at rest has none
  Object.assign(small, { width: Math.max(1, Math.round(o.size.w * k)), height: Math.max(1, Math.round(o.size.h * k)) })
  const g = small.getContext('2d', { willReadFrequently: true })!
  const uncover = o.cover()
  const shot = async (edits: SceneEdits, t: number) => {
    setEdits(win, edits)
    await win.renderAt!(t)
    g.clearRect(0, 0, small.width, small.height)
    g.drawImage(canvas, 0, 0, small.width, small.height)
    return g.getImageData(0, 0, small.width, small.height)
  }
  const drawn = async (mine: PartEdit): Promise<Drawn & { values: PartValues }> => {
    const edits = { ...o.edits, [o.id]: mine }
    const all = merge(own, mine, o)
    const t = atRest(all, o.total)
    const values = valuesAt(all, t - all.from!)
    const [full, bare] = [await shot(edits, t), await shot({ ...edits, [o.id]: { ...mine, text: '' } }, t)]
    return { values, box: boxOf(values), reach: reachOf(full, bare, o.size.w / small.width) }
  }
  try {
    const now = await drawn(edit)
    if (!now.reach) return false
    const was = await drawn({})
    return past(now, { ...was, scale: Math.max(1, (now.values.size ?? 1) / (was.values.size ?? 1)) }, o.size)
  } catch {
    return false // it cannot draw without words, or its picture cannot be read: nothing to say
  } finally {
    setEdits(win, o.edits)
    uncover()
  }
}
