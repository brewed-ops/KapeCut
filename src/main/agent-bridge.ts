import { appendFileSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { runAgent, type Run } from './agent-run'
import { agentArgs, agentEnv, CALLED, claudeSettings, logLine, RUNNABLE, type AgentEvent, type AgentName } from './agents'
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
 * the run of the Agent the user knows by that name be ended?
 */
export function handleAgent(o: { project: () => string | null; data: string; reads: string[]; tell: (news: AgentNews) => void; ask: (name: string) => Promise<boolean> }) {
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
  handle('agent:start', (_e, name: unknown, text: unknown) => {
    const agent = RUNNABLE.find((a) => a === name)
    if (!agent) throw new Error('KapeCut cannot start that Agent')
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw new Error('Nothing to do, or too much text')
    const open = o.project()
    if (!open) throw new Error('No Project open')
    if (now) throw new Error(`${CALLED[now.agent]} is still working`)
    const program = findOnPath(agent)
    if (!program) throw new Error(`${CALLED[agent]} is not installed on this computer`)
    // By its real path, as the sandbox and the Agent name files. All in it may be written: so no home folder and no whole disk.
    const project = real(open)
    if ([homedir(), o.data].some((dir) => holds(project, real(dir)))) throw new Error('Give this film a folder of its own first')

    const settings = join(o.data, 'claude-settings.json')
    if (agent === 'claude') writeFileSync(settings, JSON.stringify(claudeSettings(HOST, o.reads.map(real), (p) => !!statSync(p, { throwIfNoEntry: false })?.isDirectory()), null, 2))
    const tmp = real(mkdtempSync(join(tmpdir(), 'kapecut-run-')))
    const id = ++count
    const news: AgentNews[] = []
    past = { project: open, news }
    let n = 0
    const on = (e: AgentEvent) => {
      const told = { run: id, n: n++, at: Date.now(), agent, ...e }
      news.push(told)
      if (news.length > KEPT) news.shift()
      log(agent, e)
      o.tell(told)
    }
    const run = runAgent({ agent, program, args: agentArgs(agent, HOST, settings), env: agentEnv(process.env, tmp) as NodeJS.ProcessEnv, project, text, on })
    now = { run, agent }
    void run.ended.then(() => {
      now = undefined
      try {
        rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
      } catch (e) {
        console.error('[kapecut] an Agent’s temp folder stays:', e)
      }
    })
  })

  const stop = async () => {
    await now?.run.stop()
  }
  return {
    busy: () => !!now,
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
