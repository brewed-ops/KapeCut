import { constants, existsSync, lstatSync, statSync } from 'node:fs'
import { copyFile, lstat, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, relative, resolve, sep } from 'node:path'
import { isDeepStrictEqual as same } from 'node:util'
import { HAND_KEYS, parseProject, parseStart, whyKept, type Audio, type HandKey, type SceneEntry } from '../renderer/viewer/project'
import { editKey, withChanges } from '../renderer/viewer/edits'
import { firstPage, twinName } from '../renderer/viewer/clip-name'
import { fileOf, plainEntry, stripOf } from '../renderer/viewer/strips'
import { OVER } from '../renderer/over/over'
import { following, type InTime } from '../renderer/timeline/following'
import { withJoins, type TimeShift } from '../renderer/timeline/strip-edits'
import { applyChanges, changesBetween } from './changes'
import { EDITS, readHandEdits, readHandChange, writeHandEdits, type HandEdits } from './hand-edits'
import { createHandWins, type ByHand, type HandWins, type Lost } from './hand-wins'
import { fieldsOf, putJson } from './film/files'
import { inside, staysUnder } from './file-under'
import { filmCard, putAway } from './brand/files'
import { forgetCopied, lastOwnWrite, markCopied, markLanded, orGone, overSaves, ownLanded, readNow, readText, unlessHalf, writeOwned } from './owned-writes'
import { ownPage, withCut, type Mine } from './own-page'
import { sameVoice, swapEdits, swapEntry, swapVoice, type Was } from './swap'
import { createUndoList, type UndoList, type UndoNames } from './undo-list'
import { isHalf, isHidden, MAX_LISTED } from '../renderer/files/kind'
import { PHOTO_SECONDS } from '../renderer/by-hand/place'

const MAX_FILE = 2 ** 30 // a whole audio file is decoded in memory; an hour of 48 kHz stereo WAV is ~700 MB
const MAX_PROJECT_JSON = 2 ** 20

/**
 * Copies a file dropped on the window into the Project folder, any kind, and returns its name there. A name already taken
 * gets -2, -3... (the copy itself refuses to overwrite, so a file appearing meanwhile is safe too). A file already inside
 * the Project is not copied again (copied: false): its path in the Project comes back.
 */
export async function copyIn(dir: string, src: string): Promise<{ name: string; copied: boolean }> {
  const name = basename(src)
  const found = await stat(src).catch(() => null)
  if (found?.isDirectory()) throw new Error(`${name} is a folder. Drop it alone to open it as a Project`)
  if (!found?.isFile()) throw new Error(`${name} is not a file`)
  if (found.size > MAX_FILE) throw new Error(`${name} is over 1 GB`)
  const [real, root] = [await realpath(src), await realpath(dir)]
  if (inside(root, real)) return { name: relative(root, real).split(sep).join('/'), copied: false }
  const ext = extname(name)
  for (let i = 1; i < 1000; i++) {
    const to = i === 1 ? name : `${name.slice(0, name.length - ext.length)}-${i}${ext}`
    const taken = await lstat(join(dir, to)).catch(() => null)
    if (taken) continue // before the mark: a file already there is not the app's copy
    markCopied(join(dir, to)) // first: the watcher may report it before the copy ends
    try {
      await copyFile(src, join(dir, to), constants.COPYFILE_EXCL)
      forgetCopied(join(dir, to))
      return { name: to, copied: true }
    } catch (e) {
      forgetCopied(join(dir, to), true)
      if ((e as NodeJS.ErrnoException).code === 'ENOSPC') await orGone(join(dir, to), Promise.reject(e)) // half of it is there
      // Taken by a file (EEXIST), a folder or a link (EPERM / EISDIR on Windows): try the next name.
      if (!(await lstat(join(dir, to)).catch(() => null))) throw e
    }
  }
  throw new Error(`Too many files named like ${name} in the Project`)
}

/** What a drop on the window does: one folder opens as a Project, anything else is copied in. */
export function readDrop(paths: unknown): { open: string } | { copy: string[] } {
  if (!Array.isArray(paths) || !paths.length || !paths.every((p) => typeof p === 'string' && p)) throw new Error('Drop files or a Project folder from disk')
  const one = paths.length === 1 && statSync(paths[0], { throwIfNoEntry: false })?.isDirectory()
  return one ? { open: paths[0] } : { copy: paths }
}

/**
 * Every file in the Project folder, '/'-separated and sorted, but the app's own (project.json, notes.json, edits.json, notes/ and
 * their temp files), hidden ones (.git) and node_modules. Links are not followed, so nothing outside the Project is
 * listed. At most MAX_LISTED + 1: one more says the list was cut. A subfolder that cannot be read is left out.
 */
export async function listFiles(dir: string) {
  const found: string[] = []
  const walk = async (at: string) => {
    const entries = await readdir(join(dir, at), { withFileTypes: true }).catch((e) => {
      if (at) return [] // unreadable, or deleted mid-walk: the rest of the Project still lists
      throw e
    })
    for (const d of entries) {
      const path = at ? `${at}/${d.name}` : d.name
      if (found.length > MAX_LISTED || isHidden(d.name)) continue
      if (/^(project\.json|notes\.json|edits\.json|notes)$/.test(path) || isHalf(path)) continue
      if (d.isDirectory()) await walk(path)
      else if (d.isFile()) found.push(path)
    }
  }
  await walk('')
  return found.sort()
}

let writing: Promise<unknown> = Promise.resolve()

// The open Project's edits (#91). Kept here and not in the page, so they outlive its reloads and are taken in step with
// the writes. A call holds the list it began with: an edit still being written when another Project opens joins no list.
let edits: { dir: string; list: UndoList; hand: HandWins; moved: () => void } | undefined
/** Starts an empty list for a Project just opened. changed: hears what Undo and Redo would take, on each change. lost: hears
 *  which hand edits a save from outside took (hand-wins.ts); it knows them once lookOutside has read the files. moved: hears that
 *  times in edits.json went along with the film, which the page has not asked for. */
export function openUndoList(dir: string, changed: (names: UndoNames) => void = () => {}, lost: (lost: Lost[]) => void = () => {}, moved: () => void = () => {}) {
  const list: UndoList = createUndoList((names) => edits?.list === list && changed(names)) // a list that ended is quiet
  const hand: HandWins = createHandWins({
    ai() {
      try {
        const { scenes } = JSON.parse(readNow(join(dir, BY_AI)) ?? '{}')
        return Array.isArray(scenes) ? scenes.filter((s) => typeof s?.file === 'string') : []
      } catch {
        return [] // no Run noted any: all of it counts as the user's
      }
    },
    own: () => readByHand(dir),
    there: (file) => staysUnder(dir, join(dir, file)) && existsSync(join(dir, file)),
    fits(key, entry) {
      try {
        return !!parseProject({ size: { w: 2, h: 2 }, scenes: ['a.html'], [key]: [entry] })
      } catch {
        return false
      }
    },
    changed: (all) => edits?.hand === hand && lost(all),
  })
  edits = { dir, list, hand, moved }
}
/** No Project is open any more: nothing is left to undo, and nothing is watched for. Settles once every write on its way is on the disk. */
export async function closeUndoList() {
  edits = undefined
  await writing.catch(() => {})
}
const listOf = (dir: string) => (edits?.dir === dir ? edits.list : undefined)
export const undoNames = (dir: string): UndoNames => listOf(dir)?.names() ?? {}
/** Something the list cannot take back was done: Undo says so, and why, before it goes on to the edit under it. */
export const addFixed = (dir: string, name: string, why: string) => listOf(dir)?.addFixed(name, why)

const handOf = (dir: string) => (edits?.dir === dir ? edits.hand : undefined)
export const lostEdits = (dir: string): Lost[] => handOf(dir)?.lost() ?? []

/** edits.json as it is now. asStep: a hand edit someone else changed in it is a step for Undo, as the Agent has a script for
 *  that (ADR 0015); not while an edit or an undo of the user's own is being made, which would then be under it. */
async function readParts(dir: string, asStep = false) {
  const [read, before] = [await readHandEdits(dir), lastParts.get(dir)]
  const now = read.edits
  lastParts.set(dir, now)
  if (handOf(dir)?.see('parts', now.scenes) && before && asStep) listOf(dir)?.add('Change by your AI', { [EDITS]: before }, { [EDITS]: now })
  return read
}
/** was: the text `next` was made from. */
async function writeParts(dir: string, next: HandEdits, was: string) {
  await writeHandEdits(dir, next, was)
  lastParts.set(dir, next)
  handOf(dir)?.wrote('parts', next.scenes)
}
const lastParts = new Map<string, HandEdits>()

/** Someone else saved project.json or edits.json, or the Project just opened: looks for hand edits that are gone. A file that is
 *  broken now is left for its next save. Queued with the writes, so no edit on its way counts as someone else's. */
export function lookOutside(dir: string): Promise<void> {
  return queued(async () => {
    await editProject(dir, () => null).catch(() => {})
    await readParts(dir, true).catch(() => {})
  })
}

/** Where a Run notes which settings of the Scenes the AI wrote: on disk they look like the user's own. */
const BY_AI = '.kapecut/film/by-ai.json'
export async function scenesByAi(dir: string) {
  await lookOutside(dir)
  return handOf(dir)?.ai()
}
/** What the user put into the film themselves: on disk a clip of theirs looks like a Scene of the AI's. */
const BY_HAND = 'by-hand.json'
function readByHand(dir: string): ByHand {
  try {
    const said = fieldsOf(JSON.parse(readNow(join(dir, '.kapecut/film', BY_HAND)) ?? '{}'))
    return Object.fromEntries(Object.entries(said).filter(([, v]) => Array.isArray(v)))
  } catch {
    return {}
  }
}
/** Notes it after a write of the app. The edit is made by then, so a note that fails only says so in the log. */
async function noteByHand(dir: string) {
  const own = handOf(dir)?.byHand()
  const said = (o: ByHand) => Object.fromEntries(Object.entries(o).filter(([, keys]) => keys.length))
  if (!own || same(said(own), said(readByHand(dir)))) return
  await putJson(dir, BY_HAND, { version: 1, ...own }).catch((e) => console.error('[kapecut] What was put in by hand could not be noted:', e))
}
/** A round in which nobody asked for a change of the user's own begins (film/run.ts). empty: the film has no Scenes yet. */
export async function roundBegins(dir: string, empty: boolean) {
  await lookOutside(dir)
  await queued(async () => handOf(dir)?.round(true, empty))
}
/** It is over: what it took of the user's own comes back. Resolves to whether there was any. */
export async function roundEnds(dir: string): Promise<boolean> {
  await lookOutside(dir)
  const hand = handOf(dir)
  try {
    if (!hand?.back(true)) return false
    await putBack(dir, true)
    return true
  } finally {
    hand?.round(false)
  }
}

/** Puts every hand edit back that saves from outside took, in one step, and keeps all else they saved. taken: only what this round of the AI's took. */
export function putBack(dir: string, taken = false): Promise<void> {
  const [list, hand] = [listOf(dir), handOf(dir)]
  return edited(async () => {
    const lost = hand?.lost(taken).some((l) => l.kind === 'part')
    const parts = lost ? await readParts(dir) : undefined // throws when it could not be written either
    let before: Record<string, unknown> = {}
    let after: Record<string, unknown> = {}
    let nextParts: HandEdits | undefined
    await editProject(dir, (json) => {
      const back = hand?.back(taken)
      if (!back) throw new Error('There is nothing to put back: that is gone, or it is as you had it')
      const { parts: scenes, ...lists } = back
      if (parts && scenes) nextParts = { ...parts.edits, scenes }
      const next = { ...json, ...lists, ...(lists.scenes && { scenes: (lists.scenes as SceneEntry[]).map(plainEntry) }) } // as it is written
      openable(dir, next)
      before = { [PROJECT]: json, ...(nextParts && { [EDITS]: parts!.edits }) }
      after = { [PROJECT]: next, ...(nextParts && { [EDITS]: nextParts }) }
      return Object.keys(lists).length ? next : null
    }, undefined, { write: async () => void (nextParts && (await writeParts(dir, nextParts, parts!.text))) })
    if (!taken) hand?.keep() // what could not come back was said
    list?.add('Put hand edits back', before, after)
  })
}

/** The user is fine with what the saves from outside changed. */
export const keepOutside = (dir: string): Promise<void> => queued(async () => (handOf(dir)?.keep(), noteByHand(dir)))

/**
 * One edit of project.json, the way in for all of them: Undo has it, by `name` ("Move sound"), without more to do.
 * `from` and `to` hold the keys it changes (HAND_KEYS), as the page had them and as it wants them. Only what differs
 * between the two is written into the file as it is on disk, so a save the page has not seen yet is kept; it is refused
 * when that save changed the very same value. Without `from` the whole keys are set. `hold`: any text the writes of one
 * held key share, which makes them one step.
 * Refuses too what parseProject refuses, a sound outside the Project (by name or by a link) and a project.json that is
 * broken now. `to.shifts` says by how much the film got longer or shorter, for the times in edits.json that follow it. Calls run one after another. Returns true when the file has more than the page knows: read it again.
 */
export function saveEdit(dir: string, edit: unknown): Promise<boolean> {
  const list = listOf(dir)
  return edited(async () => {
    const { name, from, to, hold } = (edit ?? {}) as { name?: unknown; from?: Partial<Record<HandKey, unknown>>; to?: Partial<Record<HandKey, unknown>>; hold?: unknown }
    const { shifts, ...values } = (to ?? {}) as { shifts?: unknown }
    const keys = Object.keys(values) as HandKey[]
    if (typeof name !== 'string' || !name || name.length > 60 || !keys.length || !keys.every((k) => HAND_KEYS.includes(k)) || !areShifts(shifts ?? [])) throw new Error('That is not an edit KapeCut can make')
    let wanted = true // the file then says what the page shows
    const step: Step | undefined = list && { list, name, hold: typeof hold === 'string' ? hold : undefined }
    const along = await goingAlong(dir, (shifts ?? []) as TimeShift[])
    const stale = await editProject(
      dir,
      (json) => {
        const has = parseProject(json)
        const was = from ? parseProject({ ...json, ...from }) : has
        along.lists(json) // the page has moved them, but for what is in edits.json
        const want = parseProject({ ...json, ...Object.fromEntries(keys.map((k) => [k, to![k] ?? null])) })
        const next = { ...json }
        for (const k of keys) {
          const changes = changesBetween(was[k], want[k])
          if (!changes) continue
          // The list as parseProject reads it, what the file left out (a volume) filled in and what it says more kept.
          const [raw, read] = [json[k], has[k] as unknown[] | undefined]
          const now = !Array.isArray(raw) ? raw : raw.length !== read?.length ? read : raw.map((e, i) => (typeof e === 'object' ? { ...e, ...(read[i] as object) } : e))
          // Not part of the edit, so undo leaves it: taking a volume of 1 back out would count as a change to that sound.
          if (step && now !== raw) step.before = { ...step.before ?? json, [k]: now }
          const { value, left } = applyChanges(now, changes, (e, i) => (typeof e === 'object' ? read![i] : e))
          if (left) throw new Error('Your AI changed the same thing meanwhile, so yours was not saved. Look at it, then try again')
          next[k] = value
        }
        const then = openable(dir, next)
        wanted = keys.every((k) => same(then[k], want[k]))
        return next
      },
      step,
      along,
    )
    return stale || !wanted
  })
}

const MAX_PUT = 200 // clips and photos at once
const isMine = (dir: string, m: unknown): m is Mine => {
  const { file, width, height, seconds, cut } = (m ?? {}) as Partial<Mine>
  const there = (f: unknown) => typeof f === 'string' && !!f && staysUnder(dir, join(dir, f)) && !!statSync(join(dir, f), { throwIfNoEntry: false })?.isFile()
  return there(file) && (cut === undefined || (there(cut?.file) && [cut.from, cut.to, cut.fps ?? 0].every(Number.isFinite))) && [width, height].every((n) => Number.isFinite(n) && n! > 0) && Number.isFinite(seconds) && seconds! >= 0
}
/** A page of its own for this clip or photo, under the first name like it that is free. twinOf: the page that showed the very same clip, whose name on screen it keeps. */
async function writePage(dir: string, mine: Mine, size: { w: number; h: number }, twinOf?: string): Promise<string> {
  const base = twinOf ? twinName(twinOf, !!mine.cut) : basename(mine.file, extname(mine.file)) || 'clip'
  const again = twinOf && mine.cut && withCut(await readText(join(dir, twinOf)), mine.cut)
  for (let n = 1; n < 1000; n++) {
    const name = n === 1 ? base : `${base}-${n}`
    const path = join(dir, `${name}.html`)
    if (await lstat(path).catch(() => null)) continue
    markCopied(path) // the app's work, not the Agent's
    try {
      await writeFile(path, again || ownPage(mine, twinOf ? firstPage(name + '.html').slice(0, -5) : name, size), { flag: 'wx' }).catch((e) => (e.code === 'EEXIST' ? Promise.reject(e) : orGone(path, Promise.reject(e))))
      return `${name}.html`
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    } finally {
      forgetCopied(path)
    }
  }
  throw new Error(`Too many Scenes named like ${base} in the Project`)
}

/**
 * Puts clips and photos into the film without an AI (ADR 0031): each gets a page KapeCut writes, a Strip from place `index` on, in the order given, and a clip's
 * voice comes along, tied to it (ADR 0017). sounds: music put in with them, from that cut on. It is one step for Undo, which leaves the pages in the folder, "Not in the film". The first ones make
 * the film: before them there is none to go back to. voices: by clip, the Audio file of its sound. helper: kc-parts.js, which the pages need beside them.
 * at: Project time of that cut, which the sounds and markers after it go by when the Project says so. Resolves to the places of the new Strips.
 */
export function putIn(dir: string, given: unknown, voices: ReadonlyMap<string, string>, helper: string): Promise<{ first: number; count: number }> {
  const list = listOf(dir)
  return edited(async () => {
    const { mine, sounds: along = [], index, at } = (given ?? {}) as { mine?: unknown; sounds?: unknown; index?: unknown; at?: unknown }
    if (!Array.isArray(mine) || !mine.length || mine.length > MAX_PUT || !Number.isInteger(index) || !Number.isFinite(at) || !Array.isArray(along) || along.length > MAX_PUT || !along.every((f) => typeof f === 'string' && f)) throw new Error('That is not an edit KapeCut can make')
    const wrong = mine.find((m) => !isMine(dir, m))
    if (wrong) throw new Error(`${basename(String((wrong as Mine).file ?? 'That file'))} is not in the Project folder any more. Add it again`)
    const all = mine as Mine[]
    const file = join(dir, PROJECT)
    const before = await readText(file)
    let start: ReturnType<typeof parseStart>
    try {
      const json = JSON.parse(before)
      start = parseStart(json)
      if (!start) parseProject(json)
    } catch {
      await unlessHalf(file, before)
      throw new Error('project.json has an error. Fix it, save, then try again')
    }
    const { size } = start ?? parseProject(JSON.parse(before))
    const pages: string[] = []
    try {
      const beside = join(dir, 'kc-parts.js')
      if (!existsSync(beside)) {
        markCopied(beside)
        await orGone(beside, copyFile(helper, beside, constants.COPYFILE_EXCL)).finally(() => forgetCopied(beside))
      }
      for (const m of all) pages.push(await writePage(dir, m, size))
      const entries: SceneEntry[] = all.map((m, i) => (m.seconds ? pages[i] : { file: pages[i], to: PHOTO_SECONDS }))
      const own: Audio[] = all.flatMap((m, i) => {
        const voice = m.seconds ? voices.get(m.file) : undefined
        return voice ? [{ file: voice, scene: pages[i], part: 'clip', start: 0, volume: 1, soft: true }] : []
      })
      const sounds: Audio[] = [...own, ...(along as string[]).map((file) => ({ file, start: start ? 0 : Math.max(0, at as number), volume: 1 }))]
      if (start) {
        const json = JSON.parse(before) as Record<string, unknown>
        const next = { ...json, scenes: entries, ...(sounds.length && { audio: sounds }) }
        openable(dir, next)
        const text = JSON.stringify(next, null, 2) + '\n'
        await writeOwned(file, text, before)
        handOf(dir)?.wrote('project', next)
        await noteByHand(dir)
        return { first: 0, count: entries.length }
      }
      let first = 0
      const by = all.reduce((sum, m) => sum + (m.seconds || PHOTO_SECONDS), 0)
      const going = await goingAlong(dir, [{ at: at as number, by }])
      await editProject(dir, (json) => {
        const { scenes } = parseProject(json)
        first = Math.min(Math.max(index as number, 0), scenes.length)
        const put = <T, U>(old: readonly T[], more: readonly U[]) => [...old.slice(0, first), ...more, ...old.slice(first)]
        const moved = going.lists(json)
        const audio = moved.audio ?? (json.audio as unknown[] | undefined) ?? []
        return { ...json, ...moved, scenes: withJoins(scenes, put(scenes, entries), put([...scenes.keys()], entries.map(() => undefined))), ...(sounds.length && { audio: [...audio, ...sounds] }) }
      }, list && { list, name: `Add ${all.length > 1 ? `${all.length} ${all.every((m) => m.seconds) ? 'clips' : all.some((m) => m.seconds) ? 'files' : 'photos'}` : all[0].seconds ? 'clip' : 'photo'}` }, going)
      return { first, count: entries.length }
    } catch (e) {
      for (const page of pages) await rm(join(dir, page), { force: true, maxRetries: 5 }).catch(() => {}) // written a moment ago, and in no film
      throw e
    }
  })
}

/**
 * Another clip or photo in the place of the one Strip `index` shows (ADR 0031), as one step for Undo: a page of its own, and swap.ts says what goes over
 * to it. same: it is the very same clip, with or without what is behind the speaker (ADR 0033), so all of its sound and hand edits go over as they are; this is that step's name. also: the other Strips that show that page and change with it, in that case only. page: the Strip's file as the user saw it. was: what its page says of the one before. at: Project time the Strip ends at.
 */
export function swapClip(dir: string, given: unknown, voices: ReadonlyMap<string, string>): Promise<{ shorter: boolean }> {
  const list = listOf(dir)
  return edited(async () => {
    const { mine, index, also = [], page: old, was, at, same } = (given ?? {}) as { mine?: unknown; index?: number; also?: number[]; page?: unknown; was?: Was; at?: number; same?: unknown }
    const sizes = [was?.w, was?.h, was?.seconds]
    if (typeof old !== 'string' || !Number.isInteger(index) || !Number.isFinite(at) || !Array.isArray(also) || !also.every(Number.isInteger) || !sizes.every((n) => Number.isFinite(n) && n! > 0)) throw new Error('That is not an edit KapeCut can make')
    if (!isMine(dir, mine)) throw new Error(`${basename(String((mine as Mine | undefined)?.file ?? 'That file'))} is not in the Project folder any more. Add it again`)
    const it = typeof same === 'string' && same.length < 60 ? same : undefined
    const others = it ? also : []
    const parts = await readParts(dir)
    let page = ''
    let [by, before, after]: [number, Record<string, unknown>, Record<string, unknown>] = [0, {}, {}]
    try {
      const { size } = parseProject(JSON.parse(await readText(join(dir, PROJECT))))
      page = await writePage(dir, mine, size, it && old)
      const own = parts.edits.scenes[editKey(old)]
      const kept = it ? own : swapEdits(own, { ...was!, photo: was!.photo === true }, mine, size)
      let nextParts: HandEdits | undefined
      await editProject(dir, (json) => {
        const { scenes, audio } = parseProject(json)
        if (![index!, ...others].every((i) => scenes[i] && fileOf(scenes[i]) === old)) throw new Error('The film changed meanwhile. Look at it, then try again')
        const swapped = it ? { entry: { ...stripOf(scenes[index!]), file: page }, by: 0 } : swapEntry(scenes[index!], { ...was!, photo: was!.photo === true }, mine, page)
        by = swapped.by
        const { hand, ...moved } = json.soundFollows ? following(json as InTime, [{ at: at!, by }], parts.edits.scenes[OVER]) : ({} as ReturnType<typeof following>)
        nextParts = kept || hand ? { ...parts.edits, scenes: { ...parts.edits.scenes, ...(kept && { [editKey(page)]: kept }), ...(hand && { [OVER]: hand }) } } : undefined
        const heard = moved.audio ?? audio
        const stays = scenes.some((s, i) => i !== index && !others.includes(i) && fileOf(s) === old)
        const next = { ...json, ...moved, scenes: scenes.map((s, i) => (i === index ? swapped.entry : others.includes(i) ? { ...stripOf(s), file: page } : s)), audio: it ? sameVoice(heard, old, page, stays) : swapVoice(heard, old, page, mine.seconds ? voices.get(mine.file) : undefined, stays) }
        openable(dir, next)
        before = { [PROJECT]: json, ...(nextParts && { [EDITS]: parts.edits }) }
        after = { [PROJECT]: next, ...(nextParts && { [EDITS]: nextParts }) }
        return next
      }, undefined, { write: async () => void (nextParts && (await writeParts(dir, nextParts, parts.text))) })
      list?.add(it ?? 'Swap clip', before, after)
      return { shorter: by < -0.001 }
    } catch (e) {
      if (page) await rm(join(dir, page), { force: true, maxRetries: 5 }).catch(() => {}) // written a moment ago, and in no film
      throw e
    }
  })
}

/** Turns the captions on or off (#120); how they look stays as the film has it. look: for a film that has none. */
export const saveCaptions = (dir: string, on: boolean, look: object = {}): Promise<void> =>
  edited(async () => {
    await editProject(dir, (json) => {
      const { captions, ...rest } = json
      const has = typeof captions === 'object' && captions !== null
      return has === on ? null : on ? { ...rest, captions: look } : rest
    })
  })

/** Changes the film's sounds as KapeCut's own work (ADR 0030): no step of Undo, and the user's own from then on, so no round of the AI's takes one out. name: it is a step of Undo after all, by this name; `joins`: it goes back with the newest edit, which it follows from. Resolves to whether anything changed. */
export const saveSounds = (dir: string, change: (audio: Audio[]) => Audio[], name?: string, joins = false): Promise<boolean> => {
  const list = listOf(dir)
  return edited(async () => {
    let changed = false
    await editProject(dir, (json) => {
      const { audio } = openable(dir, json)
      const next = change(audio)
      changed = !same(next, audio)
      return changed ? { ...json, audio: next } : null
    }, list && (name || joins) ? { list, name: name ?? '', joins } : undefined)
    return changed
  })
}

/** parseProject, which also refuses a sound that a link leads outside the Project. */
function openable(dir: string, json: Record<string, unknown>) {
  const project = parseProject(json)
  const away = project.audio.find((a) => !staysUnder(dir, join(dir, a.file)))
  if (away) throw new Error(`Audio file ${away.file} is outside the Project`)
  return project
}

/**
 * One edit of the Parts' values in edits.json (ADR 0015), on Undo's list like saveEdit's and queued with them. `changes` says
 * by Scene and Part id what each value is now, or null for the Scene's own again (EditChanges in viewer/edits.ts); all else in
 * the file stays. A file KapeCut cannot read is never written over. hold: as in saveEdit; one step may span both files.
 */
export function saveHandEdit(dir: string, edit: unknown): Promise<void> {
  const list = listOf(dir)
  return edited(async () => {
    const { name, changes, hold } = readHandChange(edit)
    const { text, edits: before } = await readParts(dir)
    const after = { ...before, scenes: withChanges(before.scenes, changes) }
    if (same(before, after)) return
    await writeParts(dir, after, text)
    list?.add(name, { [EDITS]: before }, { [EDITS]: after }, hold)
  })
}

/** Gives a film without a Brand one (ADR 0041) as a step for Undo. copy: puts it into the film. hold: as in saveEdit; one step may span this, project.json and edits.json. */
export function giveBrand(dir: string, name: string, copy: () => Promise<unknown>, hold?: string): Promise<void> {
  const list = listOf(dir)
  return queued(async () => {
    if ((await filmCard(dir)) !== null) throw new Error('This film has a Brand already')
    await copy()
    list?.add(name, { [BRAND]: null }, { [BRAND]: await filmCard(dir) }, hold)
  })
}

/** What became of an undo or redo. kept: how much of it had changed since, which stays as it is: by someone else, or by the app's
 *  own `under`, which came after it and cannot be undone. cannot: it cannot be undone, and why. */
export type Taken = { name: string; kept: 'none' | 'some' | 'all'; under?: string } | { name: string; cannot: string }

/**
 * Undoes the newest edit, or makes the last one undone again; null when there is none. Queued with the writes, so it
 * takes an edit still on its way too. A failed write leaves the list and both files as they were. The page reads project.json and edits.json again after.
 */
export function takeStep(dir: string, way: 'undo' | 'redo'): Promise<Taken | null> {
  const list = listOf(dir)
  return edited(async () => {
    const step = list?.next(way)
    if (!step) return null
    const { name } = step
    if (step.cannot !== undefined) return step.done(), { name, cannot: step.cannot }
    let kept: 'none' | 'some' | 'all' = 'none'
    let inTrash = false
    let [before, after]: unknown[] = []
    const hand = step.files.includes(EDITS) ? await readParts(dir) : undefined
    let handNext = hand?.edits
    const card = step.files.includes(BRAND) ? await filmCard(dir) : undefined
    let cardNext = card
    await editProject(dir, (json) => {
      before = after = { [PROJECT]: json, ...(hand && { [EDITS]: hand.edits }), ...(card !== undefined && { [BRAND]: card }) }
      const { value, left } = step.apply(before)
      const next = (value as { [PROJECT]: Record<string, unknown> })[PROJECT]
      try {
        openable(dir, next)
      } catch {
        kept = 'all' // what others wrote since does not go with it
        return null
      }
      const has = (json.scenes as SceneEntry[]).map(fileOf)
      inTrash = (next.scenes as SceneEntry[]).map(fileOf).some((f) => !has.includes(f) && trashed.has(resolve(dir, f)) && !existsSync(join(dir, f)))
      if (inTrash) return null
      if (left) kept = same(value, before) ? 'all' : 'some'
      if (same(value, before)) return null
      after = value
      if (hand) handNext = (value as { [EDITS]: HandEdits })[EDITS]
      if (card !== undefined) cardNext = (value as { [BRAND]: string | null })[BRAND]
      return same(next, json) ? null : next
    }, undefined, {
      async write() {
        if (cardNext !== card) await putAway(dir, cardNext === null)
        if (hand && !same(handNext, hand.edits))
          await writeParts(dir, handNext!, hand.text).catch(async (e) => {
            if (cardNext !== card) await putAway(dir, cardNext !== null) // all of the step or none
            throw e
          })
      },
    })
    step.done(before, after)
    return inTrash ? { name, cannot: IN_TRASH } : { name, kept, ...(kept !== 'none' && step.under && { under: step.under }) }
  })
}

// shortcut: case is ignored on every OS but Linux, so a case-sensitive Mac volume keeps a page it could trash.
const sameFile = (dir: string, a: string, b: string) => {
  const key = (f: string) => (process.platform === 'linux' ? resolve(dir, f) : resolve(dir, f).toLowerCase())
  return key(a) === key(b)
}
/** Only a plain .html file inside the Project is a page to move: never notes.json, a folder or a link. */
const isPage = (dir: string, path: string) => /\.html?$/i.test(path) && staysUnder(dir, path) && !!lstatSync(path, { throwIfNoEntry: false })?.isFile()

/** Moves a page to the OS trash with `trash`, as the app's own change and not the Agent's. */
async function movePage(dir: string, page: string, trash: (path: string) => Promise<void>) {
  // Marked before the move (the watcher may report it first) by every name the watcher may use: as listed, and as it
  // is on disk (B.html in the list may be b.html; a linked folder has a real path). Forgotten after a while, so an
  // event that never comes leaves no mark behind.
  const names = [...new Set([page, join(dir, relative(await realpath(dir), await realpath(page)))])]
  for (const p of names) {
    markLanded(p)
    clearTimeout(expiry.get(p)) // an earlier delete's timer must not clear this mark
    expiry.set(p, setTimeout(() => (ownLanded(p), expiry.delete(p)), 10_000).unref())
  }
  try {
    await trash(page)
    trashed.add(resolve(page))
  } catch (e) {
    for (const p of names) ownLanded(p) // never moved: the next change to it is not the app's
    throw e
  }
}
const trashed = new Set<string>() // the pages the app moved there, by their path
const IN_TRASH = 'Its page is in the trash. To get it back, take it out of the trash and ask your AI to put it in the film'

/**
 * Takes Scene `index` out of project.json's `scenes`, then moves its page to the OS trash with `trash`
 * (shell.trashItem), never erasing it. A failed move puts the Scene back in its place, so the page stays listed. The Scene
 * must still be `file` at `index` (the page's list may be older). Refuses the last Scene of a Project, and the last that is on. A page another
 * entry still names (also as ./a.html, or A.html where names ignore case) stays, and only a plain .html file is moved: a
 * hand-edited list naming notes.json, a folder or a link only loses the entry. When no page went, Undo has it as any other
 * edit. Queued with saveEdit. cut: the film time that goes with it, which only the page knows; the sounds and markers after it
 * follow when the Project says so. Resolves to the entries it took the Scene from, so the page matches the
 * Scene's Notes against the order main checked.
 */
export function deleteScene(dir: string, index: unknown, file: unknown, trash: (path: string) => Promise<void>, cut?: unknown): Promise<SceneEntry[]> {
  const list = listOf(dir)
  const { at, by } = (cut ?? { at: 0, by: 0 }) as TimeShift
  return queued(async () => {
    let order: SceneEntry[] = []
    let left: SceneEntry[] = []
    let page = ''
    if (!Number.isFinite(at) || !Number.isFinite(by)) throw new Error('That is not an edit KapeCut can make')
    let along: [unknown, unknown] | undefined // the sounds and markers before and after it
    const step: Step | undefined = list && { list, name: 'Remove clip' }
    let going: Going | undefined
    await overSaves(async () => editProject(dir, (json) => {
      page = '' // asked again when someone saved meanwhile
      const { scenes } = parseProject(json)
      if (typeof file !== 'string' || !isAt(scenes, index, file)) throw new Error('The clip list changed. Close this, then try again')
      const kept = whyKept(scenes.map(stripOf), index as number)
      if (kept) throw new Error(kept)
      const places = scenes.flatMap((_, i) => (i === index ? [] : [i]))
      left = withJoins(scenes, places.map((i) => scenes[i]), places)
      const path = join(dir, file)
      if (!left.some((s) => sameFile(dir, fileOf(s), file))) {
        if (!staysUnder(dir, path)) throw new Error(`Scene ${file} is outside the Project`)
        if (isPage(dir, path)) page = path
      }
      if (step && page) step.skip = true // the trash has no undo
      order = scenes
      const next = going!.lists(json)
      along = [Object.fromEntries(Object.keys(next).map((k) => [k, json[k]])), next]
      return { ...json, ...next, scenes: left }
    }, step, (going = await goingAlong(dir, [{ at, by }]))))
    // Checked again right before the move: the page may have become a link since.
    if (page && isPage(dir, page)) {
      try {
        await movePage(dir, page, trash)
      } catch (e) {
        // The Scene comes back after the Scene it followed (first when it led, or that one is gone too), into project.json
        // as it is now. If even that fails the page re-reads the file.
        const back = (json: Record<string, unknown>) => {
          const { scenes } = parseProject(json)
          const before = JSON.stringify(order[(index as number) - 1]) // its settings too: a Scene may be there more than once
          const at = index === 0 ? 0 : scenes.findIndex((s) => JSON.stringify(s) === before) + 1 || Math.min(index as number, scenes.length)
          const undone = along && changesBetween(along[1], along[0])
          // Nothing else changed: the list as it was, with the join that went with this Scene.
          const whole = same(scenes, left.map(plainEntry)) && order
          return { ...(undone ? (applyChanges(json, undone).value as typeof json) : json), scenes: whole || [...scenes.slice(0, at), order[index as number], ...scenes.slice(at)] }
        }
        await overSaves(() => editProject(dir, back)).catch((err) => console.error('[kapecut] could not put the Scene back in project.json:', err))
        await going?.back().catch((err) => console.error('[kapecut] could not put the times in edits.json back:', err))
        throw e
      }
    }
    if (page) list?.addFixed('Delete clip', IN_TRASH, true)
    return order
  })
}

const areShifts = (list: unknown): list is TimeShift[] => Array.isArray(list) && list.length <= 1000 && list.every((s) => Number.isFinite(s?.at) && Number.isFinite(s?.by))
/**
 * What goes along with a film that gets longer or shorter (following.ts), when the Project says so, for editProject: `lists` gives those of project.json that change,
 * and what the user set by hand of the things over the film is written with them. edits.json that cannot be read stays as it is, and holds up no edit.
 */
async function goingAlong(dir: string, shifts: TimeShift[]) {
  const was = shifts.some((s) => s.by) ? await readParts(dir).catch(() => undefined) : undefined
  let next: HandEdits | undefined
  return {
    lists(json: Record<string, unknown>): InTime {
      const { hand, ...lists } = json.soundFollows ? following(json as InTime, shifts, was?.edits.scenes[OVER]) : ({} as ReturnType<typeof following>)
      next = hand && was && { ...was.edits, scenes: { ...was.edits.scenes, [OVER]: hand } }
      return lists
    },
    async write() {
      if (!next || !was) return
      await writeParts(dir, next, was.text)
      if (edits?.dir === dir) edits.moved()
    },
    parts: () => next && was && ([was.edits, next] as [HandEdits, HandEdits]),
    /** Takes that back: the edit it was for did not come to anything. */
    async back() {
      if (!next || !was) return
      const { edits: now, text } = await readParts(dir)
      if (!same(now, next)) return
      await writeParts(dir, was.edits, text)
      if (edits?.dir === dir) edits.moved()
    },
  }
}
type Going = Awaited<ReturnType<typeof goingAlong>>

/** Moves the page `file`, which no entry of `scenes` names (one that is off counts), to the OS trash. Queued with saveEdit. */
export function trashPage(dir: string, file: unknown, trash: (path: string) => Promise<void>): Promise<void> {
  const list = listOf(dir)
  return queued(async () => {
    if (typeof file !== 'string' || !file || !isPage(dir, join(dir, file))) throw new Error(`${file || 'That'} is not a Scene page of this Project`)
    await editProject(dir, (json) => {
      if (parseProject(json).scenes.some((s) => sameFile(dir, fileOf(s), file))) throw new Error(`${file} is in the film. Take it out of the film first`)
      return null // only read, for a check against the film as it is now
    })
    await movePage(dir, join(dir, file), trash)
    list?.addFixed('Delete clip', IN_TRASH)
  })
}

/**
 * Moves the Scene `from` in project.json's `scenes` to the place Scene `to` has, the Scenes between closing up. Each is
 * { index, file } as the page has them, and both must still be there, so an Agent's edit meanwhile is kept or, when it
 * moved either one, the move is refused. Queued with saveEdit.
 */
export function moveScene(dir: string, from: unknown, to: unknown): Promise<void> {
  const list = listOf(dir)
  return edited(async () => {
    await editProject(dir, (json) => {
      const scenes = [...parseProject(json).scenes]
      const [a, b] = [from, to].map((at) => {
        const { index, file } = (at ?? {}) as { index?: unknown; file?: unknown }
        if (!isAt(scenes, index, file)) throw new Error('The clip order changed meanwhile. Try again')
        return index as number
      })
      scenes.splice(b, 0, ...scenes.splice(a, 1))
      return { ...json, scenes }
    }, list && { list, name: 'Move clip' })
  })
}

/** Whether entry `index` of `scenes` is a Strip of `file`, as the page has it. */
const isAt = (scenes: SceneEntry[], index: unknown, file: unknown) => Number.isInteger(index) && !!scenes[index as number] && fileOf(scenes[index as number]) === file

const expiry = new Map<string, NodeJS.Timeout>() // per trashed page: when its own-change mark is forgotten

function queued<T>(job: () => Promise<T>) {
  const run = writing.then(job)
  writing = run.catch(() => {})
  return run
}

/** An edit in the queue, made anew when someone else saved the file meanwhile. */
const edited = <T>(edit: () => Promise<T>) => queued(() => overSaves(edit))

const PROJECT = 'project.json'
const BRAND = 'brand' // what its card says, null for none
/** What Undo gets a write as. before: the file before it, when that is not just what was on disk. skip: it turned
 *  out to be no step. joins: it is part of the newest one. */
type Step = { list: UndoList; name: string; hold?: string; joins?: boolean; before?: Record<string, unknown>; skip?: boolean }

/**
 * project.json as it is on disk now, changed by `change` (null: leave it), written whole once parseProject takes the
 * result. An entry of `scenes` that says nothing more than its file is written as a plain name (ADR 0013). step: what Undo
 * gets it as, once written. also: what of edits.json belongs to the edit; when that cannot be written project.json goes back to what it was. Returns
 * whether the file had changed since the app's own last write. Throws SavedMeanwhile, with nothing written, when someone
 * else saved it after this read it: run it in overSaves.
 */
async function editProject(dir: string, change: (json: Record<string, unknown>) => Record<string, unknown> | null, step?: Step, also?: { write(): Promise<void>; parts?(): [before: HandEdits, after: HandEdits] | undefined }) {
  const file = join(dir, PROJECT)
  if (!staysUnder(dir, file)) throw new Error('project.json links outside the Project')
  if (step) step.before = step.skip = undefined // of a try before this one
  const before = await readText(file).catch((e: NodeJS.ErrnoException) => {
    if (e.code) return ''
    throw e
  })
  let json: Record<string, unknown>
  try {
    json = JSON.parse(before)
    parseProject(json)
  } catch {
    await unlessHalf(file, before)
    throw new Error('project.json has an error. Fix it, save, then try again')
  }
  const stale = before !== lastOwnWrite(file)
  handOf(dir)?.see('project', json)
  const next = change(json)
  if (!next) return await also?.write(), stale
  const { scenes } = parseProject(next)
  const text = JSON.stringify({ ...next, scenes: scenes.map(plainEntry) }, null, 2) + '\n'
  if (Buffer.byteLength(text) > MAX_PROJECT_JSON) throw new Error('project.json would be too large')
  await writeOwned(file, text, before)
  try {
    await also?.write()
  } catch (e) {
    await writeOwned(file, before, text).catch((err) => console.error('[kapecut] could not put project.json back:', err))
    throw e
  }
  handOf(dir)?.wrote('project', JSON.parse(text))
  await noteByHand(dir)
  const parts = also?.parts?.()
  if (step?.joins) step.list.join({ [PROJECT]: json }, { [PROJECT]: JSON.parse(text) })
  else if (step && !step.skip) step.list.add(step.name, { [PROJECT]: step.before ?? json, ...(parts && { [EDITS]: parts[0] }) }, { [PROJECT]: JSON.parse(text), ...(parts && { [EDITS]: parts[1] }) }, step.hold)
  return stale
}
