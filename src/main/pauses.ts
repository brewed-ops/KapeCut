import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { MB } from '../renderer/captions/says'
import { isSpoken } from '../renderer/viewer/sounds'
import { outside } from '../renderer/viewer/project'
import type { PausesNews, Speech, Stretch } from '../renderer/pauses/pauses'
import { soundOf, wordsIn } from './captions'
import type { Fetched, Trouble } from './fetched'
import { fieldsOf, filmPath, putJson, readJson } from './film/files'
import { readVoices } from './footage'

// Where somebody speaks in a clip's voice (#134, ADR 0040), for the pauses between: found by the detector alone, without the caption model. Which of
// them are cut is said in skills/kapecut/pauses.mjs.

const RATE = 16_000
const TROUBLE: Record<Trouble, string> = {
  offline: 'KapeCut cannot reach the internet, so it cannot look for pauses yet.',
  full: 'This computer is full, so what finds pauses does not fit.',
  blocked: 'This computer does not let KapeCut look for pauses. Ask the person who looks after it.',
  failed: 'What finds pauses did not come through. Try again.',
}

const FOUND = 'speech.json'
type Heard = Pick<Speech, 'speech' | 'length'>
const sizeOf = (path: string) => stat(path).then((s) => s.size, () => -1)
/** What was found in the voices of a Project so far, by file: kept in the film's folder, so a voice is listened to once and music goes by it (ADR 0043). Only of a sound that is still the same size. */
export async function detectedIn(project: string): Promise<Map<string, Heard>> {
  const isTime = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const all = await Promise.all(Object.entries(fieldsOf(fieldsOf(await readJson(filmPath(project, FOUND))).voices)).map(async ([file, given]) => {
    const { bytes, length, speech } = fieldsOf(given)
    if (!isTime(length) || !Array.isArray(speech) || !speech.every((s) => Array.isArray(s) && isTime(s[0]) && isTime(s[1])) || outside(file) || bytes !== (await sizeOf(join(project, file)))) return []
    return [[file, { length, speech: speech.map(([from, to]: number[]) => ({ from, to })) }] as const]
  }))
  return new Map(all.flat())
}
async function keep(project: string, file: string, heard: Heard) {
  const all = new Map(await detectedIn(project)).set(file, heard)
  const voices = await Promise.all([...all].map(async ([file, { length, speech }]) => [file, { bytes: await sizeOf(join(project, file)), length, speech: speech.map(({ from, to }) => [from, to]) }]))
  await putJson(project, FOUND, { version: 1, voices: Object.fromEntries(voices) })
}

/** One of the user's own, or one that goes with a Scene. */
async function isVoice(project: string, file: string) {
  if ((await readVoices(project)).some((v) => v.file === file)) return true
  const { audio } = fieldsOf(await readJson(join(project, 'project.json')))
  return !outside(file) && Array.isArray(audio) && audio.map(fieldsOf).some((a) => a.file === file && typeof a.scene === 'string' && isSpoken({ file, scene: a.scene }))
}

/** which: whose files are used, those of the captions or the detector's own. */
export type Find = (which: 'captions' | 'detector', sound: Uint8Array, stop: AbortSignal) => Promise<Stretch[]>

/**
 * captions: what captions use, taken when it is here. tools: the detector alone, `bytes` to fetch. video: resolves once ffmpeg can be used. find: in a
 * process of its own; over: no more for now. tell: every change, for the page.
 */
export function pauseFinder(o: { project: () => string | null; captions: Fetched; tools: Fetched; bytes: number; video: (stop: AbortSignal) => Promise<void>; find: Find; over: () => void; tell: (news: PausesNews) => void }) {
  let job: { stop: AbortController; ended: Promise<unknown> } | undefined
  let finding: string | null = null
  let trouble: ((why: Error) => void) | undefined

  const which = () => (o.captions.state().kind === 'ready' ? 'captions' : 'detector')
  const state = (): PausesNews => ({ tools: which() === 'captions' ? { kind: 'ready' } : o.tools.state(), size: MB(o.bytes), finding })
  const tell = () => {
    const now = o.tools.state()
    if (now.kind === 'problem') trouble?.(new Error(TROUBLE[now.why]))
    o.tell(state())
  }

  const withWords = async (project: string, file: string, heard: Heard): Promise<Speech> => ({ ...heard, words: (await wordsIn(project))[file] ?? [] })
  async function work(project: string, file: string, stop: AbortSignal): Promise<Speech> {
    if (which() === 'detector') await Promise.race([o.tools.ready(stop), new Promise<never>((_, fail) => (trouble = fail))]).finally(() => (trouble = undefined))
    await o.video(stop)
    finding = file
    tell()
    try {
      const sound = await soundOf(join(project, file), stop)
      const heard = { speech: await o.find(which(), sound, stop), length: sound.length / 2 / RATE }
      await keep(project, file, heard).catch((e) => console.error('[kapecut] Where somebody speaks could not be kept:', e)) // found all the same
      return withWords(project, file, heard)
    } finally {
      o.over()
      finding = null
      tell()
    }
  }

  return {
    state,
    tell,
    /**
     * Where somebody speaks in a voice of the open Project. agreed: the user was told how large the download is and wants it. Without that, `needs`
     * says how many MB have to be fetched first. null: it was stopped, or another one was asked for.
     */
    async find(file: unknown, agreed: unknown = false): Promise<Speech | { needs: number } | null> {
      const project = o.project()
      if (!project || typeof file !== 'string' || !(await isVoice(project, file))) throw new Error('This is no voice in your film')
      const known = (await detectedIn(project)).get(file)
      if (known) return job?.stop.abort(), withWords(project, file, known)
      if (state().tools.kind !== 'ready') await o.tools.look()
      if (state().tools.kind !== 'ready' && agreed !== true) return { needs: MB(o.bytes) }
      const [before, stop] = [job, new AbortController()]
      before?.stop.abort()
      const found = Promise.resolve(before?.ended).then(() => work(project, file, stop.signal))
      const mine = { stop, ended: found.catch(() => {}) }
      job = mine
      try {
        return await found
      } catch (e) {
        if (stop.signal.aborted) return null
        throw e
      } finally {
        if (job === mine) job = undefined
      }
    },
    busy: () => !!job || o.tools.busy(),
    async stop() {
      job?.stop.abort()
      await Promise.all([job?.ended, o.tools.stop()])
    },
  }
}
