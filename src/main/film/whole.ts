import { run } from '../study/ffmpeg'

// When a clip shows a whole picture (a real film ended on a clip that shrinks into a black frame): the AI gets Frames of a clip,
// but not every moment of it, so it is told which seconds have black or one-colour borders, or nothing in them at all.

const EACH = 10 // looks a second
const SIDE = 96 // pixels, the shorter side of what is looked at
const FLAT = 6 // levels of 255 a border may be off its one colour
const DEPTH = 0.01 // of a side: less than this is a line at the rim, not a border
// A picture inside a border begins at once and all along its edge, also where it is dark itself: this much of the edge stands out from the
// border, and what does lies from end to end of it. A dark sky or a plain wall ends raggedly, at what stands before it.
const HARD = 0.4
const ALONG = 0.85
const SHORTEST = 0.3 // seconds: a blink is no border
const ENDS = 60 // seconds looked at from each end of a long clip

export type Box = { x: number; y: number; w: number; h: number }
type Range = [number, number]
/** whole: the seconds with a whole picture. crop: where the picture is, in the clip's pixels, when its borders never move. */
export type Whole = { whole: Range[]; crop?: Box }

/** The picture in one look (rgb24) inside its borders. null: one colour all over. The whole of it when it has none. */
export function pictureIn(px: Uint8Array, w: number, h: number): Box | null {
  const box = { x: 0, y: 0, w, h }
  const near = (i: number, c: number[]) => Math.abs(px[i] - c[0]) <= FLAT && Math.abs(px[i + 1] - c[1]) <= FLAT && Math.abs(px[i + 2] - c[2]) <= FLAT
  // Each side: its lines from the rim in, `at` the place of a line, `along` its pixels.
  const sides = [
    { most: h, line: (n: number) => n * w, step: 1, long: w },
    { most: h, line: (n: number) => (h - 1 - n) * w, step: 1, long: w },
    { most: w, line: (n: number) => n, step: w, long: h },
    { most: w, line: (n: number) => w - 1 - n, step: w, long: h },
  ].map(({ most, line, step, long }) => {
    const first = line(0) * 3
    const colour = [px[first], px[first + 1], px[first + 2]]
    /** Which pixels of line n are of another colour. */
    const off = (n: number, from = 0, to = long) => {
      const all: number[] = []
      for (let i = from; i < to; i++) if (!near((line(n) + i * step) * 3, colour)) all.push(i)
      return all
    }
    let depth = 0
    while (depth < most && !off(depth).length) depth++
    return { depth, most, off }
  })
  const [top, bottom, left, right] = sides
  if (top.depth === h) return null
  const deep = sides.map((s) => s.depth / s.most >= DEPTH)
  // One pixel further in: the line between holds some of both.
  const spans = [[left.depth, w - right.depth], [left.depth, w - right.depth], [top.depth, h - bottom.depth], [top.depth, h - bottom.depth]]
  const real = sides.map((s, i) => {
    const long = spans[i][1] - spans[i][0]
    const out = deep[i] ? s.off(Math.min(s.most - 1, s.depth + 1), ...(spans[i] as Range)) : []
    return out.length >= HARD * long && out.at(-1)! - out[0] + 1 >= ALONG * long
  })
  const [t, b, l, r] = sides.map((s, i) => (real[i] ? s.depth : 0))
  return Object.assign(box, { x: l, y: t, w: w - l - r, h: h - t - b })
}

/** null: whole from start to end, or nobody could tell in time. */
export async function wholeIn(file: string, input: string[], clip: { seconds: number; width: number; height: number }, stop: AbortSignal): Promise<Whole | null> {
  const k = Math.min(1, SIDE / Math.min(clip.width, clip.height))
  const [w, h] = [clip.width, clip.height].map((v) => Math.max(2, Math.round(v * k)))
  const looks: { at: number; box: Box | null }[] = []
  const size = w * h * 3
  const look = async (from: number, seconds: number) => {
    const one = Buffer.alloc(size)
    let [has, n] = [0, 0]
    const each = (d: Buffer) => {
      for (let i = 0; i < d.length; ) {
        const take = Math.min(size - has, d.length - i)
        d.copy(one, has, i, i + take)
        ;[i, has] = [i + take, has + take]
        if (has === size) (looks.push({ at: from + n++ / EACH, box: pictureIn(one, w, h) }), (has = 0))
      }
    }
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-ss', String(from), '-t', String(seconds), ...input, '-i', file, '-map', '0:V:0', '-vf', `fps=${EACH},scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], { stop, behind: true, each })
  }
  if (clip.seconds <= 2 * ENDS) await look(0, clip.seconds)
  else (await look(0, ENDS), await look(clip.seconds - ENDS, ENDS)) // what lies between counts as whole
  const full = (b: Box | null) => !!b && b.w === w && b.h === h

  // The runs of looks that are not whole; a blink joins what is around it.
  const bad: Range[] = []
  let open: Range | undefined
  for (const [i, { at, box }] of looks.entries()) {
    if (full(box)) open = undefined
    else if (open) open[1] = at
    else bad.push((open = [i ? looks[i - 1].at : 0, at]))
  }
  const cuts = bad.map(([a, b]): Range => [a, b >= looks.at(-1)!.at - 1e-6 ? clip.seconds : b + 1 / EACH]).filter(([a, b]) => b - a > SHORTEST)
  if (!cuts.length) return null
  const whole: Range[] = []
  let at = 0
  for (const [a, b] of [...cuts, [clip.seconds, clip.seconds]]) {
    if (a - at >= SHORTEST) whole.push([at, a].map((t) => Math.round(t * 100) / 100) as Range)
    at = Math.max(at, b)
  }
  // Bars that never move, as on a wide film shown upright: the picture is all there, inside them.
  const boxes = looks.flatMap((l) => (l.box ? [l.box] : []))
  const [x, y] = [Math.max(...boxes.map((b) => b.x)), Math.max(...boxes.map((b) => b.y))]
  const [right, bottom] = [Math.min(...boxes.map((b) => b.x + b.w)), Math.min(...boxes.map((b) => b.y + b.h))]
  const still = !whole.length && boxes.length > 0 && boxes.every((b) => x - b.x <= 2 && y - b.y <= 2 && b.x + b.w - right <= 2 && b.y + b.h - bottom <= 2)
  if (!still) return { whole }
  // A pixel in, as the small picture's edge holds some of the border.
  const [px, py] = [x && x + 1, y && y + 1]
  const [pr, pb] = [right < w ? right - 1 : w, bottom < h ? bottom - 1 : h]
  return { whole, crop: { x: Math.ceil(px / k), y: Math.ceil(py / k), w: Math.floor((pr - px) / k), h: Math.floor((pb - py) / k) } }
}
