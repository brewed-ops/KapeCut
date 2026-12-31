import { join } from 'node:path'
import { MB } from '../renderer/captions/says'
import type { PausesNews, Speech, Stretch } from '../renderer/pauses/pauses'
import { soundOf, wordsIn } from './captions'
import type { Fetched, Trouble } from './fetched'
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

  async function work(project: string, file: string, stop: AbortSignal): Promise<Speech> {
    if (which() === 'detector') await Promise.race([o.tools.ready(stop), new Promise<never>((_, fail) => (trouble = fail))]).finally(() => (trouble = undefined))
    await o.video(stop)
    finding = file
    tell()
    try {
      const sound = await soundOf(join(project, file), stop)
      const speech = await o.find(which(), sound, stop)
      return { speech, words: (await wordsIn(project))[file] ?? [], length: sound.length / 2 / RATE }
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
      if (!project || typeof file !== 'string' || !(await readVoices(project)).some((v) => v.file === file)) throw new Error('This is no voice in your film')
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
