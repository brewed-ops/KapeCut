import { createHash } from 'node:crypto'
import { constants, createWriteStream, type Stats } from 'node:fs'
import { copyFile, link, lstat, mkdir, mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { makeReady } from '../convert'
import { staysUnder } from '../file-under'
import { kindOf, PLAYS, SOUND_EXT, svgWhole } from '../footage-kinds'
import { probe } from '../footage'
import { readerOf, run } from '../study/ffmpeg'

// A file from the web for a film (ADR 0037): what it is comes from its first bytes, never from its name or what the site calls it.

/** Where they are, in the Project. */
export const FROM_WEB = 'from-web'
const MB = 2 ** 20
/** Bytes of one file, and of all of a Run. */
export const LIMITS = { one: 100 * MB, all: 400 * MB }
const SHOWS = /^(h264|vp8|vp9|av1)$/ // what the player of every KapeCut opens

/** For the AI: why a file was not saved. */
export class NotSaved extends Error {}
export type Got = { file: string; kind: 'picture' | 'svg' | 'video' | 'sound' | 'font'; bytes: number; w?: number; h?: number; seconds?: number }

/** The name in from-web/ without an ending: letters, numbers, dots and dashes, and never one Windows keeps for itself. */
export function plainName(name: unknown): string {
  const last = String(typeof name === 'string' ? name : '').split(/[\\/]/).pop()!
  const base = last.replace(/\.[a-z0-9]{2,5}$/i, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}._]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60)
  return !base || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base) ? `file${base && `-${base}`}` : base
}

/** An SVG as a picture that does nothing by itself: it may be put into a page as it is. Its size is written on it, as a canvas draws none without. */
export function stillSvg(text: string): { text: string; w: number; h: number } | null {
  if (/<\s*(?:[\w-]+:)?(script|foreignObject|animate\w*|set|iframe|handler|listener)\b|<!ENTITY|\son\w+\s*=|javascript:|@keyframes|<\?xml-stylesheet/i.test(text)) return null
  const head = /<svg\b[^>]*>/i.exec(text)?.[0]
  if (!head) return null
  const of = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']\\s*([^"']+)`, 'i').exec(head)?.[1]
  const px = (v?: string) => (v && /^[\d.]+\s*(px)?\s*$/.test(v) ? parseFloat(v) : 0)
  const box = (of('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  const [w, h] = [px(of('width')) || (box[2] > 0 ? box[2] : 0), px(of('height')) || (box[3] > 0 ? box[3] : 0)]
  if (!w || !h) return null
  const sized = head.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/^<svg/i, `<svg width="${w}" height="${h}"`)
  return { text: text.replace(head, () => sized), w: Math.round(w), h: Math.round(h) }
}

const there = (path: string): Promise<Stats | null> => lstat(path).catch(() => null)
const sumOf = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex')
/** Puts a whole file into the folder under a name that is free; the same file once more is the one that is there. */
async function land(project: string, from: string, base: string, ext: string) {
  const dir = join(project, FROM_WEB)
  if (!staysUnder(project, dir) || (await there(dir))?.isSymbolicLink()) throw new NotSaved(`${FROM_WEB} leads out of the film folder, so nothing is saved there.`)
  await mkdir(dir, { recursive: true })
  const [{ size }, sum] = [await stat(from), await sumOf(from)]
  for (let n = 1; ; n++) {
    const file = `${FROM_WEB}/${base}${n > 1 ? `-${n}` : ''}${ext}`
    const to = join(project, file)
    const had = await there(to)
    if (had?.isFile() && had.size === size && (await sumOf(to)) === sum) return file
    if (had) continue
    try {
      // Whole at once and never over another; a disk that has no links gets a copy
      await link(from, to).catch((e) => (e.code === 'EEXIST' ? Promise.reject(e) : copyFile(from, to, constants.COPYFILE_EXCL)))
      return file
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
}

/** What it is, and made into what a film can use where KapeCut has a way. path: the file in dir. */
async function readied(dir: string, path: string, stop: AbortSignal): Promise<{ path: string; ext: string } & Omit<Got, 'file' | 'bytes'>> {
  const kind = await kindOf(path)
  const no = (why: string) => new NotSaved(why)
  if (!kind) throw no('That is no picture, video, sound or font, so nothing was saved. For a page use open_page.')
  if (kind.what === 'font') return { path, ext: `.${kind.ext}`, kind: 'font' }
  const broken = (e: unknown) => {
    if (stop.aborted) throw no('It took too long, so nothing was saved.')
    console.error('[kapecut] A file from the web could not be read:', e)
    throw no('The file is broken or not complete, so nothing was saved.')
  }
  const from = (reader: string) => ['-protocol_whitelist', 'file', '-f', reader]
  if (kind.what === 'image') {
    if (kind.ext === 'heic') throw no('That is a HEIC picture, which a film cannot show. Look for it as a JPG or PNG.')
    if (kind.ext === 'svg') {
      const still = (await svgWhole(path)) ? stillSvg(await readFile(path, 'utf8')) : null
      if (!still) throw no('That SVG moves, has a program in it or needs other files, so nothing was saved. Look for it as a PNG.')
      await writeFile(path, still.text)
      return { path, ext: '.svg', kind: 'svg', w: still.w, h: still.h }
    }
    const file = await open(path)
    const head = await file.read(Buffer.alloc(4096), 0, 4096, 0).then((r) => r.buffer.subarray(0, r.bytesRead)).finally(() => file.close())
    const reader = readerOf(head)
    const size = reader && reader !== 'heic' ? await probe(path, [...from(reader.reader), '-i'], stop).catch(() => null) : null // an ffmpeg that cannot read this kind says nothing of the browser
    return { path, ext: `.${kind.ext}`, kind: 'picture', ...(size?.picture?.width && { w: size.picture.width, h: size.picture.height }) }
  }
  const input = [...from(kind.reader), '-i']
  const info = await probe(path, input, stop).catch(broken)
  const seconds = Math.round(info.seconds * 100) / 100
  if (kind.what === 'sound' || !info.picture) {
    if (!info.sound) throw no('There is no sound and no picture in it, so nothing was saved.')
    if (PLAYS.test(info.codec) && Object.hasOwn(SOUND_EXT, kind.reader)) return { path, ext: SOUND_EXT[kind.reader], kind: 'sound', seconds }
    const flac = join(dir, 'ready.flac')
    await run('ffmpeg', ['-v', 'error', '-nostdin', ...input, path, '-map', `0:a:${info.take}`, '-sample_fmt', 's16', '-c:a', 'flac', flac], { stop }).catch(broken)
    return { path: flac, ext: '.flac', kind: 'sound', seconds }
  }
  const { width: w, height: h, codec } = info.picture
  if (SHOWS.test(codec ?? '') && (kind.reader === 'mov' || kind.reader === 'matroska')) return { path, ext: kind.reader === 'mov' ? '.mp4' : '.webm', kind: 'video', w, h, seconds }
  if (!(await makeReady(dir, [...input, path], info.picture, { stop, each: () => {} }).catch(broken))) throw no('A film cannot show this kind of video. Look for it as an MP4.')
  return { path: join(dir, 'ready.mp4'), ext: '.mp4', kind: 'video', w, h, seconds }
}

/**
 * Saves one file. from: its answer, or the text of a drawing KapeCut has already. work: a hidden folder of the Project for what is not whole yet. spend: takes so many bytes of what this Run may still get; false when they are used up.
 */
export async function saveFile(o: { project: string; work: string; name: unknown; from: () => Promise<Response> | string; spend: (bytes: number) => boolean; stop: AbortSignal }): Promise<Got> {
  await mkdir(o.work, { recursive: true })
  const dir = await mkdtemp(join(o.work, 'new-'))
  const late = () => new NotSaved('It took too long, so nothing was saved.')
  try {
    const path = join(dir, 'file')
    const given = await Promise.resolve(o.from()).catch(() => Promise.reject(o.stop.aborted ? late() : new NotSaved('It could not be reached.')))
    if (typeof given === 'string') await writeFile(path, given)
    else {
      if (!given.ok || !given.body) throw new NotSaved(`The site did not give it (${given.status}).`)
      const large = () => new NotSaved(`It is larger than ${LIMITS.one / MB} MB. Look for a smaller one.`)
      if (Number(given.headers.get('content-length')) > LIMITS.one) throw large()
      let size = 0
      const count = new Transform({ transform: (part: Buffer, _, done) => ((size += part.length) > LIMITS.one ? done(large()) : o.spend(part.length) ? done(null, part) : done(new NotSaved('This film took enough from the web. Go on with what is there.'))) })
      await pipeline(Readable.fromWeb(given.body as import('node:stream/web').ReadableStream), count, createWriteStream(path), { signal: o.stop }).catch((e) => Promise.reject(e instanceof NotSaved ? e : o.stop.aborted ? late() : new NotSaved(e.code === 'ENOSPC' ? 'The disk is full, so nothing was saved.' : 'It broke off on the way.')))
      if (!size) throw new NotSaved('It is empty.')
    }
    const { path: ready, ext, ...more } = await readied(dir, path, o.stop)
    return { file: await land(o.project, ready, plainName(o.name), ext), ...more, bytes: (await stat(ready)).size }
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch((e) => console.error('[kapecut] A half file from the web stays:', e))
  }
}
