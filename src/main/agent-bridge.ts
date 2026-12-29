import { appendFileSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { runAgent, type Run } from './agent-run'
import { agentArgs, agentEnv, CALLED, claudeSettings, logLine, RUNNABLE, type AgentEvent, type AgentName, type End } from './agents'
import { handle } from './app-sender'
import { findOnPath } from './setup-checks'
import { HOST } from './terminal'

/** An event as the page hears it. run: which one since KapeCut opened. n: its place in the run, from 0. at: ms, as Date.now(). */
export type AgentNews = AgentEvent & { run: number; n: number; at: number; agent: AgentName }

const MAX_TEXT = 256 * 1024
const MAX_LOG = 256 * 1024
const KEPT = 2000 // events a page loaded again hears

const holds = (dir: string, path: string) => {
  const rel = relative(dir, path)
  return !rel || (rel.split(/[\\/]/)[0] !== '..' && !isAbsolute(rel))
}
const real = (path: string) => {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

/**
 * The page's side of the runner (ADR 0016): one run at a time, on the open Project. The page names an Agent and gives a text,
 * never a path, a flag or a program. data: KapeCut's app data. reads: what the Agent may read outside the Project. ask: may
 * the run of the Agent the user knows by that name be ended? studying: the video to follow is being studied, which runs it too.
 */
export function handleAgent(o: { project: () => string | null; data: string; reads: string[]; tell: (news: AgentNews) => void; ask: (name: string) => Promise<boolean>; studying?: () => boolean }) {
  let now: { run: Run; agent: AgentName } | undefined
  let count = 0
  let past: { project: string; news: AgentNews[] } | undefined
  const log = (agent: AgentName, e: AgentEvent) => {
    const file = join(o.data, 'agent-log.jsonl')
    try {
      const full = (statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG
      ;(full ? writeFileSync : appendFileSync)(file, logLine(agent, e))
    } catch (err) {
      console.error('[kapecut] could not write the Agent log:', err)
    }
  }

  handle('agent:found', () => RUNNABLE.filter((a) => findOnPath(a)))
  handle('agent:news', () => (past && past.project === o.project() ? past.news : []))
  handle('agent:stop', () => now?.run.stop())
  /** What can go wrong before anything starts, in a sentence for the user. */
  const ready = (name: unknown) => {
    const agent = RUNNABLE.find((a) => a === name)
    if (!agent) throw new Error('KapeCut cannot start that Agent')
    if (now) throw new Error(`${CALLED[now.agent]} is still working`)
    const program = findOnPath(agent)
    if (!program) throw new Error(`${CALLED[agent]} is not installed on this computer`)
    return { agent, program }
  }
  /** Starts one run in folder, a real path: all in it may be written, and nothing else. */
  const begin = ({ agent, program }: ReturnType<typeof ready>, folder: string, text: string, job: 'film' | 'study', on: (e: AgentEvent) => void): Run => {
    const settings = join(o.data, 'claude-settings.json')
    const reads = job === 'study' ? [] : o.reads
    if (agent === 'claude') writeFileSync(settings, JSON.stringify(claudeSettings(HOST, reads.map(real), (p) => !!statSync(p, { throwIfNoEntry: false })?.isDirectory()), null, 2))
    const tmp = real(mkdtempSync(join(tmpdir(), 'kapecut-run-')))
    const run = runAgent({ agent, program, args: agentArgs(agent, HOST, settings, job), env: agentEnv(process.env, tmp) as NodeJS.ProcessEnv, project: folder, text, on: (e) => (log(agent, e), on(e)) })
    now = { run, agent }
    void run.ended.then(() => {
      now = undefined
      try {
        rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
      } catch (e) {
        console.error('[kapecut] an Agent’s temp folder stays:', e)
      }
    })
    return run
  }
  handle('agent:start', (_e, name: unknown, text: unknown) => {
    if (!RUNNABLE.some((a) => a === name)) throw new Error('KapeCut cannot start that Agent')
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw new Error('Nothing to do, or too much text')
    const open = o.project()
    if (!open) throw new Error('No Project open')
    if (o.studying?.()) throw new Error('KapeCut is still studying your video')
    const who = ready(name)
    // By its real path, as the sandbox and the Agent name files. All in it may be written: so no home folder and no whole disk.
    const project = real(open)
    if ([homedir(), o.data].some((dir) => holds(project, real(dir)))) throw new Error('Give this film a folder of its own first')
    const id = ++count
    const news: AgentNews[] = []
    past = { project: open, news }
    let n = 0
    begin(who, project, text, 'film', (e) => {
      const told = { run: id, n: n++, at: Date.now(), agent: who.agent, ...e }
      news.push(told)
      if (news.length > KEPT) news.shift()
      o.tell(told)
    })
  })

  const stop = async () => {
    await now?.run.stop()
  }
  return {
    busy: () => !!now,
    ready,
    /** A run for the study of a video (#117), in a folder made for it, outside the Project. The page hears nothing of it as a run: no film comes of it. */
    study: (agent: AgentName, folder: string, text: string, on: (e: AgentEvent) => void): { ended: Promise<End> } => begin(ready(agent), real(folder), text, 'study', on),
    /** Ends the run, for good, and all it started. */
    stop,
    /** Before the Project closes: true when nothing is at work, or the user said it may end and it did. */
    leave: async () => {
      if (now && !(await o.ask(CALLED[now.agent]))) return false
      await stop()
      return true
    },
  }
}
