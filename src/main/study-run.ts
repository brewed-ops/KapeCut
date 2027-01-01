import { mkdtempSync, realpathSync } from 'node:fs'
import { readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NO_STUDY, type Study } from '../renderer/new-project/teardown'
import { accountsNow, failed, spentOf, type AgentEvent, type AgentName, type End, type InUse } from './agents'
import { changeBrief, readBrief } from './brief'
import { factsOf } from './study/moments'
import type { Facts } from './study/shape'
import { factsFile, studyPrompt } from './study/prompt'
import { checkSaid, momentOf, type Wrong } from './study/said'
import { framesOf, makeSheets, nameOf } from './study/stills'
import { measureVideo, sourceOf, Unread, type Measured } from './study/study'
import { keyOf, putMeasured, putTeardown, readMeasured, readMoments, readTeardown, teardownOf } from './teardown'

const AT_ONCE = 24 // moments of one run: starting an Agent takes about 5 s and 5,000 tokens, a moment about as many, and what it has read it reads again with every step
const LOOK = 400 // ms between looks at what it wrote
const MAX_SAID = 64 * 1024

type Runner = (agent: AgentName, accounts: InUse, folder: string, text: string, on: (e: AgentEvent) => void) => { ended: Promise<End> }
/** stop: ends the Agent at work, if any. */
export type Agents = { study: Runner; stop: () => Promise<void> }
type Tell = (study: Study) => void

/**
 * Studies the video to follow (#117, ADR 0019): measures it, then has the user's Agent describe it moment by moment, from stills KapeCut takes
 * itself. Each moment is held against the measurement and kept at once, so a study that ends early goes on from there. The Agent
 * works in a folder of its own outside the Project, with those stills, and nothing it writes is used but the descriptions.
 */
export async function studyVideo(project: string, agent: AgentName, o: { agents: Agents; signal: AbortSignal; tell: Tell; measure?: typeof measureVideo; ready?: (signal: AbortSignal) => Promise<void>; instead?: (signal: AbortSignal) => Promise<boolean> }): Promise<void> {
  const follow = (await readBrief(project))?.follow
  if (!follow) throw new Error('The video to follow is not there any more. Press Back and add it again')
  const file = join(project, follow.file)
  const accounts = accountsNow() // for all its runs
  let study: Study = { ...NO_STUDY, at: 'measuring', working: true, agent, since: Date.now(), seconds: follow.seconds }
  const say = (more: Partial<Study>) => o.tell((study = { ...study, ...more }))
  const over = () => o.signal.throwIfAborted()
  say({})
  await o.ready?.(o.signal) // the video tools, for the measuring and the stills (ADR 0020)

  const key = await keyOf(file)
  let measured = await readMeasured(project, key)
  let facts = measured && safely(measured)
  if (!measured || !facts) {
    const measure = () => (o.measure ?? measureVideo)(file, { signal: o.signal, progress: (p) => say({ frames: p }) })
    // The ffmpeg on the user's computer may fail where KapeCut's own build does not.
    measured = await measure().catch(async (e) => {
      if (!(e instanceof Unread) || !(await o.instead?.(o.signal))) throw e
      return measure()
    })
    facts = factsOf(measured)
    over()
    await putMeasured(project, key, measured)
  }
  const [m, all] = [measured, facts]
  const moments = new Map((await readMoments(project, key, all)).map((x) => [x.n, x]))
  const keep = async (more: Partial<Study> = {}) => {
    const teardown = teardownOf(key, m, all, [...moments.values()])
    await putTeardown(project, teardown)
    say({ at: 'describing', frames: { done: m.frames, of: m.frames }, seconds: m.seconds, of: all.length, teardown, ...more })
  }
  await keep()

  const source = await sourceOf(file)
  const refused = new Map<number, Wrong[]>() // sent back once
  let idle = 0
  while (moments.size < all.length) {
    over()
    // Those sent back go with the next ones: no run of their own unless they are the last.
    const todo = all.filter((f) => !moments.has(f.n)).slice(0, AT_ONCE)
    const before = moments.size + refused.size
    const end = await describe(todo)
    over()
    if (end.kind !== 'done') return say({ working: false, looking: null, end, ...((end.kind === 'plan-used-up' || (end.kind === 'failed' && end.reason === 'wrong-plan')) && { spent: spentOf(agent, accounts) }) })
    // An Agent that says it is done and did nothing, twice: more of it would only use up the plan.
    idle = moments.size + refused.size > before ? 0 : idle + 1
    if (idle > 1) return say({ working: false, looking: null, end: failed(agent, 'crashed') })
  }
  over()
  // Another one dropped in meanwhile was not studied.
  if ((await readBrief(project))?.follow?.file !== follow.file || (await keyOf(file)) !== key) throw new Error('The video to follow was changed. Study it again')
  await changeBrief(project, { studied: true })
  say({ at: 'done', working: false, looking: null })

  async function describe(todo: Facts[]): Promise<End> {
    const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'kapecut-study-')))
    try {
      const frames = new Map(todo.map((f) => [f.n, framesOf(f, m.fps)]))
      await makeSheets(source, todo.map((f) => ({ n: f.n, frames: frames.get(f.n)! })), folder, o.signal)
      for (const f of todo) await writeFile(join(folder, `${nameOf(f.n)}.json`), factsFile(f, all.length, frames.get(f.n)!.map((x) => Math.round((x / m.fps) * 1000) / 1000), refused.get(f.n)?.map((w) => w.why)))
      over()

      const seen = new Set<number>()
      const take = async (last: boolean) => {
        let news = false
        for (const f of todo) {
          if (seen.has(f.n)) continue
          const raw = await answer(join(folder, `${nameOf(f.n)}.said.json`))
          if (raw === null && !(last && refused.has(f.n))) continue // not there yet, or left out: asked for again
          if (raw === undefined && !last) continue // half written
          seen.add(f.n)
          const { said, wrong } = checkSaid(raw, f)
          if (wrong.length && !refused.has(f.n)) {
            refused.set(f.n, wrong)
            continue
          }
          moments.set(f.n, momentOf(f, said, wrong.map((w) => w.part)))
          news = true
        }
        if (news) await keep()
      }
      const run = o.agents.study(agent, accounts, folder, studyPrompt({ todo: todo.map((f) => f.n), of: all.length, wide: m.width > m.height }), (e) => {
        const n = e.kind === 'does' && e.what === 'reads' ? Number(/^(\d+)\.jpg$/.exec(e.file ?? '')?.[1]) : 0
        if (n && !moments.has(n)) say({ looking: n })
      })
      let end: End | undefined
      void run.ended.then((e) => (end = e))
      const stop = () => void o.agents.stop()
      o.signal.addEventListener('abort', stop, { once: true })
      try {
        if (o.signal.aborted) stop()
        while (!end) {
          await Promise.race([run.ended, new Promise((r) => setTimeout(r, LOOK))])
          if (!end) await take(false)
        }
      } finally {
        o.signal.removeEventListener('abort', stop)
      }
      // One cut short may have left a file half written or not looked at: that counts only when it had its time.
      await take(end.kind === 'done')
      return end
    } finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 5 }).catch((e) => console.error('[kapecut] The folder of a study stays:', e))
    }
  }
}

const safely = (m: Measured) => {
  try {
    return factsOf(m)
  } catch {
    return null // not as we wrote it: measured again
  }
}
/** What it wrote: null when nothing is there, undefined when it cannot be read as JSON. */
async function answer(file: string): Promise<unknown> {
  const found = await stat(file).catch(() => null)
  if (!found?.isFile()) return null
  if (found.size > MAX_SAID) return {}
  try {
    // Some put a fence around it.
    return JSON.parse((await readFile(file, 'utf8')).replace(/^\s*```(json)?|```\s*$/g, '')) ?? {}
  } catch {
    return undefined
  }
}

/** How the study of the open Project stands when none is at work: from the disk. */
export async function studyOnDisk(project: string): Promise<Study> {
  const brief = await readBrief(project)
  const teardown = brief?.follow && (await readTeardown(project, join(project, brief.follow.file)))
  if (!teardown) return NO_STUDY
  return { ...NO_STUDY, at: teardown.done && brief.studied ? 'done' : 'describing', frames: { done: 1, of: 1 }, seconds: teardown.video.seconds, of: teardown.of, teardown }
}

/** Why it could not go on, for the user, without the name KapeCut gave their file. */
export const wrongSays = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^video[\w-]*\.\w+ /, 'This video ')
export const stoppedEnd = (kept: boolean): End => ({ kind: 'failed', reason: 'stopped', message: kept ? 'Stopped. What was found so far is kept.' : 'Stopped before anything was found.' })
