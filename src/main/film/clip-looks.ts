import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { basename, join } from 'node:path'
import type { Clip } from '../../renderer/footage/footage'
import { hiddenHome } from '../brief'
import { kindOf } from '../footage-kinds'
import { run } from '../study/ffmpeg'
import { sourceOf } from '../study/study'
import { fieldsOf, putFile, readJson } from './files'
import { speaksIn } from './speaks'
import { pictureIn } from './whole'

// What KapeCut sees in each of the user's clips when there are many (#152, ADR 0045): a small picture of every stretch of it and what is cheap to know of it. Done on
// this computer, once for each file, one after the other and behind all else. Nothing here asks an AI.

const HOME = 'looked' // in the hidden folder of the Project: for each clip what was measured, and its pictures one under the other
const VERSION = 1
/** px, the sides of one small picture: as it lies on a sheet. */
export const TILE = { long: 256, short: 144 }
const UNIT = 3 // seconds looked at as one, the least a stretch lasts
const UNITS = 240 // of one clip at most, as a picture of each is in memory
const EACH = 12 // seconds for each picture, on average
const LONGEST = 20 // seconds of one stretch
const KEYS = 10 // seconds: with fewer whole pictures in the file than one in so many, all of it is read
const BURST = { frames: 8, fps: 10, long: 192 } // a moment of each stretch, looked at for shaking and stillness
const SIGN = { w: 16, h: 9 } // what a picture is compared by

// Levels of 255, or a part of the side. Set on made clips (ADR 0045).
const DARK = { mean: 32, top: 90 }
const SOFT = 0.3 // how much of its edges is sharp
const PLAIN = 6 // with less contrast than this nobody can tell whether it is sharp
const SHAKES = 0.015 // a hand that shakes is over 0.05, a camera that moves evenly under 0.006
const MOVES = 1.2

export const MARKS = ['empty', 'borders', 'dark', 'blurred', 'shaky', 'still'] as const
export type Mark = (typeof MARKS)[number]
/** from, to: seconds of the clip. at: the second of its picture. sign: a tiny grey copy of that, as base64. */
export type Stretch = { from: number; to: number; at: number; marks: Mark[]; sign: string }
/** filmed: when, as the camera wrote it. speaks: when somebody does, seconds. */
export type Looked = { stretches: Stretch[]; filmed?: string; speaks?: number[][] }

const round = (t: number) => Math.round(t * 100) / 100
/** The size of a small picture of this clip. */
export const tileOf = ({ width, height }: { width: number; height: number }) => (width >= height ? { w: TILE.long, h: TILE.short } : { w: TILE.short, h: TILE.long })

const greyOf = (rgb: Uint8Array) => {
  const grey = new Uint8Array(rgb.length / 3)
  for (let i = 0; i < grey.length; i++) grey[i] = (rgb[3 * i] * 77 + rgb[3 * i + 1] * 150 + rgb[3 * i + 2] * 29) >> 8
  return grey
}
/** A picture as 16 x 9 greys, whatever its shape. */
export function signOf(grey: Uint8Array, w: number, h: number) {
  const sign = new Uint8Array(SIGN.w * SIGN.h)
  for (let y = 0; y < SIGN.h; y++)
    for (let x = 0; x < SIGN.w; x++) {
      const [x0, x1, y0, y1] = [(x * w) / SIGN.w, ((x + 1) * w) / SIGN.w, (y * h) / SIGN.h, ((y + 1) * h) / SIGN.h].map(Math.floor)
      let sum = 0
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) sum += grey[j * w + i]
      sign[y * SIGN.w + x] = sum / ((x1 - x0) * (y1 - y0))
    }
  return sign
}
/** How far two of them are apart, in levels. */
export const apart = (a: Uint8Array, b: Uint8Array) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length

/** What one picture shows of itself. sharp: how much of its edges is, null when it has too few to tell. */
export function measure(rgb: Uint8Array, w: number, h: number) {
  const grey = greyOf(rgb)
  const many = new Uint32Array(256)
  let sum = 0
  for (const v of grey) (many[v]++, (sum += v))
  const mean = sum / grey.length
  let [top, over] = [255, grey.length * 0.02]
  while (top > 0 && (over -= many[top]) > 0) top--
  let [edges, fine, spread] = [0, 0, 0]
  for (const v of grey) spread += Math.abs(v - mean)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      edges += Math.abs(grey[i + 1] - grey[i - 1]) + Math.abs(grey[i + w] - grey[i - w])
      fine += Math.abs(4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w])
    }
  const box = pictureIn(rgb, w, h)
  return { mean, dark: mean < DARK.mean && top < DARK.top, sharp: spread / grey.length < PLAIN || !edges ? null : fine / edges / 2, empty: !box, borders: !!box && (box.w < w || box.h < h), sign: signOf(grey, w, h) }
}

/** How a picture lies to the one before it, in px: where the sums of its lines fit best. */
function shift(a: Float64Array, b: Float64Array) {
  const most = Math.floor(a.length / 12)
  const off = (d: number) => {
    let sum = 0
    for (let i = most; i < a.length - most; i++) sum += Math.abs(a[i] - b[i + d])
    return sum
  }
  let best = 0
  const all = new Map<number, number>()
  for (let d = -most; d <= most; d++) all.set(d, off(d))
  for (const [d, v] of all) if (v < all.get(best)!) best = d
  const [l, m, r] = [all.get(best - 1), all.get(best)!, all.get(best + 1)]
  return l === undefined || r === undefined || l + r <= 2 * m ? best : best + (l - r) / (2 * (l + r - 2 * m))
}
/** From a few pictures in a row: how unevenly it moves, as a part of the longer side, and how much of it changes at all, in levels. */
export function motion(frames: Uint8Array[], w: number, h: number) {
  const lines = frames.map((f) => {
    const [cols, rows] = [new Float64Array(w), new Float64Array(h)]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ((cols[x] += f[y * w + x] / h), (rows[y] += f[y * w + x] / w))
    return { cols, rows }
  })
  const moves = lines.slice(1).map((l, i) => [shift(lines[i].cols, l.cols), shift(lines[i].rows, l.rows)])
  const uneven = moves.slice(1).map(([x, y], i) => Math.hypot(x - moves[i][0], y - moves[i][1]))
  const change = frames.slice(1).map((f, i) => apart(f, frames[i]))
  const middle = (all: number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0
  return { shakes: middle(uneven) / Math.max(w, h), change: middle(change) }
}

/** Units of a clip put together to stretches: those that look most alike first, until there is about one for every EACH seconds and none is over LONGEST. changes: how far each unit is from the one before it. */
export function stretchesOf(changes: number[], unit: number): [number, number][] {
  const all = changes.map((_, i): [number, number] => [i, i + 1])
  const want = Math.max(1, Math.ceil((changes.length * unit) / EACH))
  while (all.length > want) {
    let best = -1
    for (let i = 1; i < all.length; i++) if ((all[i][1] - all[i - 1][0]) * unit <= LONGEST && (best < 0 || changes[all[i][0]] < changes[all[best][0]])) best = i
    if (best < 0) break
    all.splice(best - 1, 2, [all[best - 1][0], all[best][1]])
  }
  return all
}

/** Hands on each whole picture of `size` bytes that comes. */
function pieces(size: number, each: (one: Buffer) => void) {
  const one = Buffer.alloc(size)
  let has = 0
  return (d: Buffer) => {
    for (let i = 0; i < d.length; ) {
      const take = Math.min(size - has, d.length - i)
      d.copy(one, has, i, i + take)
      ;[i, has] = [i + take, has + take]
      if (has === size) (each(one), (has = 0))
    }
  }
}
const threads = String(Math.max(1, Math.floor(availableParallelism() / 2))) // the other half is the user's

/** Looks at one clip. Its pictures come back one after the other, as rgb. */
export async function lookAtClip(path: string, clip: Pick<Clip, 'seconds' | 'width' | 'height'>, stop: AbortSignal): Promise<{ stretches: Stretch[]; tiles: Buffer }> {
  const { input = [] } = await sourceOf(path)
  const { w, h } = tileOf(clip)
  const unit = Math.max(UNIT, clip.seconds / UNITS)
  const count = Math.max(1, Math.round(clip.seconds / unit))
  type Seen = ReturnType<typeof measure> & { at: number; rgb: Buffer }
  const look = async (keys: boolean) => {
    const best: (Seen | undefined)[] = Array(count).fill(undefined) // no holes: a file can have no whole picture for a while
    let [n, different] = [0, 0]
    let last: Uint8Array | undefined
    const better = (a: Seen, b?: Seen) => !b || (b.empty && !a.empty) || (b.dark && !a.dark) || (a.empty === b.empty && a.dark === b.dark && (a.sharp ?? 0) > (b.sharp ?? 0) * 1.1)
    const each = pieces(w * h * 3, (rgb) => {
      const at = Math.min(n++, clip.seconds)
      const is = measure(rgb, w, h)
      if (!last || is.sign.some((v, i) => v !== last![i])) different++
      last = is.sign
      const i = Math.min(count - 1, Math.floor((at / clip.seconds) * count))
      const seen = { ...is, at: Math.min(at, Math.max(0, clip.seconds - 0.1)), rgb }
      if (better(seen, best[i])) best[i] = { ...seen, rgb: Buffer.from(rgb) }
    })
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-threads', threads, ...(keys ? ['-skip_frame', 'nokey'] : []), ...input, '-i', path, '-map', '0:V:0', '-vf', `fps=1:start_time=0,scale=${w}:${h}:flags=area,setsar=1,format=rgb24`, '-f', 'rawvideo', '-'], { stop, behind: true, each })
    return { best, different }
  }
  let seen = await look(true)
  if (seen.different < clip.seconds / KEYS) seen = await look(false)
  let before: Seen | undefined = seen.best.find(Boolean)
  if (!before) throw new Error('It has no pictures')
  const units = seen.best.map((s) => (before = s ?? before!))
  const changes = units.map((u, i) => (i ? apart(u.sign, units[i - 1].sign) : 0))
  const length = clip.seconds / count
  const stretches: Stretch[] = []
  const tiles: Buffer[] = []
  for (const [a, b] of stretchesOf(changes, length)) {
    const all = units.slice(a, b)
    const most = (is: (u: Seen) => boolean) => all.filter(is).length * 2 > all.length
    const shown = all.reduce((x, y) => (x.empty || x.dark ? y : y.empty || y.dark || (y.sharp ?? 0) <= (x.sharp ?? 0) * 1.1 ? x : y))
    const [from, to] = [round(a * length), round(b * length)]
    const moving = most((u) => u.empty) ? undefined : await burst(path, input, clip, Math.max(0, (from + to) / 2 - 0.4), stop)
    const marks: Record<Mark, boolean> = {
      empty: most((u) => u.empty),
      borders: most((u) => u.borders),
      dark: most((u) => u.dark),
      blurred: !shown.dark && most((u) => u.sharp !== null && u.sharp < SOFT),
      shaky: !!moving && moving.shakes > SHAKES,
      still: !!moving && moving.change < MOVES && all.every((u) => apart(u.sign, all[0].sign) < 2),
    }
    stretches.push({ from, to, at: round(shown.at), marks: MARKS.filter((m) => marks[m]), sign: Buffer.from(shown.sign).toString('base64') })
    tiles.push(shown.rgb)
  }
  return { stretches, tiles: Buffer.concat(tiles) }
}
async function burst(path: string, input: string[], clip: Pick<Clip, 'width' | 'height'>, at: number, stop: AbortSignal) {
  const k = BURST.long / Math.max(clip.width, clip.height)
  const [w, h] = [clip.width * k, clip.height * k].map((v) => 2 * Math.max(8, Math.round(v / 2)))
  const frames: Buffer[] = []
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-threads', threads, '-ss', String(at), ...input, '-i', path, '-map', '0:V:0', '-vf', `fps=${BURST.fps},scale=${w}:${h}:flags=area,format=gray`, '-frames:v', String(BURST.frames), '-f', 'rawvideo', '-'], { stop, behind: true, each: pieces(w * h, (f) => frames.push(Buffer.from(f))) })
  return frames.length > 3 ? motion(frames, w, h) : undefined
}

/** When it was filmed, as the camera wrote it into the file. */
async function filmedAt(path: string, stop: AbortSignal) {
  let said = ''
  const kind = await kindOf(path)
  await run('ffprobe', ['-v', 'error', ...(kind && 'reader' in kind ? ['-f', kind.reader] : []), '-show_entries', 'format_tags=creation_time', '-of', 'csv=p=0', path], { stop, behind: true, each: (d) => (said += d) }).catch(() => stop.throwIfAborted())
  const [, day, time] = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/.exec(said.trim()) ?? []
  return day && !day.startsWith('1904') && !day.startsWith('1970') ? `${day} ${time}` : undefined
}

const nameOf = (file: string) => basename(file)
const homeOf = (project: string) => join(hiddenHome(project), HOME)
/** The pictures of a clip that was looked at: one under the other, a JPEG. */
export const picturesOf = (project: string, file: string) => join(homeOf(project), `${nameOf(file)}.jpg`)

/** What is known of a clip already, null when nobody looked at this very file yet. */
export async function lookedAt(project: string, { file }: Clip): Promise<Looked | null> {
  const [found, json, pictures] = await Promise.all([stat(join(project, file)).catch(() => null), readJson(join(homeOf(project), `${nameOf(file)}.json`)), stat(picturesOf(project, file)).catch(() => null)])
  const { version, bytes, when, stretches, filmed, speaks } = fieldsOf(json)
  if (!found || !pictures || version !== VERSION || bytes !== found.size || when !== found.mtimeMs || !Array.isArray(stretches)) return null
  return { stretches: stretches as Stretch[], ...(typeof filmed === 'string' && { filmed }), ...(Array.isArray(speaks) && { speaks: speaks as number[][] }) }
}

/**
 * Looks at all of these clips that were not looked at yet, one after the other, and keeps what it saw: a stop loses only the clip at hand. at: how many are done. One that cannot be read is null: it is still
 * there to use.
 */
export async function lookAtClips(project: string, clips: Clip[], stop: AbortSignal, at: (done: number) => void = () => {}): Promise<Map<string, Looked | null>> {
  const all = new Map<string, Looked | null>()
  await dropOld(project, clips)
  for (const [i, clip] of clips.entries()) {
    stop.throwIfAborted()
    at(i)
    const had = await lookedAt(project, clip)
    if (had) {
      all.set(clip.file, had)
      continue
    }
    try {
      const path = join(project, clip.file)
      const { size: bytes, mtimeMs: when } = await stat(path)
      const { stretches, tiles } = await lookAtClip(path, clip, stop)
      const filmed = await filmedAt(path, stop)
      const speaks = clip.voice ? await speaksIn(join(project, clip.voice), clip.seconds, stop).catch((e) => (stop.throwIfAborted(), console.error('[kapecut] When somebody speaks is not known:', e), undefined)) : undefined
      const { w, h } = tileOf(clip)
      await putPicture(picturesOf(project, clip.file), tiles, w, h * stretches.length, stop)
      const looked: Looked = { stretches, ...(filmed && { filmed }), ...(speaks && { speaks }) }
      await putFile(join(homeOf(project), `${nameOf(clip.file)}.json`), `${JSON.stringify({ version: VERSION, bytes, when, ...looked })}\n`)
      all.set(clip.file, looked)
    } catch (e) {
      stop.throwIfAborted()
      console.error('[kapecut] A clip could not be looked at:', e)
      all.set(clip.file, null)
    }
  }
  at(clips.length)
  return all
}
/** What was kept of clips that are gone. */
async function dropOld(project: string, clips: Clip[]) {
  const keep = new Set(clips.flatMap(({ file }) => [`${nameOf(file)}.jpg`, `${nameOf(file)}.json`]))
  for (const f of await readdir(homeOf(project)).catch(() => [])) if (!keep.has(f)) await rm(join(homeOf(project), f), { force: true, maxRetries: 5 })
}

/** Writes rgb as a JPEG. */
export async function putPicture(to: string, rgb: Uint8Array, w: number, h: number, stop: AbortSignal) {
  const raw = `${to}.rgb`
  const made = `${to}.new.jpg`
  await putFile(raw, rgb)
  try {
    await run('ffmpeg', ['-v', 'error', '-y', '-nostdin', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', raw, '-frames:v', '1', '-q:v', '4', '-pix_fmt', 'yuvj420p', made], { stop, behind: true })
    await putFile(to, await readFile(made))
  } finally {
    for (const f of [raw, made]) await rm(f, { force: true, maxRetries: 5 })
  }
}
/** The small pictures of a clip as rgb, one after the other. */
export async function readPictures(project: string, file: string, stop: AbortSignal) {
  const got: Buffer[] = []
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-f', 'jpeg_pipe', '-i', picturesOf(project, file), '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { stop, behind: true, each: (d) => got.push(d) })
  return Buffer.concat(got)
}
