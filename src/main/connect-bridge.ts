import { shell } from 'electron'
import type { KeyInfo, KeyProblem } from '../renderer/connect/services'
import { serviceOf } from '../renderer/connect/services'
import { PROGRAMS, RUNNABLE, type AgentName, type ProgramName } from './agents'
import { handle } from './app-sender'
import { codexReadsAll, connectAgent, stateOf, usedOf, type Connecting, type Problem, type Progress, type State } from './connect'
import { Refused } from './key/chat'
import { addressOf, isHere, type KeyStore, type Service } from './key/store'
import { makersFirst, refreshPath } from './setup-checks'

/** used: the one KapeCut starts, null while none is ready, or both are and none was picked. The user's pick counts even when another is ready. readsAll: why Codex can read all the user's files here. key: what is known of the API key that is kept. */
export type Connected = { used: AgentName | null; picked: AgentName | null; states: Record<AgentName, State>; readsAll: 'windows' | 'old' | null; key: KeyInfo | null }

/**
 * The page's side of Connect your AI (#112): it names an Agent, never a program, a command or a link. pick keeps the user's
 * choice in Settings, renewed which ones KapeCut got the newest of. key: the API key, and what tries one; elsewhere: may it go to this address, which is not one of ours? done: the sign-in is over, so KapeCut comes back in front of the browser.
 */
export function handleConnect(o: { picked: () => AgentName | undefined; pick: (agent?: AgentName) => Promise<unknown>; renewed: (agents: ProgramName[]) => Promise<unknown>; online: () => boolean; key: { store: KeyStore; try: (service: Service, sees: boolean | null) => Promise<{ sees: boolean }>; elsewhere: (host: string) => Promise<boolean> }; tell: (p: Progress) => void; done: () => void }) {
  let now: Connecting | undefined
  const stop = async () => {
    await now?.stop()
  }
  handle('connect:look', async (): Promise<Connected> => {
    await refreshPath() // installed by hand since KapeCut opened, on Windows
    const [claude, codex, agy, readsAll] = await Promise.all([stateOf('claude'), stateOf('codex'), stateOf('agy'), codexReadsAll()])
    const picked = o.picked() ?? null
    const key = o.key.store.info()
    const states = { claude, codex, agy, key: key ? ('ready' as const) : ('missing' as const) }
    return { used: usedOf(picked, states), picked, states, readsAll, key }
  })
  handle('connect:begin', async (_e, name: unknown, again: unknown, renew: unknown): Promise<'ready' | Problem | 'stopped'> => {
    const agent = PROGRAMS.find((a) => a === name)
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
    if (renew === true) await o.renewed(PROGRAMS.filter((a) => makersFirst().includes(a)))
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
  /** Tries the key with one tiny question, and keeps it when the service takes it. The page gets no word of it back. */
  handle('connect:key', async (_e, id: unknown, given: unknown, at: unknown, named: unknown): Promise<'ready' | KeyProblem> => {
    const service = serviceOf(id)
    if (!service) throw new Error('KapeCut does not know that service')
    const word = (v: unknown, most: number) => (typeof v === 'string' ? v.trim().slice(0, most) : '')
    const other = service.id === 'other'
    const address = addressOf(other ? at : service.address)
    if (!address) return 'address'
    const key = word(given, 1000)
    const known = service.models.find((m) => m.id === named) ?? service.models[0]
    const model = other ? word(named, 200) : known.id
    if (!model) return 'model'
    if ((!key && !isHere(address)) || /[^\x21-\x7e]/.test(key)) return 'key'
    // A Scene can press what the user can (ADR 0024), so a place of its own choosing is asked about in a window of the system.
    if (other && !isHere(address) && !(await o.key.elsewhere(new URL(address).host))) return 'address'
    const kept = { service: service.id, address, model, key }
    try {
      const { sees } = await o.key.try({ ...kept, sees: true }, other ? null : !known.blind)
      await o.key.store.put({ ...kept, sees })
    } catch (e) {
      if (!(e instanceof Refused)) throw new Error('Your key could not be saved. Check that your disk has room')
      return e.why === 'long' || e.why === 'pictures' ? 'unknown' : e.why
    }
    await o.pick('key')
    return 'ready'
  })
  handle('connect:forget', async () => {
    await o.key.store.drop()
    if (o.picked() === 'key') await o.pick()
  })
  handle('connect:keyPage', (_e, id: unknown) => {
    const page = serviceOf(id)?.keys
    if (page) void shell.openExternal(page)
  })
  return { busy: () => !!now, stop }
}
