import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, open, readdir, readFile, rename, rm, rmdir, stat, statfs } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Clip, FootageProgress, Seen, Taken } from '../renderer/footage/footage'
import { staysUnder } from './file-under'
import { forgetCopied, markCopied, move, writeAtomic } from './owned-writes'
import { readerOf, run } from './reference'
import type { Trash } from './templates'

export type { Clip, FootageProgress } from '../renderer/footage/footage'

// The user's own clips (#114, ADR 0017): each is copied into footage/ with its voice beside it as an Audio file, whose second 0
// is the picture's. A clip is made whole in a hidden folder and moved in last, so nothing half ever shows in the Library.
const HOME = '.kapecut'
const FOLDER = 'footage'
const LIST = 'footage.json'
const STAGED = 'footage-new-'
const MAX_BYTES = 4 * 2 ** 30
const MAX_MINUTES = 20 // the app holds a whole voice in memory: some 23 MB a minute
const MAX_CLIPS = 500
const MARGIN = 200 * 2 ** 20 // bytes left free on the disk
const VOICE_RATE = 200_000 // bytes a second, the most a voice takes on the disk
const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi)$/i

const FULL = 'the disk is full. Make some room, then add it again'
const OTHER_KIND = 'KapeCut cannot play this kind of video. Save it as an MP4 first'
/** Why one clip cannot be used, in the user's words. */
class Unusable extends Error {}

/** One clip to take: where it is, and how large. */
type Found = { path: string; name: string; size: number; when: number; gone: boolean }
/** A Clip and the file it was made from, so the same one is not copied twice. */
type Kept = Clip & { size?: number; when?: number }

const there = async (path: string) => !!(await lstat(path).catch(() => null))

/** What the first bytes say a file is: undefined when it cannot be read. */
async function kindOf(path: string) {
  const head = Buffer.alloc(400)
  const from = await open(path, 'r').catch(() => null)
  if (!from) return
  const { bytesRead } = await from.read(head, 0, head.length, 0).finally(() => from.close())
  return readerOf(head.subarray(0, bytesRead))
}

/** True for a file on disk that is a video by what is in it, and a folder that holds one. */
export async function isVideo(path: string): Promise<boolean> {
  const found = await stat(path).catch(() => null)
  if (found?.isDirectory()) return (await videosIn(path).catch(() => [])).length > 0
  if (!found?.isFile()) return false
  const kind = await kindOf(path)
  return !!kind && kind !== 'heic' && !kind.picture && kind.reader !== 'gif'
}

/** The videos in a folder and the folders in it, by name. Hidden ones and links are passed over. */
async function videosIn(folder: string): Promise<string[]> {
  const found: string[] = []
  const all = (await readdir(folder, { withFileTypes: true })).filter((d) => !d.name.startsWith('.'))
  all.sort((a, b) => Number(a.isDirectory()) - Number(b.isDirectory()) || a.name.localeCompare(b.name, 'en', { numeric: true }))
  for (const d of all) {
    const path = join(folder, d.name)
    if (d.isDirectory()) found.push(...(await videosIn(path).catch(() => [])))
    else if (d.isFile() && (VIDEO.test(d.name) || (await isVideo(path)))) found.push(path)
    if (found.length > MAX_CLIPS) break
  }
  return found
}

const home = (project: string) => {
  for (const dir of [join(project, HOME), join(project, FOLDER)]) if (!staysUnder(project, dir)) throw new Error(`${basename(dir)} links outside the Project`)
  return join(project, HOME)
}

async function readKept(project: string): Promise<Kept[]> {
  try {
    const file = join(home(project), LIST)
    if ((await lstat(file)).size > 2 ** 20) return []
    const { version, clips } = JSON.parse(await readFile(file, 'utf8'))
    if (version !== 1 || !Array.isArray(clips)) return []
    // Anyone can write there: only plain names in footage/ count.
    const own = (path: unknown) => typeof path === 'string' && /^footage\/[^/\\]+$/.test(path) && !/^footage\/\.+$/.test(path)
    const good = (c: Kept | null) => !!c && own(c.file) && (c.voice === null || own(c.voice)) && typeof c.name === 'string' && [c.seconds, c.width, c.height].every(Number.isFinite)
    const kept: Kept[] = []
    for (const c of clips) if (good(c) && (await there(join(project, c.file))) && (!c.voice || (await there(join(project, c.voice))))) kept.push(c)
    return kept
  } catch {
    return [] // none yet, or not readable
  }
}
const asClip = ({ file, voice, name, seconds, width, height }: Kept): Clip => ({ file, voice, name, seconds, width, height })
const writeKept = (project: string, clips: Kept[]) => {
  const file = join(home(project), LIST)
  markCopied(file)
  return writeAtomic(file, JSON.stringify({ version: 1, clips }, null, 2) + '\n').finally(() => forgetCopied(file))
}

/** The clips of the Project that are still on the disk, in the order they came. */
export const readFootage = async (project: string): Promise<Clip[]> => (await readKept(project)).map(asClip)

/** Takes a clip and its voice out of the Project, to the OS trash. The user's own file is somewhere else and stays. */
export async function removeFootage(project: string, file: unknown, trash: Trash) {
  const kept = await readKept(project)
  const clip = kept.find((c) => c.file === file)
  if (!clip) throw new Error(`${file} is not one of your clips`)
  await trash(join(project, clip.file))
  if (clip.voice) await trash(join(project, clip.voice))
  await writeKept(project, kept.filter((c) => c !== clip))
}

/** The kinds of streams in a clip, its length in seconds (0: not known), and which sound to take. */
async function probe(file: string, input: string[], stop: AbortSignal) {
  let out = ''
  await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name:stream_disposition=attached_pic:format=duration', '-of', 'json', ...input, file], { stop, each: (d) => (out += d) })
  const { streams = [], format } = JSON.parse(out) as { streams?: { codec_type?: string; codec_name?: string; disposition?: { attached_pic?: number } }[]; format?: { duration?: string } }
  const sounds = streams.filter((s) => s.codec_type === 'audio')
  return {
    picture: streams.some((s) => s.codec_type === 'video' && !s.disposition?.attached_pic),
    sound: sounds.length > 0,
    // Newer phones write a second sound that ffmpeg has no name for, beside the plain one.
    take: Math.max(0, sounds.findIndex((s) => s.codec_name && s.codec_name !== 'unknown')),
    seconds: Number(format?.duration) || 0,
  }
}

/** A name a Scene can write in its page as it is: letters, numbers, dots, dashes. */
function plainName(name: string, reader: string) {
  const ext = extname(name)
  const base = name.slice(0, name.length - ext.length).normalize('NFC').replace(/[^\p{L}\p{M}\p{N}._]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80)
  const known = reader === 'mov' ? /^\.(mp4|mov|m4v)$/i : /^\.(mkv|webm)$/i
  return { base: base || 'clip', ext: known.test(ext) ? ext.toLowerCase() : reader === 'mov' ? '.mp4' : '.mkv' }
}

type Options = {
  signal: AbortSignal
  progress: (p: FootageProgress) => void
  /** Opens the copy as a Scene would and says how it looks there. Throws in plain words when the app cannot play it. file: its path in the Project. */
  check: (file: string, stop: AbortSignal) => Promise<Seen>
  /** Free bytes on the Project's disk. */
  room?: () => Promise<number>
}

/**
 * Copies clips into the Project, one after the other: files, or folders for the videos in them. The originals are only read.
 * One that cannot be used is named in `refused`, and the next goes on. A stop leaves nothing half; clips already done stay.
 * The caller runs one at a time.
 */
export async function takeFootage(project: string, paths: string[], o: Options): Promise<Taken> {
  const room = o.room ?? (async () => ((s) => s.bavail * s.bsize)(await statfs(project)))
  const done: Taken = { added: [], already: [], refused: [], stopped: false }
  const dir = home(project)
  const kept = await readKept(project)

  const todo: Found[] = []
  for (const path of paths) {
    const name = basename(path)
    const found = await stat(path).catch(() => null)
    const videos = found?.isDirectory() ? await videosIn(path).catch(() => []) : [path]
    if (!videos.length) done.refused.push({ name, why: 'there is no video in this folder' })
    for (const video of videos) {
      const s = found?.isDirectory() ? await stat(video).catch(() => null) : found
      todo.push({ path: video, name: basename(video), size: s?.isFile() ? s.size : 0, when: s?.mtimeMs ?? 0, gone: !s })
    }
  }
  if (todo.length > MAX_CLIPS) throw new Error(`That is over ${MAX_CLIPS} clips. Add them in smaller groups`)

  const [isNew, noFolder] = [!(await there(dir)), !(await there(join(project, FOLDER)))]
  for (const left of isNew ? [] : await readdir(dir)) if (left.startsWith(STAGED)) await rm(join(dir, left), { recursive: true, force: true }) // KapeCut was killed half way
  const tmp = join(dir, `${STAGED}${process.pid}-${Date.now()}`)
  const total = todo.reduce((sum, f) => sum + f.size, 0) || 1
  let before = 0
  let high = 0
  try {
    for (const [i, f] of todo.entries()) {
      if (o.signal.aborted) break
      // Never back, whatever a file turns out to be.
      const progress = (part: number) => o.progress({ name: f.name, at: i + 1, of: todo.length, done: (high = Math.max(high, Math.min(1, (before + f.size * part) / total))) })
      progress(0)
      const same = kept.find((c) => c.name === f.name && c.size === f.size && c.when === f.when)
      try {
        if (same) done.already.push(asClip(same))
        else {
          const clip = await takeOne(project, f, tmp, { ...o, room, progress })
          kept.push({ ...clip, size: f.size, when: f.when })
          await writeKept(project, kept)
          done.added.push(clip)
        }
      } catch (e) {
        if (o.signal.aborted) break
        const full = (e as NodeJS.ErrnoException).code === 'ENOSPC' || /No space left on device|There is not enough space/i.test(String(e))
        if (!(e instanceof Unusable) && !full) console.error(`[kapecut] A clip could not be added: ${e instanceof Error ? e.message : e}`)
        done.refused.push({ name: f.name, why: full ? FULL : e instanceof Unusable ? e.message : 'it could not be copied' })
      } finally {
        await rm(tmp, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
      }
      before += f.size
      progress(i + 1 === todo.length ? 1 : 0)
    }
  } finally {
    // Only when nothing else is in them.
    if (isNew) await rmdir(dir).catch(() => {})
    if (noFolder) await rmdir(join(project, FOLDER)).catch(() => {})
  }
  return { ...done, stopped: o.signal.aborted }
}

/** Makes one clip and its voice in tmp, then moves both into footage/. */
async function takeOne(project: string, f: Found, tmp: string, o: Omit<Required<Options>, 'progress'> & { progress: (part: number) => void }): Promise<Clip> {
  if (f.gone) throw new Unusable('it is not there any more')
  if (!f.size) throw new Unusable('it is empty')
  if (f.size > MAX_BYTES) throw new Unusable('it is over 4 GB. Use a shorter clip')
  const kind = await kindOf(f.path)
  if (kind === undefined) throw new Unusable('KapeCut may not read it')
  if (kind === null) throw new Unusable('it is not a video')
  if (kind === 'heic' || kind.picture || kind.reader === 'gif') throw new Unusable('it is a picture, not a video')
  if (kind.reader !== 'mov' && kind.reader !== 'matroska') throw new Unusable(OTHER_KIND)
  // The reader is named: a text that is really a playlist would have ffmpeg open other files.
  const input = ['-protocol_whitelist', 'file', '-f', kind.reader]
  const broken = (e: unknown) => {
    if (o.signal.aborted || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
    console.error(`[kapecut] A clip could not be read: ${e instanceof Error ? e.message : e}`)
    throw new Unusable('it is broken or not complete')
  }
  const info = await probe(f.path, [...input, '-i'], o.signal).catch(broken)
  if (!info.picture) throw new Unusable(info.sound ? 'it has only sound, no picture' : 'it has no picture')
  if (info.seconds > MAX_MINUTES * 60) throw new Unusable(`it is over ${MAX_MINUTES} minutes. Use a shorter clip`)
  if ((await o.room()) < f.size + (info.sound ? info.seconds * VOICE_RATE : 0) + MARGIN) throw new Unusable(FULL)

  const { base, ext } = plainName(f.name, kind.reader)
  markCopied(tmp) // the app's work, not the Agent's
  try {
    await mkdir(tmp, { recursive: true })
    const video = join(tmp, `clip${ext}`)
    let copied = 0
    await pipeline(
      createReadStream(f.path, { highWaterMark: 2 ** 20 }),
      async function* (from: AsyncIterable<Buffer>) {
        for await (const data of from) {
          copied += data.length
          o.progress((0.8 * copied) / f.size)
          yield data
        }
      },
      createWriteStream(video, { flags: 'wx' }),
      { signal: o.signal },
    )
    const sound = info.sound ? join(tmp, 'voice.flac') : null
    if (sound) {
      // The times of the file are kept (copyts), so second 0 of the voice is second 0 of the picture: a clip trimmed on a phone
      // still holds what was cut off, and sound may start late or have holes, which aresample fills with silence. Its own
      // limit for a hole is 0.1 s, which would hide three Frames.
      await run('ffmpeg', ['-v', 'error', '-nostdin', '-copyts', ...input, '-i', video, '-map', `0:a:${info.take}`, '-af', 'aresample=48000:async=1:min_hard_comp=0.01:first_pts=0', '-ac', '2', '-sample_fmt', 's16', '-c:a', 'flac', '-progress', 'pipe:1', sound], {
        stop: o.signal,
        each: (data) => {
          const at = Number(/out_time_us=(\d+)/.exec(String(data))?.[1] ?? 0) / 1e6
          if (info.seconds) o.progress(0.8 + 0.15 * Math.min(1, at / info.seconds))
        },
      }).catch((e) => {
        if (/No space left|not enough space/i.test(String(e)) || o.signal.aborted) throw e
        console.error(`[kapecut] The sound of a clip could not be read: ${e instanceof Error ? e.message : e}`)
        throw new Unusable('its sound cannot be read. Save it as an MP4 first')
      })
    }
    o.progress(0.95)
    const stopped = new Promise<never>((_, fail) => (o.signal.aborted ? fail(new Error('stopped')) : o.signal.addEventListener('abort', () => fail(new Error('stopped')), { once: true })))
    const seen = await Promise.race([o.check(`${HOME}/${basename(tmp)}/clip${ext}`, o.signal), stopped]).catch((e) => {
      throw o.signal.aborted ? e : new Unusable(e instanceof Error ? e.message : String(e))
    })
    if (o.signal.aborted) throw new Error('stopped')
    if (seen.seconds > MAX_MINUTES * 60 + 1) throw new Unusable(`it is over ${MAX_MINUTES} minutes. Use a shorter clip`) // the header said less, or nothing

    await mkdir(join(project, FOLDER), { recursive: true })
    for (let n = 1; n < 1000; n++) {
      const name = n === 1 ? base : `${base}-${n}`
      const [file, voice] = [`${FOLDER}/${name}${ext}`, sound && `${FOLDER}/${name}.voice.flac`]
      const taken = [file, `${FOLDER}/${name}.voice.flac`].map((p) => there(join(project, p)))
      if ((await Promise.all(taken)).some(Boolean)) continue
      const own = [file, ...(voice ? [voice] : [])].map((p) => join(project, p))
      own.forEach(markCopied)
      try {
        // The voice first: a clip in the Library has its voice.
        if (sound) await move(sound, own[1])
        await move(video, own[0]).catch(async (e) => {
          if (sound) await rm(own[1], { force: true })
          throw e
        })
      } finally {
        own.forEach((p) => forgetCopied(p))
      }
      return { file, voice, name: f.name, ...seen }
    }
    throw new Unusable('too many files have its name')
  } finally {
    forgetCopied(tmp)
  }
}
