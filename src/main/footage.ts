import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, open, readdir, readFile, rename, rm, rmdir, stat, statfs } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Clip, FootageProgress, Into, Seen, Taken } from '../renderer/footage/footage'
import { FOLLOW, hiddenHome, inLine, putBrief, readBrief } from './brief'
import { staysUnder } from './file-under'
import { forgetCopied, markCopied, move, writeAtomic } from './owned-writes'
import { makeReady, roomFor, type Picture } from './convert'
import { readerOf, run } from './reference'
import type { Trash } from './templates'
import { dropWave, voiceWave } from './voice-wave'

export type { Clip, FootageProgress } from '../renderer/footage/footage'

// The user's own clips (#114, ADR 0017): each is copied into footage/ with its voice beside it as an Audio file, whose second 0
// is the picture's. A clip is made whole in a hidden folder and moved in last, so nothing half ever shows in the Library.
const HOME = '.kapecut'
const FOLDER = 'footage'
const LIST = 'footage.json'
const STAGED = 'footage-new-'
const MAX_BYTES = 4 * 2 ** 30
const MAX_MINUTES = 20 // a film may use all of a voice, and what it uses is in memory: up to 23 MB a minute
const MAX_FOLLOW = 10 // minutes: every Frame of it is looked at (#116)
const MAX_CLIPS = 500
const MARGIN = 200 * 2 ** 20 // bytes left free on the disk
const VOICE_RATE = 200_000 // bytes a second, the most a voice takes on the disk
const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi|wmv|flv|mpg|mpeg|mts|m2ts|3gp)$/i

const FULL = 'the disk is full. Make some room, then add it again'
const NO_ENCODER = 'KapeCut cannot play this kind of video, and the video tools on this computer cannot change it. Save it as an MP4 first, then add it again'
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
  return readerOf(head.subarray(0, bytesRead)) ?? olderKind(head.subarray(0, bytesRead))
}

/** Kinds from older cameras and computers, which only ffmpeg reads. */
function olderKind(head: Buffer) {
  const starts = (hex: string) => head.toString('hex').startsWith(hex)
  const reader = starts('3026b2758e66cf11') ? 'asf' : starts('464c5601') ? 'flv' : starts('000001ba') ? 'mpeg' : head.length > 388 && [4, 196, 388].every((at) => head[at] === 0x47) ? 'mpegts' : null
  return reader && { reader, picture: false }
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
  for (const dir of [FOLDER, FOLLOW]) if (!staysUnder(project, join(project, dir))) throw new Error(`${dir} links outside the Project`)
  return hiddenHome(project)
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
    for (const c of clips) if (good(c) && [c.file, ...(c.voice ? [c.voice] : [])].every((p) => staysUnder(project, join(project, p))) && (await there(join(project, c.file))) && (!c.voice || (await there(join(project, c.voice))))) kept.push(c)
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
export const removeFootage = (project: string, file: unknown, trash: Trash) =>
  inLine(async () => {
    const kept = await readKept(project)
    const clip = kept.find((c) => c.file === file)
    if (!clip) throw new Error(`${file} is not one of your clips`)
    await trash(join(project, clip.file))
    if (clip.voice) await trash(join(project, clip.voice))
    if (clip.voice) await dropWave(project, clip.voice).catch(() => {})
    await writeKept(project, kept.filter((c) => c !== clip))
  })

// What the user's own file of a video to follow is called, by where its copy is: for when it turns out to be a clip. Only until
// KapeCut closes, as nothing in the Project may say it (ADR 0011).
const called = new Map<string, Pick<Kept, 'name' | 'size' | 'when'>>()

/** Moves a video and its voice into a folder of the Project, under the first name like `base` that is free. The voice goes first: a clip in the Library has its voice. */
async function land(project: string, folder: string, base: string, video: string, voice: string | null): Promise<Pick<Clip, 'file' | 'voice'>> {
  await mkdir(join(project, folder), { recursive: true })
  for (let n = 1; n < 1000; n++) {
    const name = `${folder}/${n === 1 ? base : `${base}-${n}`}`
    const to = { file: name + extname(video), voice: `${name}.voice.flac` }
    if ((await Promise.all([to.file, to.voice].map((p) => there(join(project, p))))).some(Boolean)) continue
    const own = [to.file, ...(voice ? [to.voice] : [])].map((p) => join(project, p))
    own.forEach(markCopied)
    try {
      if (voice) await move(voice, own[1])
      await move(video, own[0]).catch(async (e) => {
        if (voice) await move(own[1], voice)
        throw e
      })
    } finally {
      own.forEach((p) => forgetCopied(p))
    }
    return { file: to.file, voice: voice && to.voice }
  }
  throw new Unusable('too many files have its name')
}
const moved = (project: string, folder: string, base: string, { file, voice }: Pick<Clip, 'file' | 'voice'>) => land(project, folder, base, join(project, file), voice && join(project, voice))

/**
 * Puts a clip that went into the wrong box into the other one (#115): the very same files, nothing is copied. One of the user's
 * clips becomes the video to follow, and the one that was there takes its place; the video to follow becomes a clip.
 */
export const moveClip = (project: string, file: unknown) =>
  inLine(async () => {
    home(project)
    const [kept, brief] = [await readKept(project), await readBrief(project)]
    const old = brief?.follow
    const clip = kept.find((c) => c.file === file)
    if (!clip && old?.file !== file) throw new Error('This clip is not there any more')
    if (clip && clip.seconds > MAX_FOLLOW * 60 + 1) throw new Error(`${clip.name} is over ${MAX_FOLLOW} minutes. Use a shorter video to follow`)
    // Each step leaves both of them on a list, so whatever stops it loses neither.
    if (old) {
      const as = called.get(resolve(project, old.file)) ?? { name: basename(old.file) }
      kept.push({ ...old, ...(await moved(project, FOLDER, plainName(as.name, 'mov').base, old)), ...as })
      await writeKept(project, kept)
    }
    let follow = null
    if (clip) {
      const { name, size, when, ...rest } = clip
      follow = { ...rest, ...(await moved(project, FOLLOW, 'video', clip)) }
      called.set(resolve(project, follow.file), { name, size, when })
    }
    await putBrief(project, { follow, studied: undefined })
    if (clip) await writeKept(project, kept.filter((c) => c !== clip))
  })

/** The picture of a clip (null: none), its length in seconds (0: not known), and which sound to take. */
async function probe(file: string, input: string[], stop: AbortSignal) {
  let out = ''
  await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate,color_space,color_transfer,field_order:stream_disposition=attached_pic:format=duration', '-of', 'json', ...input, file], { stop, each: (d) => (out += d) })
  type Stream = { codec_type?: string; codec_name?: string; width?: number; height?: number; avg_frame_rate?: string; color_space?: string; color_transfer?: string; field_order?: string; disposition?: { attached_pic?: number } }
  const { streams = [], format } = JSON.parse(out) as { streams?: Stream[]; format?: { duration?: string } }
  const seconds = Number(format?.duration) || 0
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const [n, d] = (video?.avg_frame_rate ?? '').split('/').map(Number)
  const picture: Picture | null = video ? { width: video.width ?? 0, height: video.height ?? 0, rate: n > 0 && d > 0 ? Math.min(240, n / d) : 30, seconds, matrix: video.color_space, transfer: video.color_transfer, interlaced: /^(tt|bb|tb|bt)$/.test(video.field_order ?? '') } : null
  const sounds = streams.filter((s) => s.codec_type === 'audio')
  return {
    picture,
    sound: sounds.length > 0,
    // Newer phones write a second sound that ffmpeg has no name for, beside the plain one.
    take: Math.max(0, sounds.findIndex((s) => s.codec_name && s.codec_name !== 'unknown')),
    seconds,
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
  /** Opens a clip as a Scene would and says how it looks there. Throws in plain words when the app cannot play it. file: its path in the Project. */
  check: (file: string, stop: AbortSignal) => Promise<Seen>
  /** Free bytes on the Project's disk. */
  room?: () => Promise<number>
  /** follow: the one video to follow, into the hidden folder and the brief. The one before goes to the trash once it is there. */
  into?: Into
  trash?: Trash
}

/**
 * Copies clips into the Project, one after the other: files, or folders for the videos in them. The originals are only read.
 * One the app cannot play on this computer is made ready: a copy it can. One that cannot be used is named in `refused`, and the
 * next goes on. A stop leaves nothing half; clips already done stay.
 * The caller runs one at a time.
 */
export async function takeFootage(project: string, paths: string[], o: Options): Promise<Taken> {
  const room = o.room ?? (async () => ((s) => s.bavail * s.bsize)(await statfs(project)))
  const done: Taken = { added: [], already: [], refused: [], stopped: false }
  const dir = home(project)
  const follow = o.into === 'follow'
  if (follow && paths.length !== 1) throw new Error('Pick one video to follow. Your own clips go in Your footage')

  const todo: Found[] = []
  for (const path of paths) {
    const name = basename(path)
    const found = await stat(path).catch(() => null)
    if (follow && found?.isDirectory()) return { ...done, refused: [{ name, why: 'it is a folder. Pick one video' }] }
    const videos = found?.isDirectory() ? await videosIn(path).catch(() => []) : [path]
    if (!videos.length) done.refused.push({ name, why: 'there is no video in this folder' })
    for (const video of videos) {
      const s = found?.isDirectory() ? await stat(video).catch(() => null) : found
      todo.push({ path: video, name: basename(video), size: s?.isFile() ? s.size : 0, when: s?.mtimeMs ?? 0, gone: !s })
    }
  }
  if (todo.length > MAX_CLIPS) throw new Error(`That is over ${MAX_CLIPS} clips. Add them in smaller groups`)

  const [isNew, noFolder, noFollow] = [!(await there(dir)), !(await there(join(project, FOLDER))), !(await there(join(project, FOLLOW)))]
  for (const left of isNew ? [] : await readdir(dir)) if (left.startsWith(STAGED)) await rm(join(dir, left), { recursive: true, force: true }) // KapeCut was killed half way
  const tmp = join(dir, `${STAGED}${process.pid}-${Date.now()}`)
  const total = todo.reduce((sum, f) => sum + f.size, 0) || 1
  let before = 0
  let high = 0
  try {
    for (const [i, f] of todo.entries()) {
      if (o.signal.aborted) break
      // Never back, whatever a file turns out to be.
      const progress = (part: number, making = false) => o.progress({ name: f.name, at: i + 1, of: todo.length, done: (high = Math.max(high, Math.min(1, (before + f.size * part) / total))), ...(making && { making }), ...(follow && { follow }) })
      progress(0)
      try {
        // One that came with the Project from a computer that plays more kinds is taken again, and made ready here.
        let same: Kept | undefined
        for (const c of follow ? [] : await readKept(project)) if (!same && c.name === f.name && c.size === f.size && c.when === f.when && (await o.check(c.file, o.signal).then(() => true, () => false))) same = c
        if (o.signal.aborted) break
        if (same) done.already.push(asClip(same))
        else {
          const clip = await takeOne(project, f, tmp, { ...o, room, progress, into: o.into ?? 'footage' })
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
    if (noFollow) await rmdir(join(project, FOLLOW)).catch(() => {})
    if (isNew) await rmdir(dir).catch(() => {})
    if (noFolder) await rmdir(join(project, FOLDER)).catch(() => {})
  }
  return { ...done, stopped: o.signal.aborted }
}

/** Makes one clip and its voice in tmp, then moves both into footage/. */
async function takeOne(project: string, f: Found, tmp: string, o: Omit<Options, 'progress' | 'room'> & { room: () => Promise<number> } & { progress: (part: number, making?: boolean) => void }): Promise<Clip> {
  if (f.gone) throw new Unusable('it is not there any more')
  if (!f.size) throw new Unusable('it is empty')
  if (f.size > MAX_BYTES) throw new Unusable('it is over 4 GB. Use a shorter clip')
  const kind = await kindOf(f.path)
  if (kind === undefined) throw new Unusable('KapeCut may not read it')
  if (kind === null) throw new Unusable('it is not a video')
  if (kind === 'heic' || kind.picture || kind.reader === 'gif') throw new Unusable('it is a picture, not a video')
  const opens = kind.reader === 'mov' || kind.reader === 'matroska' // the app has a reader for it
  // The reader is named: a text that is really a playlist would have ffmpeg open other files.
  const input = ['-protocol_whitelist', 'file', '-f', kind.reader]
  // The times of the file are kept (copyts), so second 0 of the voice is second 0 of the picture: a clip trimmed on a phone
  // still holds what was cut off. The other kinds may start at any second: there ffmpeg counts both from the first.
  const timed = [...(opens ? ['-copyts'] : []), ...input, '-i']
  const broken = (e: unknown) => {
    if (o.signal.aborted || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
    console.error(`[kapecut] A clip could not be read: ${e instanceof Error ? e.message : e}`)
    throw new Unusable('it is broken or not complete')
  }
  const info = await probe(f.path, [...input, '-i'], o.signal).catch(broken)
  if (!info.picture) throw new Unusable(info.sound ? 'it has only sound, no picture' : 'it has no picture')
  const follow = o.into === 'follow'
  const [most, what] = follow ? [MAX_FOLLOW, 'video'] : [MAX_MINUTES, 'clip']
  const tooLong = `it is over ${most} minutes. Use a shorter ${what}`
  if (info.seconds > most * 60 + 1) throw new Unusable(tooLong)
  if ((await o.room()) < (opens ? f.size : roomFor(info.picture)) + (info.sound ? info.seconds * VOICE_RATE : 0) + MARGIN) throw new Unusable(FULL)

  const { base, ext: own } = plainName(f.name, kind.reader)
  markCopied(tmp) // the app's work, not the Agent's
  try {
    await mkdir(tmp, { recursive: true })
    const stopped = new Promise<never>((_, fail) => (o.signal.aborted ? fail(new Error('stopped')) : o.signal.addEventListener('abort', () => fail(new Error('stopped')), { once: true })))
    stopped.catch(() => {})
    const look = (name: string) =>
      Promise.race([o.check(`${HOME}/${basename(tmp)}/${name}`, o.signal), stopped]).catch((e) => {
        throw o.signal.aborted ? e : new Unusable(e instanceof Error ? e.message : String(e))
      })
    let name = `clip${own}`
    let seen: Seen | undefined
    let part = 0 // of the work, once the picture is there
    if (opens) {
      let copied = 0
      await pipeline(
        createReadStream(f.path, { highWaterMark: 2 ** 20 }),
        async function* (from: AsyncIterable<Buffer>) {
          for await (const data of from) {
            copied += data.length
            o.progress((0.4 * copied) / f.size)
            yield data
          }
        },
        createWriteStream(join(tmp, name), { flags: 'wx' }),
        { signal: o.signal },
      )
      part = 0.4
      seen = await look(name).catch((e) => {
        if (o.signal.aborted) throw e
        return undefined
      })
    }
    if (!seen) {
      // Only what this computer does not play is made anew: it takes long.
      await rm(join(tmp, name), { force: true })
      const from = part
      o.progress(from, true)
      if ((await o.room()) < roomFor(info.picture) + MARGIN) throw new Unusable(FULL)
      const made = await makeReady(tmp, [...timed, f.path], info.picture, { stop: o.signal, each: (done) => o.progress(from + (0.85 - from) * done, true) }).catch((e) => {
        if (/No space left|not enough space/i.test(String(e))) throw e
        return broken(e)
      })
      if (!made) throw new Unusable(NO_ENCODER)
      part = 0.85
      name = 'ready.mp4'
      seen = await look(name)
    }
    const video = join(tmp, name)
    const ext = extname(name)
    const sound = info.sound ? join(tmp, 'voice.flac') : null
    if (sound) {
      // Sound may start late or have holes, which aresample fills with silence. Its own limit for a hole is 0.1 s, which would
      // hide three Frames. From the user's own file: a clip made ready has no sound.
      await run('ffmpeg', ['-v', 'error', '-nostdin', ...timed, f.path, '-map', `0:a:${info.take}`, '-af', 'aresample=48000:async=1:min_hard_comp=0.01:first_pts=0', '-ac', '2', '-sample_fmt', 's16', '-c:a', 'flac', '-progress', 'pipe:1', sound], {
        stop: o.signal,
        each: (data) => {
          const at = Number(/out_time_us=(\d+)/.exec(String(data))?.[1] ?? 0) / 1e6
          if (info.seconds) o.progress(part + (0.95 - part) * Math.min(1, at / info.seconds))
        },
      }).catch((e) => {
        if (/No space left|not enough space/i.test(String(e)) || o.signal.aborted) throw e
        console.error(`[kapecut] The sound of a clip could not be read: ${e instanceof Error ? e.message : e}`)
        throw new Unusable('its sound cannot be read')
      })
    }
    o.progress(0.95)
    if (o.signal.aborted) throw new Error('stopped')
    if (seen.seconds > most * 60 + 1) throw new Unusable(tooLong) // the header said less, or nothing
    const looks = seen
    const from = { size: f.size, when: f.when, name: f.name }
    if (!follow)
      return await inLine(async () => {
        const clip: Clip = { ...(await land(project, FOLDER, base, video, sound)), name: f.name, ...looks }
        await writeKept(project, [...(await readKept(project)), { ...clip, ...from }])
        return clip
      }).then(async (clip) => {
        if (clip.voice) await voiceWave(project, clip.voice, true) // so the film opens at once with it. Without one it is worked out then
        return clip
      })
    return await inLine(async () => {
      const old = (await readBrief(project))?.follow
      const made = { ...(await land(project, FOLLOW, 'video', video, sound)), ...looks }
      called.set(resolve(project, made.file), from)
      await putBrief(project, { follow: made, studied: undefined })
      for (const path of old ? [old.file, old.voice] : []) if (path) await o.trash?.(join(project, path)).catch((e) => console.error('[kapecut] The video that was followed before stays:', e))
      return { ...made, name: f.name }
    })
  } finally {
    forgetCopied(tmp)
  }
}
