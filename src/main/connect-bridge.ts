import { RUNNABLE, type AgentName } from './agents'
import { handle } from './app-sender'
import { codexReadsAll, connectAgent, stateOf, usedOf, type Connecting, type Problem, type Progress, type State } from './connect'
import { makersFirst, refreshPath } from './setup-checks'

/** used: the one KapeCut starts, null while none is ready, or both are and none was picked. The user's pick counts even when another is ready. readsAll: why Codex can read all the user's files here. */
export type Connected = { used: AgentName | null; picked: AgentName | null; states: Record<AgentName, State>; readsAll: 'windows' | 'old' | null }

/**
 * The page's side of Connect your AI (#112): it names an Agent, never a program, a command or a link. pick keeps the user's
 * choice in Settings, renewed which ones KapeCut got the newest of. done: the sign-in is over, so KapeCut comes back in front of the browser.
 */
export function handleConnect(o: { picked: () => AgentName | undefined; pick: (agent: AgentName) => Promise<unknown>; renewed: (agents: AgentName[]) => Promise<unknown>; online: () => boolean; tell: (p: Progress) => void; done: () => void }) {
  let now: Connecting | undefined
  const stop = async () => {
    await now?.stop()
  }
  handle('connect:look', async (): Promise<Connected> => {
    await refreshPath() // installed by hand since KapeCut opened, on Windows
    const [claude, codex, readsAll] = await Promise.all([stateOf('claude'), stateOf('codex'), codexReadsAll()])
    const picked = o.picked() ?? null
    const states = { claude, codex }
    return { used: usedOf(picked, states), picked, states, readsAll }
  })
  handle('connect:begin', async (_e, name: unknown, again: unknown, renew: unknown): Promise<'ready' | Problem | 'stopped'> => {
    const agent = RUNNABLE.find((a) => a === name)
    if (!agent) throw new Error('KapeCut cannot connect that AI')
    const before = now
    let signedIn = false
    const job = connectAgent({
      agent,
      again: again === true,
      renew: renew === true,
      online: o.online,
      refresh: refreshPath,
      on: (p) => {
        if (now !== job) return
        signedIn ||= p.kind === 'signing-in'
        o.tell(p)
      },
      after: before?.stop(),
    })
    now = job
    const how = await job.ended
    if (now === job) now = undefined
    if (renew === true) await o.renewed(RUNNABLE.filter((a) => makersFirst().includes(a)))
    if (how === 'ready') {
      await o.pick(agent)
      if (signedIn) o.done()
    }
    return how
  })
  /** The user picked one that is signed in. Whether it still is, is asked before anything starts. */
  handle('connect:use', async (_e, name: unknown) => {
    const agent = RUNNABLE.find((a) => a === name)
    if (!agent) throw new Error('KapeCut cannot use that AI')
    await o.pick(agent)
    if (o.picked() !== agent) throw new Error('Your pick could not be saved. Check that your disk has room')
  })
  handle('connect:stop', stop)
  return { busy: () => !!now, stop }
}
