import { readFile, rename, rm, stat, writeFile, type FileHandle } from 'node:fs/promises'
import { closeSync, existsSync, fstatSync, openSync, readFileSync, renameSync, statSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

let seq = 0
const OWN_TMP = new RegExp(`\\.${process.pid}-\\d+\\.tmp$`)
/** True for a temp file writeAtomic of this app made (its name carries the pid), not one of Claude's. */
export const ownTemp = (file: string) => OWN_TMP.test(file)

// Files the app moved into place whole (an Export's MP4): the watcher's next event for one is the app's own.
const landed = new Set<string>()
export const markLanded = (file: string) => void landed.add(resolve(file))
/** True once for a file markLanded named, then forgotten. */
export const ownLanded = (file: string) => landed.delete(resolve(file))

// Files and folders the app copied into the Project for the user. A long copy sends several events, so a name stays for a moment.
const copied = new Set<string>()
export const markCopied = (file: string) => void copied.add(resolve(file))
/** The copy ended: its last event is still on its way. now: it never happened. */
export const forgetCopied = (file: string, now = false) =>
  now ? void copied.delete(resolve(file)) : void setTimeout(() => copied.delete(resolve(file)), 2000).unref()
/** True for a file the app is copying in, or just did, alone or in a folder. */
export const ownCopy = (file: string): boolean => {
  const at = resolve(file)
  return copied.has(at) || (dirname(at) !== at && ownCopy(dirname(at)))
}

/**
 * Temp file, then rename: a crash mid-write never leaves a half-written file where Claude reads it. Each write has its
 * own temp name, so two at once never rename each other's half. On Windows the rename fails while another process
 * (Claude, an editor) has the file open, so it retries for about a second. skills/kapecut/mark-done.mjs, Claude's
 * side of notes.json, change-hand-edit.mjs beside it, and readNotes in src/renderer/notes/notes.ts (the read side) copy this retry, a 25 ms step for about
 * a second: change all four together. readNotes times its second on the clock, as each of its reads is a fetch that
 * can take 100+ ms (#29); a rename or write here is quick, so 41 steps are that second.
 * was: what the file held when data was made from it; a save that landed since is not written over (SavedMeanwhile).
 */
export async function writeAtomic(file: string, data: string | Uint8Array, was?: string) {
  const tmp = `${file}.${process.pid}-${++seq}.tmp`
  await orGone(tmp, writeFile(tmp, data).catch(notSaved(dirname(file))))
  await orGone(tmp, was === undefined ? move(tmp, file) : moveOver(tmp, file, String(data), was))
}

/** Whether the computer let no file be made in a folder. Windows says ENOENT when Controlled folder access refuses it, as if the folder were not there. */
export const isRefused = (e: unknown) => ['ENOENT', 'EPERM', 'EACCES', 'EROFS', 'EBADF'].includes((e as NodeJS.ErrnoException).code ?? '')
/** Says in words for the user why no new file could be made in `dir`. */
const notSaved = (dir: string) => (e: NodeJS.ErrnoException): never => {
  if (!isRefused(e)) throw e
  console.error('[kapecut] No file could be made:', e)
  const why = !existsSync(dir)
    ? `The folder ${dir} is not there any more, so nothing was saved. Put it back, or open the film from where it is now`
    : process.platform === 'win32'
      ? `Windows did not let KapeCut save in ${dir}. Move this folder out of Videos, Documents or Desktop and open it from there, or allow KapeCut in Windows Security under Ransomware protection`
      : `KapeCut may not save in ${dir}. Move this folder somewhere else and open it from there`
  throw new Error(why) // without the code: EPERM here is not a file that is open elsewhere
}

/** Renames tmp to its real name with that retry. Given up, it removes tmp (a file or a folder) and throws. */
export const moveInto = (tmp: string, to: string) => orGone(tmp, move(tmp, to))
/** Work that makes `made`, which is gone again when it fails. A full disk is said in words for the user. */
export const orGone = (made: string, work: Promise<void>) =>
  work.catch(async (e) => {
    await rm(made, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
    throw e.code === 'ENOSPC' ? Object.assign(new Error('The disk is full, so nothing was saved. Make some room, then try again'), { code: e.code }) : e
  })

/** Writes a piece of a video at its place, all of it: a disk that is nearly full may take only a part and say no word. Throws in words for the user. */
export async function writeWhole(file: FileHandle, data: Uint8Array, position: number) {
  const full = () => new Error('the disk is full. Make some room, then try again')
  for (let at = 0; at < data.byteLength; ) {
    const { bytesWritten } = await file.write(data, at, data.byteLength - at, position + at).catch((e) => {
      console.error('[kapecut] A piece of a video could not be written:', e)
      throw e.code === 'ENOSPC' ? full() : new Error('the video could not be written to the disk. Try again')
    })
    if (!bytesWritten) throw full()
    at += bytesWritten
  }
}

/** Someone else saved the file this names since it was read: what was made from it would take their save away. */
class SavedMeanwhile extends Error {}
/** Whether another app has the file open, as Windows says it. */
const isOpen = (e: unknown) => ['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')
/** Does it again for about a second while another app has the file open. */
export async function retried<T>(job: () => T | Promise<T>) {
  for (let i = 0; ; i++) {
    try {
      return await job()
    } catch (e) {
      if (i >= 40 || !isOpen(e)) throw e
      await sleep(25)
    }
  }
}
const textNow = (file: string) => {
  try {
    return readFileSync(file, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw e
  }
}
const openElsewhere = (file: string) => (e: unknown): never => {
  throw isOpen(e) ? new Error(`${basename(file)} is open in another app or locked, so your change was not saved. Try again in a moment`) : e
}
/** What a file others save too holds, '' without one, with that retry. */
export const readText = (file: string) => retried(() => textNow(file)).catch(openElsewhere(file))
/**
 * A JSON file of KapeCut's own in the Project's hidden folder, read to be changed and written back; null when there is none. Throws, in words for the
 * user, while another program holds it and when KapeCut cannot use it: a write made from nothing would lose what is in it. most: bytes.
 */
export async function readToChange(file: string, most: number): Promise<Record<string, unknown> | null> {
  const text = await retried(async () => ((await stat(file)).size > most ? '' : readFile(file, 'utf8'))).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return null
    return isOpen(e) ? openElsewhere(file)(e) : ''
  })
  if (text === null) return null
  try {
    const json = JSON.parse(text)
    if (json?.version === 1) return json
  } catch {} // not whole
  throw new Error(`${basename(file)} cannot be used as it is, so KapeCut left it alone and saved nothing. Take it out of the hidden folder .kapecut of this Project, then try again`)
}
/** The text of a file of KapeCut's own that has to be known before anything goes on, null without one, with that retry. */
export function readNow(file: string): string | null {
  for (let i = 0; ; i++) {
    try {
      return readFileSync(file, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
      if (i >= 40 || !isOpen(e)) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
    }
  }
}
/** A file that cannot be read as it is may be half written. Throws SavedMeanwhile when it is another one a moment later. */
export async function unlessHalf(file: string, text: string) {
  await sleep(25)
  if ((await readText(file)) !== text) throw new SavedMeanwhile(basename(file))
}

/** Renames with that retry. Given up, it throws and leaves both as they are. */
export const move = (from: string, to: string) => retried(() => rename(from, to))

/**
 * Puts tmp, which holds `text`, in the place of `to` with that retry, unless `to` no longer holds `was`. A rename takes some
 * 0.1 ms, in which someone else's save would still be lost, so both ways to save are looked for. A temp file and a rename show
 * first as a change in the folder: it has to rest for a moment. A write straight into the file goes into the one that was
 * replaced: that is read again after, and put back as they saved it.
 */
const moveOver = (tmp: string, to: string, text: string, was: string) =>
  retried(async () => {
    const saved = () => new SavedMeanwhile(basename(to))
    const folder = () => statSync(dirname(to), { bigint: true }).mtimeNs
    for (let i = 0, seen; i < 20 && seen !== (seen = folder()); i++) await sleep(4) // one that never rests is no reason to wait for ever
    if (textNow(to) !== was) throw saved()
    // Windows lets nobody replace a file that is open: no such save there, and this would stop the rename itself.
    const old = was && process.platform !== 'win32' ? openSync(to, 'r') : undefined
    const stamp = () => {
      const { mtimeNs, size } = fstatSync(old!, { bigint: true })
      return `${mtimeNs} ${size}`
    }
    try {
      const before = old !== undefined && stamp()
      if (textNow(to) !== was) throw saved()
      renameSync(tmp, to)
      if (!before) return
      if (stamp() === before) await sleep(4) // it may be open already, and written in a moment
      if (stamp() === before) return
      for (let i = 0, seen; i < 20 && seen !== (seen = stamp()); i++) await sleep(4) // the rest of it
      await writeAtomic(to, readFileSync(old!, 'utf8'), text)
      throw saved()
    } finally {
      if (old !== undefined) closeSync(old)
    }
  })

/**
 * Runs an edit of files that others save too, from the start again when one of them saved meanwhile. After a few times it
 * gives up: the file is as they have it, and the user is told that theirs was not saved.
 */
export async function overSaves<T>(edit: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await edit()
    } catch (e) {
      if (!(e instanceof SavedMeanwhile)) throw e
      if (i >= 5) throw new Error(`${e.message} was saved again and again by your AI or another app, so your change was not saved. Try again in a moment`)
      await sleep(20 * i)
    }
  }
}

// Per file the app writes for Claude (notes.json, project.json): the app's last finished write and the ones still being
// renamed into place, so the watcher can tell the app's own writes from Claude's. The previous write stays "last" until
// the next one lands, so its late watcher event is still recognised.
const written = new Map<string, { last?: string; pending: Set<string> }>()

/** writeAtomic, remembered so ownWrite can tell it from Claude's writes. */
export async function writeOwned(file: string, text: string, was?: string) {
  const mine = written.get(file) ?? written.set(file, { pending: new Set() }).get(file)!
  mine.pending.add(text) // before the rename: the watcher may report it before writeAtomic returns
  try {
    await (was === undefined ? writeAtomic(file, text) : writeAtomic(file, text, was).catch(openElsewhere(file)))
    mine.last = text
  } finally {
    mine.pending.delete(text)
  }
}

/** What the app last wrote to file, if anything. */
export const lastOwnWrite = (file: string) => written.get(file)?.last

/**
 * True when file holds what the app itself wrote there, so a watcher event for it is the app's own write (or Claude
 * wrote the very same bytes) and nothing needs reloading.
 */
export function ownWrite(file: string) {
  const mine = written.get(file)
  if (!mine) return false
  try {
    // Sizes first: main reads only a file as big as one of its own writes, never whatever size someone else wrote.
    const size = statSync(file).size
    const ours = [mine.last, ...mine.pending].filter((s) => s !== undefined && Buffer.byteLength(s) === size)
    return ours.length > 0 && ours.includes(readFileSync(file, 'utf8'))
  } catch {
    return false // gone or unreadable: let the page find out
  }
}
