import { mkdir, open, rm, stat, statfs, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { covers, type CutAsk, type CutLook, type CutOut, type CutSeen, type CutState } from '../renderer/cut-out/cut-out'
import { PIECE, type CutJob, type CutNews, type PieceSeen } from '../renderer/cut-out/job'
import { isRough } from '../renderer/cut-out/mask'
import { hiddenHome } from './brief'
import type { Fetched } from './fetched'
import { staysUnder } from './file-under'
import { fieldsOf, putFile, readJson } from './film/files'
import { writeWhole } from './owned-writes'

// "Cut out the speaker" (ADR 0033): one clip at a time, in pieces of a few seconds that are each on the disk before the next begins, so a crash costs seconds.
// The pictures are worked out in a window of its own (cut-out-window.ts).

const FOLDER = 'cut-out'
const JOB = 'job.json'
const WHOLE = 'whole.webm'
const MARGIN = 1 // seconds more at both ends, for a transition and for a clip that is made a little longer
const TRIES = 3 // the last one without the graphics card
const A_SECOND = 2.5e6 // bytes, the most it takes on the disk, in pieces and as a whole
const LEFT_FREE = 200 * 2 ** 20
const EMPTY = 0.8 // of it without a person: no cut-out

/** A piece of the open Project's work, for the window. */
export const piecePath = (project: string, n: string) => join(hiddenHome(project), FOLDER, `${n}.webm`)

/** One page that works at it. Resolves once it said it is done, or that nobody is there; rejects when it breaks down or stop comes. go: the user wants it. */
export type CutPage = (job: CutJob, hear: (news: CutNews) => Promise<void>, go: Promise<void>, stop: AbortSignal) => Promise<void>

type Job = { ask: CutAsk; size: number; when: number; pieces: PieceSeen[] }

const isAsk = (a: unknown): a is CutAsk => {
  const { file, page, name, from, to, fps } = fieldsOf(a) as Partial<CutAsk>
  return [file, page, name].every((s) => typeof s === 'string' && !!s && s.length < 1000) && [from, to, fps].every(Number.isFinite) && from! >= 0 && to! > from! && fps! > 0
}

/** list, keep: the Project's cut-outs (footage.ts). size: what is fetched, in MB. room: free bytes on the Project's disk. */
export function cutOuts(o: {
  project: () => string | null
  busy: () => boolean
  tools: Fetched
  size: number
  page: CutPage
  list: (project: string) => Promise<CutOut[]>
  keep: (project: string, made: string, cut: Omit<CutOut, 'file'>) => Promise<CutOut>
  tell: (state: CutState) => void
  room?: (project: string) => Promise<number>
}) {
  let state: CutState = { kind: 'none' }
  let run: { stop: AbortController; ended: Promise<void>; go: () => void; keeps?: boolean } | undefined
  const set = (next: CutState) => o.tell((state = next))
  const folder = (dir: string) => {
    const at = join(hiddenHome(dir), FOLDER)
    if (!staysUnder(dir, at)) throw new Error('.kapecut/cut-out links outside the Project')
    return at
  }
  const clear = (dir: string) => rm(folder(dir), { recursive: true, force: true, maxRetries: 5 })
  const source = async (dir: string, file: string) => {
    const found = staysUnder(dir, join(dir, file)) ? await stat(join(dir, file)).catch(() => null) : null
    if (!found?.isFile()) throw new Error('its file is not in the Project folder any more')
    return { size: found.size, when: found.mtimeMs }
  }
  /** What there is of an earlier try. Anyone can write there: only what is just as it was made counts. */
  async function readJob(dir: string): Promise<Job | null> {
    const { ask, size, when, pieces } = fieldsOf(await readJson(join(folder(dir), JOB)).catch(() => null)) as Partial<Job>
    if (!isAsk(ask) || !Array.isArray(pieces) || !pieces.every((p) => Object.values(fieldsOf(p)).every(Number.isFinite))) return null
    const is = await source(dir, ask.file).catch(() => null)
    return is && is.size === size && is.when === when ? { ask, size, when, pieces } : null
  }
  const sameWork = (a: CutAsk, b: CutAsk) => a.file === b.file && a.from === b.from && a.to === b.to && a.fps === b.fps

  async function work(dir: string, ask: CutAsk, look: boolean, stop: AbortSignal, go: Promise<void>) {
    await o.tools.ready(stop)
    const is = await source(dir, ask.file)
    const old = await readJob(dir)
    const job: Job = old && sameWork(old.ask, ask) ? { ...old, ask } : { ask, ...is, pieces: [] }
    const save = () => putFile(join(folder(dir), JOB), JSON.stringify(job))
    let agreed = !look
    let asked: CutLook | undefined
    let whole: FileHandle | undefined
    let end: Pick<CutOut, 'from' | 'to' | 'fps'> | undefined
    let nobody = false
    const begin = async () => {
      if (!job.pieces.length) await clear(dir)
      await mkdir(folder(dir), { recursive: true })
      const free = await (o.room ?? (async (at) => ((s) => s.bavail * s.bsize)(await statfs(at))))(dir)
      if (free < (ask.to - ask.from) * A_SECOND + LEFT_FREE) throw Object.assign(new Error('full'), { code: 'ENOSPC' })
      await save()
      set({ kind: 'working', ask, done: Math.min(1, (job.pieces.length * PIECE) / (ask.to - ask.from)) })
    }
    const agree = go.then(() => begin()).then(() => void (agreed = true))
    agree.catch(() => {})
    const hear = async (news: CutNews) => {
      stop.throwIfAborted()
      if (news.kind === 'nobody') nobody = true
      if (news.kind === 'looked') set({ kind: 'asks', ask, ...(asked = news.look) })
      if (news.kind === 'at') set({ kind: 'working', ask, done: news.done, ...(news.left !== undefined && { left: news.left }) })
      if (news.kind === 'piece') {
        await putFile(piecePath(dir, String(news.n)), news.data)
        job.pieces[news.n] = news.seen
        await save()
      }
      if (news.kind === 'write') await writeWhole((whole ??= await open(join(folder(dir), WHOLE), 'w')), news.data, news.position)
      if (news.kind === 'done') end = { from: news.from, to: news.to, ...(news.fps && { fps: news.fps }) }
      if (news.kind === 'wrong') throw new Error(news.why)
    }
    if (agreed) await begin()
    else set({ kind: 'looking', ask })
    for (let n = 1; ; n++) {
      try {
        // One that broke down while the user looks at the still has nothing to show again.
        await o.page({ file: ask.file, from: ask.from, to: ask.to, fps: ask.fps, look: !asked && !agreed, pieces: job.pieces.length, processor: n === TRIES }, hear, agree, stop)
        break
      } catch (e) {
        await whole?.close()
        whole = undefined
        stop.throwIfAborted()
        if ((e as NodeJS.ErrnoException).code === 'ENOSPC' || n === TRIES) throw e
        console.error('[kapecut] The cut-out broke down and goes on:', e instanceof Error ? e.message : e)
        if (asked && !agreed) await agree // its next page works at once, so it waits here
      }
    }
    await whole?.close()
    stop.throwIfAborted()
    if (nobody) return set({ kind: 'nobody', ask })
    if (!end) throw new Error('it ended too early')
    const seen: CutSeen = { seconds: 0, rough: 0, nobody: 0 }
    for (const p of job.pieces) {
      if (!p?.frames) continue
      seen.seconds += p.seconds
      if (isRough(p)) seen.rough += p.seconds
      seen.nobody += (p.seconds * p.nobody) / p.frames
    }
    if (seen.nobody >= seen.seconds * EMPTY) {
      await clear(dir)
      return set({ kind: 'nobody', ask })
    }
    const cut = await o.keep(dir, join(folder(dir), WHOLE), { of: ask.file, ...end })
    await clear(dir).catch(() => {}) // the next one clears it
    set({ kind: 'done', ask, cut, seen })
  }

  function begin(dir: string, ask: CutAsk, look: boolean) {
    const stop = new AbortController()
    let go = () => {}
    const wanted = new Promise<void>((done) => (go = done))
    const mine: NonNullable<typeof run> = { stop, go, ended: Promise.resolve() }
    set({ kind: 'looking', ask })
    if (!look) go()
    run = mine
    mine.ended = work(dir, ask, look, stop.signal, wanted)
      .catch(async (e) => {
        if (stop.signal.aborted) {
          if (!mine.keeps) await clear(dir).catch(() => {})
          return set({ kind: 'none' })
        }
        const full = (e as NodeJS.ErrnoException).code === 'ENOSPC'
        console.error('[kapecut] The speaker could not be cut out:', e instanceof Error ? e.message : e)
        set({ kind: 'failed', ask, why: full ? 'the disk is full. Make some room, then press the button again. It goes on where it was.' : 'it broke down on this computer. Try again, or use a shorter piece of the clip.' })
      })
      .finally(() => run === mine && (run = undefined))
  }

  return {
    state: () => state,
    busy: () => !!run,
    /** Tells of the download, while the user waits for it. With everything here already there is none to tell of. */
    fetching() {
      const tools = o.tools.state()
      if (state.kind === 'getting' || (state.kind === 'looking' && tools.kind !== 'ready' && tools.kind !== 'missing')) set({ kind: 'getting', ask: state.ask, tools, size: o.size })
    },
    /** ask: the seconds the film uses. One that is there already is used again. */
    async start(ask: unknown) {
      const dir = o.project()
      if (!dir) throw new Error('No Project open')
      if (!isAsk(ask)) throw new Error('That is no clip KapeCut can cut out')
      if (o.busy()) throw new Error('Cut it out once the Export is done')
      if (run && state.kind !== 'none') throw new Error(`KapeCut is cutting out the speaker of ${state.ask.name}. One at a time`)
      await source(dir, ask.file)
      const there = (await o.list(dir)).find((c) => c.of === ask.file && covers(c, ask))
      if (there) return set({ kind: 'done', ask, cut: there })
      begin(dir, { ...ask, from: Math.max(0, ask.from - MARGIN), to: ask.to + MARGIN }, true)
    },
    /** Go on: after the still, after trouble with the download, or with one that was not finished. */
    go() {
      const dir = o.project()
      if (state.kind === 'asks') run?.go()
      else if (state.kind === 'getting') void o.tools.begin()
      else if (state.kind === 'left' && dir) begin(dir, state.ask, false)
    },
    /** Stop, Cancel and OK. Nothing half is kept. */
    async stop() {
      const dir = o.project()
      if (state.kind === 'getting') void o.tools.stop()
      if (state.kind === 'left' && dir) await clear(dir)
      if (!run) return set({ kind: 'none' })
      run.stop.abort()
      await run.ended
    },
    /** The film has it. */
    placed: () => void (state.kind === 'done' && set({ ...state, placed: true })),
    /** The Project closes, or KapeCut: what is done stays, for the next time. */
    async leave() {
      if (run) (run.keeps = true), run.stop.abort()
      await run?.ended
      if (state.kind !== 'none') set({ kind: 'none' })
    },
    /** A Project was opened: one that was not finished is offered. */
    async opened(dir: string) {
      const job = await readJob(dir)
      if (job && o.project() === dir && !run && state.kind === 'none') set({ kind: 'left', ask: job.ask })
    },
  }
}
