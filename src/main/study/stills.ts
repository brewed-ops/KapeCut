import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Facts } from './shape'
import { run } from './ffmpeg.ts'
import { probe, type Source } from './frames.ts'

// The pictures the Agent describes a moment from (#117): a few Frames of it side by side in one picture, taken by KapeCut itself.

const MOST = 6
const SIDE = 360 // pixels, the shorter side of one still: a headline and how it is set can be read, and a sheet stays cheap
export const nameOf = (n: number) => String(n).padStart(3, '0')

/** Which Frames show it: the first and the last, what moves on its way and at rest, and else spread out. In order, no two alike. */
export function framesOf({ from, to, begins, things, camera, cuts }: Facts, fps: number): number[] {
  const at = (seconds: number) => Math.round(seconds * fps)
  const [first, end] = [at(from), at(to)]
  const last = end - 1
  const long = end - first
  const most = Math.min(MOST, long < 0.4 * fps ? 2 : long < fps ? 3 : long < 2.5 * fps ? 5 : MOST)
  const picked = new Set([first, Math.max(first, last)])
  const apart = Math.max(2, long / 14)
  const add = (f: number) => {
    const frame = Math.min(last, Math.max(first, Math.round(f)))
    if (picked.size < most && [...picked].every((p) => Math.abs(p - frame) >= apart)) picked.add(frame)
  }
  if (begins.seconds) add(first + at(begins.seconds) / 2 + 1) // once the change is over
  for (const c of cuts) add(at(c) + 1)
  for (const t of [...things].sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).slice(0, 3)) {
    add(at(t.from + t.seconds) + 1)
    if (t.seconds > 0.1) add(at(t.from + t.seconds * 0.3))
  }
  for (const m of camera.moves.filter((m) => !m.small)) add(at((m.from + m.to) / 2))
  for (const part of [1 / 2, 1 / 4, 3 / 4]) add(first + long * part)
  return [...picked].sort((a, b) => a - b)
}

/** One of these Frames, for ffmpeg's select. Halved again and again: a sum of over 100 in a row nests too deep for it, and it says "Cannot allocate memory". */
const anyOf = (frames: number[]): string => {
  const half = frames.length >> 1
  return half ? `(${anyOf(frames.slice(0, half))}+${anyOf(frames.slice(half))})` : `eq(n,${frames[0]})`
}

/** Goes once through the video and puts the Frames of each moment in one picture in folder, in rows from left to right. */
export async function makeSheets(source: Source, moments: { n: number; frames: number[] }[], folder: string, stop: AbortSignal) {
  const info = await probe(source, stop)
  if (!info) throw new Error('it is not a video ffmpeg can read')
  const k = Math.min(1, SIDE / Math.min(info.width, info.height))
  const [w, h] = [info.width * k, info.height * k].map((v) => 2 * Math.max(1, Math.round(v / 2)))
  const wanted = [...new Set(moments.flatMap((m) => m.frames))].sort((a, b) => a - b)
  // Counted as the measuring counts them (frames.ts): Frame f is at f / fps.
  const select = anyOf(wanted)
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-max_pixels', '200000000', ...(source.input ?? []), '-i', source.file, '-map', '0:V:0', '-vf', `fps=${info.fpsText}:start_time=0,select='${select}',scale=${w}:${h}:flags=area,format=yuvj420p`, '-fps_mode', 'passthrough', '-frames:v', String(wanted.length), '-q:v', '3', join(folder, 'still-%05d.jpg')], { stop, behind: true })
  const there = (await readdir(folder)).filter((f) => f.startsWith('still-')).length
  const still = (i: number) => join(folder, `still-${String(i + 1).padStart(5, '0')}.jpg`)
  const sheets: { n: number; file: string }[] = []
  for (const { n, frames } of moments) {
    // The last Frame may be one the reader did not reach: the one before it then.
    const files = [...new Set(frames.map((f) => Math.min(there - 1, wanted.indexOf(f))))]
    if (there < 1) throw new Error('it has no Frames')
    const file = `${nameOf(n)}.jpg`
    const cols = files.length <= (w > h ? 2 : 4) ? files.length : w > h ? 2 : 3
    if (files.length === 1) await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', still(files[0]), '-q:v', '3', join(folder, file)], { stop, behind: true })
    else {
      const spots = files.map((_, i) => `${(i % cols) * (w + 8)}_${Math.floor(i / cols) * (h + 8)}`).join('|')
      await run('ffmpeg', ['-v', 'error', '-nostdin', ...files.flatMap((i) => ['-i', still(i)]), '-filter_complex', `xstack=inputs=${files.length}:layout=${spots}:fill=white`, '-frames:v', '1', '-q:v', '3', join(folder, file)], { stop, behind: true })
    }
    sheets.push({ n, file })
  }
  await Promise.all(wanted.map((_, i) => rm(still(i), { force: true })))
  return sheets
}
