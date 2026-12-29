import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { MB, type CaptionsNews } from '../renderer/captions/says'
import { readWords, WORDS, type Heard, type Words } from '../renderer/captions/captions'
import { changeBrief, hiddenHome, readBrief } from './brief'
import type { Fetched } from './fetched'
import { putFile, readJson } from './film/files'
import { readFootage } from './footage'
import { saveCaptions } from './project-files'
import { run } from './study/ffmpeg'

// Hears what is said in the user's clips (#120, ADR 0023), one clip after the other in the background, and keeps the words in the Project. The page
// makes captions of them. Nothing waits for it for long: words that come late show late.

const RATE = 16_000

/** What was heard in the Project so far, by sound file. Anyone can write that file: checked. */
export const wordsIn = async (project: string): Promise<Words> => readWords(JSON.stringify(await readJson(join(project, WORDS))))

const isLook = (captions: unknown): captions is object => typeof captions === 'object' && captions !== null
/** Whether this Project has captions: its film says so, or the user did and no film says otherwise. told: what the user answered, absent before they were asked. */
export async function wantsCaptions(project: string) {
  const has = (await readJson(join(project, 'project.json')))?.captions
  const told = (await readBrief(project))?.captions
  return { film: isLook(has), told, wanted: isLook(has) || (has === undefined && told === true) }
}

/** The sound as the ears take it: 16 kHz, one channel, 16 bits. */
async function soundOf(file: string, stop: AbortSignal) {
  const got: Buffer[] = []
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', 'flac', '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { stop, behind: true, each: (d) => got.push(d) })
  const all = Buffer.concat(got)
  return all.subarray(0, all.length & ~1)
}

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
  let wants = NONE
  let waits = false // there are clips to hear
  let waiting: (() => void)[] = []

  const state = (): CaptionsNews => ({ tools: o.tools.state(), size: MB(o.bytes), ...wants, stopped: offers && stopped === o.project(), waits, hearing, failed: !!failed && failed.project === o.project() && failed.files.size > 0, silent })
  const tell = () => o.tell(state())

  /** The voices nobody listened to yet. A clip that took the place of another one by its name has another size. */
  async function left(project: string) {
    const has = (await readJson(join(project, WORDS)))?.clips ?? {}
    const files: { file: string; bytes: number }[] = []
    for (const { voice } of await readFootage(project)) {
      const bytes = voice && (await stat(join(project, voice)).catch(() => null))?.size
      if (voice && bytes && has[voice]?.bytes !== bytes && !(failed?.project === project && failed.files.has(voice))) files.push({ file: voice, bytes })
    }
    return files
  }
  async function keep(project: string, file: string, bytes: number, words: Heard) {
    const path = join(hiddenHome(project), WORDS.replace(/.*\//, ''))
    const clips = (await readJson(path))?.clips ?? {}
    await putFile(path, `${JSON.stringify({ version: 1, clips: { ...clips, [file]: { bytes, words } } })}\n`)
  }

  async function work(project: string, stop: AbortSignal) {
    await o.tools.ready(stop)
    await o.video(stop)
    let count = 0
    for (let next = await left(project); next.length; next = await left(project)) {
      const [{ file, bytes }] = next
      const all = count + next.length
      const at = (done: number) => {
        const now = Math.floor((100 * (count + done)) / all) / 100
        if (now !== hearing) (hearing = now), tell()
      }
      at(0)
      try {
        const words = await o.hear(await soundOf(join(project, file), stop), stop, at)
        stop.throwIfAborted()
        await keep(project, file, bytes, words)
        count++
        if (words.length) o.heard()
      } catch (e) {
        stop.throwIfAborted()
        console.error('[kapecut] A clip could not be listened to:', e instanceof Error ? e.message : e)
        if (failed?.project !== project) failed = { project, files: new Set() }
        failed.files.add(file)
      }
    }
    const clips = await readFootage(project)
    const words = await wordsIn(project)
    if (count && clips.every((c) => !c.voice || (Object.hasOwn(words, c.voice) && !words[c.voice].length))) silent = true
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
        waiting.splice(0).forEach((go) => go())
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
    if (!project) return
    const [now, files] = await Promise.all([wantsCaptions(project), left(project)]).catch(() => [NONE, []] as const)
    if (project !== o.project()) return
    wants = now
    waits = files.length > 0
    if (!wants.wanted) void stopJob()
    else if (waits && !job && o.tools.state().kind === 'ready' && failed?.project !== project && stopped !== project) begin()
    tell()
  }

  /** The film itself, once there is one. Captions that are on screen already stay. */
  async function turn(project: string, on: boolean) {
    const json = await readJson(join(project, 'project.json'))
    if (!Array.isArray(json?.scenes) || !json.scenes.length || isLook(json.captions) === on) return
    if (!on && Object.keys(await wordsIn(project)).length) return
    if (!on) was = { project, look: json.captions }
    await saveCaptions(project, on, was?.project === project ? was.look : {})
    o.turned()
  }

  return {
    state,
    tell,
    look,
    begin,
    /**
     * The user's answer, kept in the brief: a Yes fetches at once, a No fetches nothing. One after the other: the last one counts.
     * line: a No by the Stop of the line under the header, which then offers them once more.
     */
    answer: (on: boolean, line = false) =>
      (answers = answers.catch(() => {}).then(async () => {
        const project = o.project()
        if (!project) return
        await changeBrief(project, { captions: on })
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
    /** For the AI, which gets the words: waits for them a while, and never for the download. */
    async soon(most: number, stop: AbortSignal) {
      if (!job || o.tools.state().kind !== 'ready' || stop.aborted) return
      let timer: ReturnType<typeof setTimeout> | undefined
      await new Promise<void>((done) => (waiting.push(done), (timer = setTimeout(done, most)), stop.addEventListener('abort', () => done(), { once: true })))
      clearTimeout(timer)
    },
    seen: () => ((silent = false), tell()),
    busy: () => !!job,
    /** KapeCut closes: no answer of the user's. */
    async stop() {
      stopped = o.project() ?? undefined
      await Promise.all([stopJob(), o.tools.stop()])
    },
  }
}
export type CaptionWords = ReturnType<typeof captionWords>
