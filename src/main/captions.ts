import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { MB, type CaptionsNews } from '../renderer/captions/says'
import { readWords, WORDS, type Heard, type Words } from '../renderer/captions/captions'
import { changeBrief, hiddenHome, readBrief } from './brief'
import { hashOf, type Fetched } from './fetched'
import { fieldsOf, putFile, readJson } from './film/files'
import { readAssets, readVoices } from './footage'
import { kindOf } from './footage-kinds'
import { readToChange } from './owned-writes'
import { saveCaptions } from './project-files'
import { run } from './study/ffmpeg'

// Hears what is said in the user's clips and in the sound files that are a voice (#120, ADR 0023), one after the other in the background, and keeps
// the words in the Project. The page makes captions of them. Nothing waits for it for long: words that come late show late.

const RATE = 16_000
const LOOKS = 500 // ms between two looks at whether the download still goes on

/** The words as they are kept, to be changed. Throws when they cannot be read. */
const keptWords = async (project: string) => fieldsOf((await readToChange(join(hiddenHome(project), WORDS.replace(/.*\//, '')), 2 ** 24))?.clips) as Record<string, Kept | undefined>
/** What was heard in the Project so far, by sound file. Anyone can write that file: checked. */
export const wordsIn = async (project: string): Promise<Words> => readWords(JSON.stringify(await readJson(join(project, WORDS))))

const isLook = (captions: unknown): captions is object => typeof captions === 'object' && captions !== null
/** Whether this Project has captions: its film says so, or the user did and no film says otherwise. told: what the user answered, absent before they were asked. */
export async function wantsCaptions(project: string) {
  const has = fieldsOf(await readJson(join(project, 'project.json'))).captions
  const told = (await readBrief(project))?.captions
  return { film: isLook(has), told, wanted: isLook(has) || (has === undefined && told === true) }
}

/** The sound as the ears take it: 16 kHz, one channel, 16 bits. */
async function soundOf(file: string, stop: AbortSignal) {
  const got: Buffer[] = []
  const kind = await kindOf(file)
  if (!kind || !('reader' in kind)) throw new Error('This is no sound')
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', kind.reader, '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { stop, behind: true, each: (d) => got.push(d) })
  const all = Buffer.concat(got)
  return all.subarray(0, all.length & ~1)
}

/** What was heard in one file. when, sha: of the file then, absent from an older KapeCut. */
type Kept = { bytes?: number; when?: number; sha?: string; words: Heard }
const same = new Map<string, boolean>() // files whose time changed, compared once
/** Whether this is still the file that was heard: another one may have its name, and even its size. */
async function isSame(path: string, had: Kept, { size, mtimeMs }: { size: number; mtimeMs: number }) {
  if (had.bytes !== size) return false
  if (!had.sha || had.when === mtimeMs) return true
  const key = `${path} ${mtimeMs} ${had.sha}`
  if (!same.has(key)) same.set(key, (await hashOf(path).catch(() => had.sha)) === had.sha)
  return same.get(key)!
}

/** All of these were heard, and there is not a word in them. */
export const nobodySpeaks = (voices: { file: string }[], words: Words) => voices.every(({ file }) => Object.hasOwn(words, file) && !words[file].length)

export type Hear = (sound: Uint8Array, stop: AbortSignal, progress: (done: number) => void) => Promise<Heard>

/**
 * tools: what hears. video: resolves once ffmpeg can be used. hear: one sound, in a process of its own; over: no more of them for now.
 * tell: every change, for the page. heard: there are new words in the Project. turned: the film's captions were turned on or off here.
 */
export function captionWords(o: { project: () => string | null; tools: Fetched; bytes: number; video: (stop: AbortSignal) => Promise<void>; hear: Hear; over: () => void; tell: (news: CaptionsNews) => void; heard: () => void; turned: () => void }) {
  let job: { project: string; stop: AbortController; ended: Promise<void> } | undefined
  let hearing: number | null = null
  let failed: { project: string; files: Set<string> } | undefined // not tried again by itself
  let silent = false // said once, when the last clip was heard
  let stopped: string | undefined // the Project it was stopped in: it does not begin again by itself
  let offers = false // stopped by the line's own button, which can still take that back
  let was: { project: string; look: object } | undefined // how the captions looked that a Stop took out
  let answers: Promise<unknown> = Promise.resolve()
  const NONE = { film: false, told: undefined as boolean | undefined, wanted: false }
  let sounds = false // a voice is a sound file, not a clip's
  let voiceless = false // the film has captions, and no file has a voice for them
  let read: string | undefined // the Project in which the user read that
  let refused: string | undefined // the Project whose film was to have captions, and the user had said No
  let wants = NONE
  let waits = false // there are clips to hear

  const state = (): CaptionsNews => ({ ...(sounds && { sounds }), ...(voiceless && read !== o.project() && { voiceless }), ...(refused && refused === o.project() && !wants.film && { refused: true as const }), tools: o.tools.state(), size: MB(o.bytes), ...wants, stopped: offers && stopped === o.project(), waits, hearing, failed: !!failed && failed.project === o.project() && failed.files.size > 0, silent })
  const tell = () => o.tell(state())

  /** The voices nobody listened to yet. What was heard in a file that is another one now, or is music after all, goes. */
  async function left(project: string) {
    const has = await keptWords(project).catch((): Record<string, Kept | undefined> => ({}))
    const files: string[] = []
    const old = (await readAssets(project)).filter((f) => f.kind === 'sound' && !f.voice && has[f.file]).map((f) => f.file)
    for (const { file } of await readVoices(project)) {
      const found = await stat(join(project, file)).catch(() => null)
      if (!found?.size || (has[file] && (await isSame(join(project, file), has[file], found)))) continue
      if (has[file]?.bytes !== undefined) old.push(file)
      if (!(failed?.project === project && failed.files.has(file))) files.push(file)
    }
    if (old.length) await change(project, (clips) => {
        for (const file of old) if (JSON.stringify(clips[file]) === JSON.stringify(has[file])) delete clips[file] // unless it was heard anew meanwhile
      }), o.heard()
    return files
  }
  let writing: Promise<unknown> = Promise.resolve()
  /** One after the other: each reads what is there, changes it and writes it back. */
  const change = (project: string, how: (clips: Record<string, Kept | undefined>) => void) => {
    const mine = writing.then(async () => {
      const clips = await keptWords(project)
      how(clips)
      await putFile(join(project, WORDS), `${JSON.stringify({ version: 1, clips })}\n`)
    })
    writing = mine.catch(() => {})
    return mine
  }

  async function work(project: string, stop: AbortSignal) {
    await o.tools.ready(stop)
    await o.video(stop)
    let count = 0
    for (let next = await left(project); next.length; next = await left(project)) {
      const [file] = next
      const path = join(project, file)
      const all = count + next.length
      const at = (done: number) => {
        const now = Math.floor((100 * (count + done)) / all) / 100
        if (now !== hearing) (hearing = now), tell()
      }
      at(0)
      try {
        const [{ size: bytes, mtimeMs: when }, sha] = [await stat(path), await hashOf(path)]
        const words = await o.hear(await soundOf(path, stop), stop, at)
        stop.throwIfAborted()
        count++
        if (!(await readVoices(project)).some((v) => v.file === file)) continue // it was said to be music meanwhile
        await change(project, (clips) => (clips[file] = { bytes, when, sha, words }))
        if (words.length) o.heard()
      } catch (e) {
        stop.throwIfAborted()
        console.error('[kapecut] A clip could not be listened to:', e instanceof Error ? e.message : e)
        if (failed?.project !== project) failed = { project, files: new Set() }
        failed.files.add(file)
      }
    }
    const voices = await readVoices(project)
    if (count && voices.length && nobodySpeaks(voices, await wordsIn(project))) silent = true
  }

  /** Listens to what is left, once there is something to listen with. Fetches it when it is not there: only after the user was told how large it is. */
  function begin() {
    const project = o.project()
    if (!project || job?.project === project) return
    const stop = new AbortController()
    const before = stopJob()
    silent = false
    failed = stopped = undefined
    const ended = before
      .then(() => work(project, stop.signal))
      .catch((e) => void (stop.signal.aborted || console.error('[kapecut] The clips could not be listened to:', e)))
      .finally(() => {
        o.over()
        if (job?.stop === stop) job = undefined
        hearing = null
        void look()
      })
    job = { project, stop, ended }
    tell()
  }
  async function stopJob() {
    const mine = job
    mine?.stop.abort()
    await mine?.ended
  }

  /** Something of the Project changed: is there a clip to hear? With all that is needed here it is heard at once. */
  async function look() {
    const project = o.project()
    if (!project) {
      // The user went Home: nothing of the film that was open is heard or shown there.
      wants = NONE
      waits = sounds = voiceless = false
      tell()
      return stopJob()
    }
    const [now, files, voices, words] = await Promise.all([wantsCaptions(project), left(project), readVoices(project)]).then(async (all) => [...all, await wordsIn(project)] as const).catch(() => [NONE, [], [], {}] as const) // the words once those that are of no use are gone
    if (project !== o.project()) return
    wants = now
    waits = files.length > 0
    sounds = voices.some((v) => !v.clip)
    voiceless = now.film && !voices.length && !Object.values(words).some((w) => w.length)
    if (!wants.wanted) void stopJob()
    else if (waits && !job && o.tools.state().kind === 'ready' && failed?.project !== project && stopped !== project) begin()
    tell()
  }

  /** The film itself, once there is one. Captions that are on screen already stay. */
  async function turn(project: string, on: boolean) {
    const { scenes, captions } = fieldsOf(await readJson(join(project, 'project.json')))
    if (!Array.isArray(scenes) || !scenes.length || isLook(captions) === on) return
    if (!on && Object.keys(await wordsIn(project)).length) return
    if (isLook(captions)) was = { project, look: captions }
    await saveCaptions(project, on, was?.project === project ? was.look : {})
    o.turned()
  }

  return {
    state,
    tell,
    look,
    begin,
    /** Words that are known without listening: of a voice KapeCut had made (ADR 0030). */
    know: async (project: string, file: string, words: Heard) => (await change(project, (clips) => (clips[file] = { words })), o.heard()),
    /**
     * The user's answer, kept in the brief: a Yes fetches at once, a No fetches nothing. One after the other: the last one counts.
     * line: a No by the Stop of the line under the header, which then offers them once more.
     */
    answer: (on: boolean, line = false) =>
      (answers = answers.catch(() => {}).then(async () => {
        const project = o.project()
        if (!project) return
        await changeBrief(project, { captions: on })
        refused = undefined
        if (!on) (stopped = project), (offers = line), await Promise.all([stopJob(), o.tools.stop()])
        await turn(project, on)
        if (on) begin()
        await look()
      })),
    /** The film is being made: goes on with what the user said Yes to, when there is something to hear. Without that nothing is fetched. */
    async want() {
      await look()
      if (wants.wanted && wants.told && waits && stopped !== o.project()) begin()
    },
    /** For the AI, which gets the words: waits for them a while. For the download only when told to, as of many clips the words say what is worth showing, and only as long as it goes on. */
    async soon(most: number, stop: AbortSignal, fetched = false) {
      const goes = () => o.tools.state().kind === 'ready' || (fetched && !['problem', 'stopped'].includes(o.tools.state().kind))
      for (const end = Date.now() + most; job && goes() && !stop.aborted && Date.now() < end; ) await Promise.race([job.ended, sleep(Math.min(LOOKS, end - Date.now()), undefined, { signal: stop }).catch(() => {})])
    },
    seen: () => ((silent = false), (refused = undefined), (read = o.project() ?? undefined), tell()),
    /** The film was to have captions, as somebody asked for in words, and the user's own No took them out: it is said. */
    refuse: () => ((refused = o.project() ?? undefined), tell()),
    busy: () => !!job,
    /** KapeCut closes: no answer of the user's. */
    async stop() {
      stopped = o.project() ?? undefined
      await Promise.all([stopJob(), o.tools.stop()])
    },
  }
}
