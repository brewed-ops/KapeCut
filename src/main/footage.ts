import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, readdir, rm, rmdir, stat, statfs, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Asset, Clip, FootageProgress, Into, Look, Opens, Own, Taken } from '../renderer/footage/footage'
import type { CutOut } from '../renderer/cut-out/cut-out'
import { briefToChange, FOLLOW, hiddenHome, inLine, putBrief } from './brief'
import { staysUnder } from './file-under'
import { forgetCopied, markCopied, move, readToChange, writeAtomic } from './owned-writes'
import { makeReady, roomFor, type Picture } from './convert'
import { putFile } from './film/files'
import { readFlac } from './flac-part'
import { fontName, kindOf, looksOwn, PLAYS, SOUND_EXT, svgWhole, whyNot, type Kind } from './footage-kinds'
import { readerOf, run } from './reference'
import type { Trash } from './templates'
import { isVoice, LOOKED_AT, RATE, traitsOf } from './voice-or-music'
import { dropWave, voiceWave } from './voice-wave'

export type { Clip, FootageProgress } from '../renderer/footage/footage'

// The user's own clips (#114, ADR 0017): each is copied into footage/ with its voice beside it as an Audio file, whose second 0
// is the picture's. Their pictures, sounds and fonts are copied there too. All is made whole in a hidden folder and moved in last, so nothing half ever shows in the Library.
const HOME = '.kapecut'
const FOLDER = 'footage'
const LIST = 'footage.json'
const STAGED = 'footage-new-'
const MAX_BYTES = 32 * 2 ** 30 // over an hour as a phone films it. What the disk has room for is looked at too
const MAX_MINUTES = 120 // its voice is decoded a stretch at a time (ADR 0031), and its wave is 50 numbers a second
const MAX_FOLLOW = 10 // minutes: every Frame of it is looked at (#116)
const MAX_CLIPS = 500 // files of any kind
const MAX_IMAGE = 100 * 2 ** 20
const MAX_SOUND = 2 ** 30 // as copyIn has it: a sound is decoded in memory
const MAX_SOUND_MINUTES = 60
const MAX_FONT = 30 * 2 ** 20
/** Where the small pictures of the user's pictures and fonts are, one for each. */
export const SMALL = `${HOME}/small`
const MARGIN = 200 * 2 ** 20 // bytes left free on the disk
const NO_ROOM = 2 ** 20 // bytes: the disk is as good as full
const VOICE_RATE = 200_000 // bytes a second, the most a voice takes on the disk

const FULL = 'the disk is full. Make some room, then add it again'
const NO_ENCODER = 'KapeCut cannot play this kind of video, and the video tools on this computer cannot change it. Save it as an MP4 first, then add it again'
/** Why one clip cannot be used, in the user's words. */
class Unusable extends Error {}

/** One clip to take: where it is, and how large. */
type Found = { path: string; name: string; size: number; when: number; gone: boolean }
/** A Clip and the file it was made from, so the same one is not copied twice. */
type Kept = Clip & { size?: number; when?: number }

const there = async (path: string) => !!(await lstat(path).catch(() => null))
/** The same, but one that cannot be looked at now, as in a folder a cloud keeps, counts as there: what goes off the list for that would never come back. */
const notGone = (path: string) => lstat(path).then(() => true, (e: NodeJS.ErrnoException) => !['ENOENT', 'ENOTDIR'].includes(e.code ?? ''))

/** True for a file on disk that KapeCut takes as one of the user's own by what is in it, and a folder that holds one. */
export async function isOwn(path: string): Promise<boolean> {
  const found = await stat(path).catch(() => null)
  if (found?.isDirectory()) return (await ownIn(path).catch(() => [])).length > 0
  return !!found?.isFile() && !!(await kindOf(path))
}
/** Whether taking these needs the video tools: a clip or a sound does. */
export async function needTools(paths: string[]): Promise<boolean> {
  for (const path of paths) {
    const all = (await stat(path).catch(() => null))?.isDirectory() ? await ownIn(path).catch(() => []) : [path]
    for (const file of all) if (/^(video|sound)$/.test((await kindOf(file))?.what ?? '')) return true
  }
  return false
}

/** The user's files in a folder and the folders in it, by name. Hidden ones, links and other kinds are passed over. */
async function ownIn(folder: string): Promise<string[]> {
  const found: string[] = []
  const all = (await readdir(folder, { withFileTypes: true })).filter((d) => !d.name.startsWith('.'))
  all.sort((a, b) => Number(a.isDirectory()) - Number(b.isDirectory()) || a.name.localeCompare(b.name, 'en', { numeric: true }))
  for (const d of all) {
    const path = join(folder, d.name)
    if (d.isDirectory()) found.push(...(await ownIn(path).catch(() => [])))
    else if (d.isFile() && (looksOwn(d.name) || (await kindOf(path)))) found.push(path)
    if (found.length > MAX_CLIPS) break
  }
  return found
}

const home = (project: string) => {
  for (const dir of [FOLDER, FOLLOW, SMALL]) if (!staysUnder(project, join(project, dir))) throw new Error(`${dir} links outside the Project`)
  return hiddenHome(project)
}

/** An Asset and the file it was made from. music: it was looked at, and is no voice. */
type KeptAsset = Asset & { size?: number; when?: number; music?: true }
type List = { clips: Kept[]; files: KeptAsset[]; cutOuts?: CutOut[] }
/** What is on the list and not gone from the disk. Throws when that cannot be read: every change of the list starts from here. */
async function readList(project: string): Promise<List> {
  const { clips, files, cutOuts } = (await readToChange(join(home(project), LIST), 2 ** 20)) ?? {}
  // Anyone can write there: only plain names in footage/ count.
  const own = (path: unknown) => typeof path === 'string' && /^footage\/[^/\\]+$/.test(path) && !/^footage\/\.+$/.test(path)
  const good = (c: Kept | null) => !!c && own(c.file) && (c.voice === null || own(c.voice)) && typeof c.name === 'string' && [c.seconds, c.width, c.height].every(Number.isFinite)
  const is = async (path: string) => staysUnder(project, join(project, path)) && (await notGone(join(project, path)))
  const list: List = { clips: [], files: [] }
  for (const c of Array.isArray(clips) ? clips : []) if (good(c) && (await is(c.file)) && (!c.voice || (await is(c.voice)))) list.clips.push(c)
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || !own(f.file) || typeof f.name !== 'string' || !(await is(f.file))) continue
    const base = { file: f.file, name: f.name, ...(Number.isFinite(f.size) && { size: f.size }), ...(Number.isFinite(f.when) && { when: f.when }) }
    const small = (await is(smallOf(f.file))) && { small: smallOf(f.file) }
    if (f.kind === 'image' && [f.width, f.height].every(Number.isFinite)) list.files.push({ kind: 'image', ...base, width: f.width, height: f.height, clear: f.clear === true, ...(f.logo === true && { logo: true }), ...small })
    if (f.kind === 'sound' && Number.isFinite(f.seconds)) list.files.push({ kind: 'sound', ...base, seconds: f.seconds, ...(f.voice === true && { voice: true }), ...(f.voice === false && { music: true }) })
    if (f.kind === 'font' && typeof f.family === 'string') list.files.push({ kind: 'font', ...base, family: f.family, ...small })
  }
  for (const c of Array.isArray(cutOuts) ? (cutOuts as (CutOut | null)[]) : []) if (c && own(c.file) && typeof c.of === 'string' && [c.from, c.to].every(Number.isFinite) && (await is(c.file))) (list.cutOuts ??= []).push({ file: c.file, of: c.of, from: c.from, to: c.to, ...(Number.isFinite(c.fps) && { fps: c.fps }) })
  return list
}
/** The same to be shown: empty when it cannot be read. */
const shown = (project: string) => readList(project).catch((): List => ({ clips: [], files: [] }))
const smallOf = (file: string) => `${SMALL}/${basename(file)}.jpg`
const asClip = ({ file, voice, name, seconds, width, height }: Kept): Clip => ({ file, voice, name, seconds, width, height })
const asAsset = ({ size, when, music, ...asset }: KeptAsset): Asset => asset
/** As it is on the disk, where the AI reads it: a sound that was looked at says `voice` either way. */
const written = ({ music, ...file }: KeptAsset) => (music ? { ...file, voice: false } : file)
const writeList = async (project: string, { clips, files, cutOuts = [] }: List) => {
  const file = join(home(project), LIST)
  markCopied(file)
  return writeAtomic(file, JSON.stringify({ version: 1, clips, ...(files.length && { files: files.map(written) }), ...(cutOuts.length && { cutOuts }) }, null, 2) + '\n').finally(() => forgetCopied(file))
}

/** The clips of the Project that are still on the disk, in the order they came. */
export const readFootage = async (project: string): Promise<Clip[]> => (await shown(project)).clips.map(asClip)
/** The pictures, sounds and fonts of the user's that are, in the order they came. */
export const readAssets = async (project: string): Promise<Asset[]> => (await shown(project)).files.map(asAsset)

/** The cut-outs of the clips (ADR 0033), in the order they were made. */
export const readCutOuts = async (project: string): Promise<CutOut[]> => (await shown(project)).cutOuts ?? []
/** Moves a cut-out that is whole beside its clip and puts it on the list. */
export const keepCutOut = (project: string, made: string, cut: Omit<CutOut, 'file'>): Promise<CutOut> =>
  inLine(async () => {
    const list = await readList(project)
    const { file } = await land(project, FOLDER, `${basename(cut.of, extname(cut.of))}.cut-out`, made, null)
    const kept = { file, ...cut }
    await writeList(project, { ...list, cutOuts: [...(list.cutOuts ?? []), kept] })
    return kept
  })

/** Every voice of the user's own in the Project: that of each clip, and each sound file somebody speaks in. What is heard for captions. */
export async function readVoices(project: string): Promise<{ file: string; name: string; seconds: number; clip: boolean }[]> {
  const { clips, files } = await shown(project)
  return [
    ...clips.flatMap(({ voice, name, seconds }) => (voice ? [{ file: voice, name, seconds, clip: true }] : [])),
    ...files.flatMap((f) => (f.kind === 'sound' && f.voice ? [{ file: f.file, name: f.name, seconds: f.seconds, clip: false }] : [])),
  ]
}

/** The user says whether a sound is their voice or music. That stands, whatever KapeCut would guess. */
export const setVoice = (project: string, file: unknown, voice: unknown) =>
  inLine(async () => {
    const { clips, files, ...rest } = await readList(project)
    const sound = files.find((f) => f.file === file)
    if (sound?.kind !== 'sound' || typeof voice !== 'boolean') throw new Error('This sound is not there any more')
    await writeList(project, { ...rest, clips, files: files.map((f) => (f === sound ? asSpoken(sound, voice) : f)) })
  })
const asSpoken = ({ voice: _, music: __, ...sound }: KeptAsset & { kind: 'sound' }, voice: boolean): KeptAsset => ({ ...sound, ...(voice ? { voice: true } : { music: true }) })

/** Whether somebody speaks in a sound, by its first seconds. Never throws: one that cannot be looked at is music. */
async function guessed(path: string, reader: string, name: string, stop: AbortSignal, take = 0) {
  const got: Buffer[] = []
  try {
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', reader, '-t', String(LOOKED_AT), '-i', path, '-map', `0:a:${take}`, '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { stop, each: (d) => got.push(d) })
    const all = new Uint8Array(Buffer.concat(got))
    return isVoice(await traitsOf(new Int16Array(all.buffer, 0, all.length >> 1)), name)
  } catch (e) {
    stop.throwIfAborted()
    console.error('[kapecut] A sound could not be looked at:', e instanceof Error ? e.message : e)
    return false
  }
}
/** The same for the sounds an older KapeCut took in. True: something is new. The caller runs one at a time. */
export async function guessOlder(project: string, stop: AbortSignal): Promise<boolean> {
  let news = false
  for (const f of (await shown(project)).files) {
    if (f.kind !== 'sound' || f.voice || f.music) continue
    const kind = await kindOf(join(project, f.file))
    const voice = !!kind && 'reader' in kind && (await guessed(join(project, f.file), kind.reader, f.name, stop))
    await inLine(async () => {
      const { clips, files, ...rest } = await readList(project)
      const now = files.find((o) => o.file === f.file)
      if (now?.kind !== 'sound' || now.voice || now.music) return // the user was quicker
      await writeList(project, { ...rest, clips, files: files.map((o) => (o === now ? asSpoken(now, voice) : o)) })
      news = true
    })
  }
  return news
}

/** Takes a clip and its voice, or another file of the user's, out of the Project, to the OS trash. The user's own file is somewhere else and stays. */
export const removeFootage = (project: string, file: unknown, trash: Trash) =>
  inLine(async () => {
    const { clips, files, cutOuts = [] } = await readList(project)
    const asset = files.find((f) => f.file === file)
    if (asset) {
      await trash(join(project, asset.file))
      await rm(join(project, smallOf(asset.file)), { force: true, maxRetries: 5 }).catch(() => {})
      return await writeList(project, { clips, files: files.filter((f) => f !== asset), cutOuts })
    }
    const clip = clips.find((c) => c.file === file)
    if (!clip) throw new Error(`${file} is not one of your clips`)
    await trash(join(project, clip.file))
    if (clip.voice) await trash(join(project, clip.voice))
    if (clip.voice) await dropWave(project, clip.voice).catch(() => {})
    // What was made from it is of no use without it.
    for (const c of cutOuts) if (c.of === clip.file) await trash(join(project, c.file))
    await writeList(project, { clips: clips.filter((c) => c !== clip), files, cutOuts: cutOuts.filter((c) => c.of !== clip.file) })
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
    const [{ clips: kept, files, ...rest }, brief] = [await readList(project), await briefToChange(project)]
    const old = brief?.follow
    const clip = kept.find((c) => c.file === file)
    if (!clip && old?.file !== file) throw new Error('This clip is not there any more')
    if (clip && clip.seconds > MAX_FOLLOW * 60 + 1) throw new Error(`${clip.name} is over ${MAX_FOLLOW} minutes. Use a shorter video to follow`)
    // Each step leaves both of them on a list, so whatever stops it loses neither.
    if (old) {
      const as = called.get(resolve(project, old.file)) ?? { name: basename(old.file) }
      kept.push({ ...old, ...(await moved(project, FOLDER, plainName(as.name, 'mov').base, old)), ...as })
      await writeList(project, { ...rest, clips: kept, files })
    }
    let follow = null
    if (clip) {
      const { name, size, when, ...rest } = clip
      follow = { ...rest, ...(await moved(project, FOLLOW, 'video', clip)) }
      called.set(resolve(project, follow.file), { name, size, when })
    }
    await putBrief(project, { follow, studied: undefined })
    if (clip) await writeList(project, { ...rest, clips: kept.filter((c) => c !== clip), files })
  })

const LATE = 0.1 // seconds: a file that starts later than this was cut out of a longer one
/** The picture of a clip (null: none), its length in seconds (0: not known), which sound to take, and the second it starts at when that is not 0. timed: its times are kept, so that second counts. */
export async function probe(file: string, input: string[], stop: AbortSignal, timed = false) {
  let out = ''
  await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate,color_space,color_transfer,field_order,start_time:stream_disposition=attached_pic:stream_tags=language:format=duration,start_time', '-of', 'json', ...input, file], { stop, each: (d) => (out += d) })
  type Stream = { codec_type?: string; codec_name?: string; width?: number; height?: number; avg_frame_rate?: string; color_space?: string; color_transfer?: string; field_order?: string; start_time?: string; disposition?: { attached_pic?: number }; tags?: { language?: string } }
  const { streams = [], format } = JSON.parse(out) as { streams?: Stream[]; format?: { duration?: string; start_time?: string } }
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  // Sound that begins a moment before the picture has only its own lead-in there.
  const [starts, shows] = [Number(format?.start_time) || 0, Number(video?.start_time) || 0]
  const start = !timed || starts < LATE ? 0 : shows - starts < LATE ? Math.max(starts, shows) : starts
  const end = Number(format?.duration) || 0
  const seconds = end > start ? end - start : end // some files give their end for their length
  const [n, d] = (video?.avg_frame_rate ?? '').split('/').map(Number)
  const picture: (Picture & { codec?: string }) | null = video ? { codec: video.codec_name, width: video.width ?? 0, height: video.height ?? 0, rate: n > 0 && d > 0 ? Math.min(240, n / d) : 30, seconds, matrix: video.color_space, transfer: video.color_transfer, interlaced: /^(tt|bb|tb|bt)$/.test(video.field_order ?? '') } : null
  const sounds = streams.filter((s) => s.codec_type === 'audio')
  // Newer phones write a second sound that ffmpeg has no name for, beside the plain one.
  const known = sounds.flatMap((s, i) => (s.codec_name && s.codec_name !== 'unknown' ? [i] : []))
  const take = known[0] ?? 0
  // A recorder may keep each microphone on a track of its own, and the first may be silent: all are heard. Not those in several languages.
  const languages = new Set(known.map((i) => sounds[i].tags?.language).filter((l) => l && l !== 'und'))
  return { picture, sound: sounds.length > 0, take, all: languages.size > 1 ? [take] : known, codec: sounds[take]?.codec_name ?? '', seconds, start }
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
  /** Opens a clip, a picture or a font as a Scene would and says how it looks there. Throws in plain words when the app cannot. file: its path in the Project. */
  check: (file: string, stop: AbortSignal, kind: Opens) => Promise<Look>
  /** Free bytes on the Project's disk. */
  room?: () => Promise<number>
  /** follow: the one video to follow, into the hidden folder and the brief. The one before goes to the trash once it is there. */
  into?: Into
  trash?: Trash
}

/**
 * Copies clips, pictures, sounds and fonts into the Project, one after the other: files, or folders for those in them. The originals are only read.
 * One the app cannot play on this computer is made ready: a copy it can. One that cannot be used is named in `refused`, and the
 * next goes on. A stop leaves nothing half; clips already done stay.
 * The caller runs one at a time.
 */
export async function takeFootage(project: string, paths: string[], o: Options): Promise<Taken> {
  const room = o.room ?? (async () => ((s) => s.bavail * s.bsize)(await statfs(project)))
  const done: Taken = { added: [], already: [], refused: [], stopped: false }
  const unheard: NonNullable<Taken['unheard']> = []
  const dir = home(project)
  const follow = o.into === 'follow'
  if (follow && paths.length !== 1) throw new Error('Pick one video to follow. Everything else goes in Your files')
  await (follow ? briefToChange(project) : readList(project)) // nothing is copied that could not be kept

  const todo: Found[] = []
  for (const path of paths) {
    const name = basename(path)
    const found = await stat(path).catch(() => null)
    if (follow && found?.isDirectory()) return { ...done, refused: [{ name, why: 'it is a folder. Pick one video' }] }
    const files = found?.isDirectory() ? await ownIn(path).catch(() => []) : [path]
    if (!files.length) done.refused.push({ name, why: 'there is no video, picture, sound or font in this folder' })
    for (const file of files) {
      const s = found?.isDirectory() ? await stat(file).catch(() => null) : found
      todo.push({ path: file, name: basename(file), size: s?.isFile() ? s.size : 0, when: s?.mtimeMs ?? 0, gone: !s })
    }
  }
  if (todo.length > MAX_CLIPS) throw new Error(`That is over ${MAX_CLIPS} files. Add them in smaller groups`)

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
        for (const c of follow ? [] : (await readList(project)).clips) if (!same && c.name === f.name && c.size === f.size && c.when === f.when && (await o.check(c.file, o.signal, 'video').then(() => true, () => false))) same = c
        if (o.signal.aborted) break
        const has = follow ? undefined : (await readList(project)).files.find((c) => c.name === f.name && c.size === f.size && c.when === f.when)
        if (same) done.already.push(asClip(same))
        else if (has) done.already.push(asAsset(has))
        else {
          const clip = await takeOne(project, f, tmp, { ...o, room, progress, into: o.into ?? 'footage', unheard: (part) => unheard.push({ name: f.name, part }) })
          done.added.push(clip)
        }
      } catch (e) {
        if (o.signal.aborted) break
        const full = (e as NodeJS.ErrnoException).code === 'ENOSPC' || /No space left on device|There is not enough space/i.test(String(e))
        if (!(e instanceof Unusable) && !full) console.error(`[kapecut] A file could not be added: ${e instanceof Error ? e.message : e}`)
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
  return { ...done, ...(unheard.length && { unheard }), stopped: o.signal.aborted }
}

const copyTo = (f: Found, to: string, signal: AbortSignal, each: (part: number) => void) => {
  let copied = 0
  return pipeline(
    createReadStream(f.path, { highWaterMark: 2 ** 20 }),
    async function* (from: AsyncIterable<Buffer>) {
      for await (const data of from) {
        copied += data.length
        each(copied / f.size)
        yield data
      }
    },
    createWriteStream(to, { flags: 'wx' }),
    { signal },
  )
}

/** Makes one picture, sound or font in tmp, then moves it into footage/. */
async function takeAsset(project: string, f: Found, kind: Exclude<Kind, { what: 'video' }>, tmp: string, o: { signal: AbortSignal; check: Options['check']; room: () => Promise<number>; progress: (part: number, making?: boolean) => void }): Promise<Asset> {
  const most = { image: MAX_IMAGE, sound: MAX_SOUND, font: MAX_FONT }[kind.what]
  if (f.size > most) throw new Unusable(`it is over ${most / 2 ** 20 >= 1024 ? '1 GB' : `${most / 2 ** 20} MB`}. Use a smaller one`)
  if ((await o.room()) < 2 * f.size + MARGIN) throw new Unusable(FULL)
  const stopped = (e: unknown) => {
    if (o.signal.aborted || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
  }
  const { base } = plainName(f.name, 'mov')
  markCopied(tmp)
  try {
    await mkdir(tmp, { recursive: true })
    let name = kind.what === 'sound' ? `file${SOUND_EXT[kind.reader] ?? '.bin'}` : `file.${kind.ext}`
    await copyTo(f, join(tmp, name), o.signal, (part) => o.progress(0.5 * part))
    let asset: KeptAsset
    let small: Uint8Array | undefined
    if (kind.what === 'sound') {
      const input = ['-protocol_whitelist', 'file', '-f', kind.reader, '-i']
      const broken = (e: unknown) => {
        stopped(e)
        console.error(`[kapecut] A sound could not be read: ${e instanceof Error ? e.message : e}`)
        throw new Unusable('it is broken or not complete')
      }
      const info = await probe(join(tmp, name), input, o.signal).catch(broken)
      const tooLong = `it is over ${MAX_SOUND_MINUTES} minutes. Use a shorter one`
      if (!info.sound) throw new Unusable('there is no sound in it')
      if (info.seconds > MAX_SOUND_MINUTES * 60 + 1) throw new Unusable(tooLong)
      // Decoded whole: that proves it plays, and how long it really is, which the head of an MP3 may not know.
      const keep = PLAYS.test(info.codec) && kind.reader in SOUND_EXT
      if (!keep && (await o.room()) < info.seconds * VOICE_RATE + MARGIN) throw new Unusable(FULL)
      let seconds = 0
      await run('ffmpeg', ['-v', 'error', '-nostdin', ...input, join(tmp, name), '-map', `0:a:${info.take}`, '-t', String(MAX_SOUND_MINUTES * 60 + 2), ...(keep ? ['-f', 'null'] : ['-sample_fmt', 's16', '-c:a', 'flac', '-f', 'flac']), '-progress', 'pipe:1', keep ? '-' : join(tmp, 'ready.flac')], {
        stop: o.signal,
        each: (data) => {
          for (const [, us] of String(data).matchAll(/out_time_us=(\d+)/g)) seconds = Number(us) / 1e6
          if (info.seconds) o.progress(0.5 + 0.45 * Math.min(1, seconds / info.seconds), !keep)
        },
      }).catch(broken)
      if (seconds < 0.02) throw new Unusable('there is no sound in it')
      if (seconds > MAX_SOUND_MINUTES * 60 + 1) throw new Unusable(tooLong)
      const voice = await guessed(join(tmp, name), kind.reader, f.name, o.signal, info.take)
      if (!keep) name = 'ready.flac'
      asset = asSpoken({ kind: 'sound', file: '', name: f.name, seconds: Math.round(seconds * 1000) / 1000 }, voice)
    } else {
      if (kind.what === 'image' && kind.ext === 'svg' && !(await svgWhole(join(tmp, name)))) throw new Unusable('a part of it is in another file. Save it as a PNG, then add that')
      if (kind.what === 'image' && kind.ext === 'heic') {
        // Every Mac comes with a program that reads them. Elsewhere there is none to count on, and ffmpeg may give one tile of the picture.
        if (process.platform !== 'darwin') throw new Unusable('this computer cannot read HEIC photos. Save it as a JPG, then add that')
        o.progress(0.5, true)
        await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', join(tmp, name), '--out', join(tmp, 'ready.jpg')], { stop: o.signal }).catch((e) => (stopped(e), Promise.reject(new Unusable('it is broken or not complete'))))
        name = 'ready.jpg'
      }
      const stop = new Promise<never>((_, fail) => o.signal.addEventListener('abort', () => fail(new Error('stopped')), { once: true }))
      stop.catch(() => {})
      const look = await Promise.race([o.check(`${HOME}/${basename(tmp)}/${name}`, o.signal, kind.what), stop]).catch((e) => {
        throw o.signal.aborted ? e : new Unusable(e instanceof Error ? e.message : String(e))
      })
      small = look.small
      if (kind.what === 'font') asset = { kind: 'font', file: '', name: f.name, family: await fontName(join(tmp, name), f.name) }
      else {
        // An SVG is a page that may have programs in it, and may move by the clock: only a picture of it ever comes in.
        if (look.made) {
          const made = readerOf(Buffer.from(look.made))
          const ext = made !== 'heic' && (made?.reader === 'png_pipe' ? 'png' : made?.reader === 'jpeg_pipe' && 'jpg')
          if (!ext) throw new Unusable('KapeCut could not draw it')
          name = `made.${ext}`
          await writeFile(join(tmp, name), look.made)
        } else if (kind.ext === 'svg') throw new Unusable('KapeCut could not draw it')
        asset = { kind: 'image', file: '', name: f.name, width: look.width, height: look.height, clear: !!look.clear, ...(isLogo(f.name) && { logo: true }) }
      }
    }
    o.progress(0.95)
    if (o.signal.aborted) throw new Error('stopped')
    return await inLine(async () => {
      const { clips, files, ...rest } = await readList(project) // first: a file that cannot be put on the list does not land
      const { file } = await land(project, FOLDER, base, join(tmp, name), null)
      asset.file = file
      if (small && asset.kind !== 'sound') await putFile(join(home(project), 'small', basename(smallOf(file))), small).then(() => Object.assign(asset, { small: smallOf(file) }), (e) => console.error('[kapecut] A small picture could not be kept:', e))
      await writeList(project, { ...rest, clips, files: [...files, { ...asset, size: f.size, when: f.when }] })
      return asAsset(asset)
    })
  } finally {
    forgetCopied(tmp)
  }
}
const isLogo = (name: string) => /(^|[^\p{L}])logo/iu.test(name)

/** Makes one clip and its voice in tmp, then moves both into footage/. */
async function takeOne(project: string, f: Found, tmp: string, o: Omit<Options, 'progress' | 'room'> & { room: () => Promise<number>; progress: (part: number, making?: boolean) => void; unheard: (part: boolean) => void }): Promise<Own> {
  if (f.gone) throw new Unusable('it is not there any more')
  if (!f.size) throw new Unusable('it is empty')
  if (f.size > MAX_BYTES) throw new Unusable('it is over 32 GB. Use a shorter clip')
  const follow = o.into === 'follow'
  const kind = await kindOf(f.path)
  if (kind === undefined) throw new Unusable('KapeCut may not read it')
  if (follow && kind?.what === 'image') throw new Unusable('it is a picture, not a video')
  if (follow && kind?.what === 'sound') throw new Unusable('it has only sound, no picture')
  if (kind === null || (follow && kind.what === 'font')) throw new Unusable(follow ? 'it is not a video' : await whyNot(f.path))
  if (!follow) {
    const { clips, files } = await readList(project)
    if (clips.length + files.length >= MAX_CLIPS) throw new Unusable(`there are ${MAX_CLIPS} files already. Take some out first`)
  }
  if (kind.what !== 'video') return takeAsset(project, f, kind, tmp, o)
  const opens = kind.reader === 'mov' || kind.reader === 'matroska' // the app has a reader for it
  // The reader is named: a text that is really a playlist would have ffmpeg open other files.
  const input = ['-protocol_whitelist', 'file', '-f', kind.reader]
  const broken = (e: unknown) => {
    if (o.signal.aborted || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
    console.error(`[kapecut] A clip could not be read: ${e instanceof Error ? e.message : e}`)
    throw new Unusable('it is broken or not complete')
  }
  const info = await probe(f.path, [...input, '-i'], o.signal, opens).catch(broken)
  // The times of the file are kept (copyts), so second 0 of the voice is second 0 of the picture: a clip trimmed on a phone
  // still holds what was cut off. One cut out of a long recording counts from where it starts. The other kinds may start at any
  // second: there ffmpeg counts both from the first.
  const timed = [...(opens ? ['-copyts', ...(info.start ? ['-itsoffset', String(-info.start)] : [])] : []), ...input, '-i']
  if (!info.picture && info.sound && !follow) return takeAsset(project, f, { what: 'sound', reader: kind.reader }, tmp, o)
  if (!info.picture) throw new Unusable(info.sound ? 'it has only sound, no picture' : 'it has no picture')
  const [most, what] = follow ? [MAX_FOLLOW, 'video'] : [MAX_MINUTES, 'clip']
  const tooLong = `it is over ${most} minutes. Use a shorter ${what}`
  if (info.seconds > most * 60 + 1) throw new Unusable(tooLong)
  if ((await o.room()) < (opens ? f.size : roomFor(info.picture)) + (info.sound ? info.seconds * VOICE_RATE : 0) + MARGIN) throw new Unusable(FULL)

  // ffmpeg's last words do not always say it.
  const isFull = async (e: unknown) => /No space left|not enough space/i.test(String(e)) || (await o.room()) < NO_ROOM
  const { base, ext: own } = plainName(f.name, kind.reader)
  markCopied(tmp) // the app's work, not the Agent's
  try {
    await mkdir(tmp, { recursive: true })
    const stopped = new Promise<never>((_, fail) => (o.signal.aborted ? fail(new Error('stopped')) : o.signal.addEventListener('abort', () => fail(new Error('stopped')), { once: true })))
    stopped.catch(() => {})
    const look = (name: string) =>
      Promise.race([o.check(`${HOME}/${basename(tmp)}/${name}`, o.signal, 'video'), stopped]).catch((e) => {
        throw o.signal.aborted ? e : new Unusable(e instanceof Error ? e.message : String(e))
      })
    let name = `clip${own}`
    let seen: Look | undefined
    let part = 0 // of the work, once the picture is there
    if (opens) {
      // One that starts later is written anew, its pictures as they are, so that it starts at 0: the app counts from there.
      const copy = info.start
        ? run('ffmpeg', ['-v', 'error', '-nostdin', ...timed, f.path, '-map', '0:V:0', '-c', 'copy', join(tmp, name)], { stop: o.signal })
        : copyTo(f, join(tmp, name), o.signal, (part) => o.progress(0.4 * part))
      await copy.catch(async (e) => {
        if (!info.start || o.signal.aborted || (await isFull(e))) throw e
        await rm(join(tmp, name), { force: true })
        console.error(`[kapecut] A clip that starts late could not be copied: ${e instanceof Error ? e.message : e}`)
      })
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
      const made = await makeReady(tmp, [...timed, f.path], info.picture, { stop: o.signal, each: (done) => o.progress(from + (0.85 - from) * done, true) }).catch(async (e) => {
        if (await isFull(e)) throw new Unusable(FULL)
        return broken(e)
      })
      if (!made) throw new Unusable(NO_ENCODER)
      part = 0.85
      name = 'ready.mp4'
      seen = await look(name)
    }
    const video = join(tmp, name)
    const flac = join(tmp, 'voice.flac')
    let sound = info.sound ? flac : null
    if (sound) {
      // Sound may start late or have holes, which aresample fills with silence. Its own limit for a hole is 0.1 s, which would
      // hide three Frames. From the user's own file: a clip made ready has no sound.
      const even = 'aresample=48000:async=1:min_hard_comp=0.01:first_pts=0'
      const mixed = `${info.all.map((n) => `[0:a:${n}]${even},aformat=channel_layouts=stereo[a${n}];`).join('')}${info.all.map((n) => `[a${n}]`).join('')}amix=inputs=${info.all.length}:normalize=0`
      const one = ['-map', `0:a:${info.take}`, '-af', even]
      /** All its tracks as one. They may be too loud together, so their loudest moment is found first. null: they could not be read. */
      const together = async () => {
        if (info.all.length < 2) return null
        let peak = 0
        let odd: Buffer = Buffer.alloc(0)
        const each = (data: Buffer) => {
          const all = Buffer.concat([odd, data])
          const n = all.length >> 2
          for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(all.readFloatLE(4 * i)))
          odd = all.subarray(4 * n)
        }
        try {
          await run('ffmpeg', ['-v', 'error', '-nostdin', ...timed, f.path, '-filter_complex', mixed, '-f', 'f32le', 'pipe:1'], { stop: o.signal, each })
          return ['-filter_complex', `${mixed},volume=${Math.min(1, 0.98 / (peak || 1)).toFixed(4)}`]
        } catch (e) {
          if (o.signal.aborted) throw e
          return null
        }
      }
      const from = (await together()) ?? one
      const listen = (more: string[]) => run('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...more, ...timed, f.path, ...from, '-ac', '2', '-sample_fmt', 's16', '-c:a', 'flac', '-progress', 'pipe:1', flac], {
        stop: o.signal,
        each: (data) => {
          const at = Number(/out_time_us=(\d+)/.exec(String(data))?.[1] ?? 0) / 1e6
          if (info.seconds) o.progress(part + (0.95 - part) * Math.min(1, at / info.seconds))
        },
      })
      // A sound that cannot be read is no reason to do without the picture: what can be read of it is taken, else the clip has no voice.
      const lost = async (e: unknown) => {
        if (o.signal.aborted) throw e
        if (await isFull(e)) throw new Unusable(FULL)
        console.error(`[kapecut] The sound of a clip could not be read: ${e instanceof Error ? e.message : e}`)
        return true
      }
      const bad = await listen([]).then(() => false, lost)
      const none = bad && (await listen(['-max_error_rate', '1']).then(() => false, lost))
      if (none || !(await readFlac(flac))) sound = null // its track may be there and hold nothing
      if (bad) o.unheard(!!sound)
    }
    o.progress(0.95)
    if (o.signal.aborted) throw new Error('stopped')
    if (seen.seconds > most * 60 + 1) throw new Unusable(tooLong) // the header said less, or nothing
    const looks = { seconds: seen.seconds, width: seen.width, height: seen.height }
    const from = { size: f.size, when: f.when, name: f.name }
    if (!follow)
      return await inLine(async () => {
        const { clips, files, ...rest } = await readList(project)
        const clip: Clip = { ...(await land(project, FOLDER, base, video, sound)), name: f.name, ...looks }
        await writeList(project, { ...rest, clips: [...clips, { ...clip, ...from }], files })
        return clip
      }).then(async (clip) => {
        if (clip.voice) await voiceWave(project, clip.voice, true) // so the film opens at once with it. Without one it is worked out then
        return clip
      })
    return await inLine(async () => {
      const old = (await briefToChange(project))?.follow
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
