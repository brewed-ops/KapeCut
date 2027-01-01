import type { KeyInfo } from '../renderer/connect/services'
import type { MessageBoxOptions } from 'electron'
import { accountOf, accountsBox } from './account'
import type { Accounts, Listed } from './accounts'
import { CALLED, HOLDS_ACCOUNT, PROGRAMS, RUNNABLE, type AgentName, type ProgramName } from './agents'
import { handle } from './app-sender'
import { codexReadsAll, connectAgent, signOut, stateOf, usedOf, type Connecting, type Problem, type Progress, type State } from './connect'
import type { ModelChoices, Models } from './models'
import type { KeyStore } from './key/store'
import type { KeyWindow } from './key/window'
import { makersFirst, refreshPath } from './setup-checks'

/** used: the one KapeCut starts, null while none is ready, or both are and none was picked. The user's pick counts even when another is ready. readsAll: why Codex can read all the user's files here. key: what is known of the API key that is kept. accounts: of each AI that is here, the first one and those added. */
export type Connected = { used: AgentName | null; picked: AgentName | null; states: Record<AgentName, State>; readsAll: 'windows' | 'old' | null; key: KeyInfo | null; accounts: (Listed & { state: State })[] }

/**
 * The page's side of Connect your AI (#112): it names an Agent, never a program, a command or a link. pick keeps the user's
 * choice in Settings, renewed which ones KapeCut got the newest of. key: what is known of the API key, and the window where it is typed: this page has no way to the key itself. done: the sign-in is over, so KapeCut comes back in front of the browser.
 */
export function handleConnect(o: { picked: () => AgentName | undefined; pick: (agent?: AgentName) => Promise<unknown>; renewed: (agents: ProgramName[]) => Promise<unknown>; online: () => boolean; key: { info: KeyStore['info']; window: KeyWindow }; accounts: Accounts; models: ModelChoices; ask: (box: MessageBoxOptions) => Promise<number>; working: () => boolean; tell: (p: Progress) => void; done: () => void }) {
  let now: Connecting | undefined
  const stop = async () => {
    o.key.window.close()
    await now?.stop()
  }
  handle('connect:look', async (): Promise<Connected> => {
    await refreshPath() // installed by hand since KapeCut opened, on Windows
    const [claude, codex, agy, readsAll] = await Promise.all([stateOf('claude'), stateOf('codex'), stateOf('agy'), codexReadsAll()])
    const picked = o.picked() ?? null
    const key = o.key.info()
    const states = { claude, codex, agy, key: key ? ('ready' as const) : ('missing' as const) }
    const accounts = await Promise.all(
      o.accounts.list().filter(({ agent }) => states[agent] !== 'missing').map(async (a) => ({ ...a, state: a.used ? states[a.agent] : await stateOf(a.agent, process.env, o.accounts.folderOf(a.id)) })),
    )
    return { used: usedOf(picked, states), picked, states, readsAll, key, accounts }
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
    } else if (how === 'not-kept') o.done() // the browser says that all is well
    return how
  })
  /** The user picked one that is signed in. Whether it still is, is asked before anything starts. */
  handle('connect:use', async (_e, name: unknown) => {
    const agent = RUNNABLE.find((a) => a === name)
    if (!agent) throw new Error('KapeCut cannot use that AI')
    await o.pick(agent)
    if (o.picked() !== agent) throw new Error('Your pick could not be saved. Check that your disk has room')
  })
  const { list, find, folderOf } = o.accounts
  // Whose they are is said in a window of the system, never to the page: a Scene shares it and could read an address there (ADR 0035).
  let asking = false
  handle('connect:whose', async () => {
    if (asking) return
    asking = true
    try {
      const google = { agent: 'agy' as const, id: null, name: '' }
      const all = await Promise.all([...list(), google].map(async ({ agent, id, name }) => {
        const state = await stateOf(agent, process.env, folderOf(id))
        return { agent, name, state, account: state === 'unknown' ? { late: true as const } : await accountOf(agent, process.env, folderOf(id)) }
      }))
      const signedIn = all.filter(({ state }) => state === 'ready' || state === 'wrong-plan' || state === 'unknown')
      await o.ask(accountsBox(signedIn.map(({ agent, name, account }) => ({ name: signedIn.filter((a) => a.agent === agent).length > 1 ? `${CALLED[agent]}, ${name}` : CALLED[agent], account }))))
    } finally {
      asking = false
    }
  })
  /** One more account of an AI that is here: its own sign-in, in a folder of its own. The one in use stays in use. */
  handle('connect:add', async (_e, name: unknown): Promise<'ready' | Problem | 'stopped'> => {
    const agent = HOLDS_ACCOUNT.find((a) => a === name)
    if (!agent) throw new Error('KapeCut cannot add an account of that AI')
    const id = o.accounts.fresh()
    const folder = folderOf(id)!
    const before = now
    const job = connectAgent({ agent, again: false, folder, online: o.online, refresh: refreshPath, on: (p) => now === job && o.tell(p), after: before?.stop() })
    now = job
    let how = await job.ended
    if (now === job) now = undefined
    if (how === 'ready') {
      // The browser may know the first one and sign it in again without a question.
      const mine = await accountOf(agent, process.env, folder)
      const others = await Promise.all(list().filter((a) => a.agent === agent).map((a) => accountOf(agent, process.env, folderOf(a.id))))
      if (mine.who && others.some((a) => a.who === mine.who && a.plan === mine.plan)) how = 'same-account'
    }
    if (how === 'ready') await o.accounts.keep(agent, id)
    else {
      await signOut(agent, folder)
      await o.accounts.drop(id)
    }
    if (how === 'ready' || how === 'same-account' || how === 'not-kept') o.done()
    return how
  })
  handle('connect:useAccount', async (_e, agent: unknown, id: unknown) => {
    const it = find(agent, id)
    await o.accounts.use(it.agent, it.id)
  })
  handle('connect:nameAccount', async (_e, agent: unknown, id: unknown, name: unknown) => {
    const it = find(agent, id)
    await o.accounts.name(it.agent, it.id, name)
  })
  /** Asks first. False: the user kept it. */
  handle('connect:removeAccount', async (_e, agent: unknown, id: unknown) => {
    const it = find(agent, id)
    if (!it.id) throw new Error('The first account is not KapeCut’s to remove')
    const busy = () => {
      if (o.working()) throw new Error('Your AI is at work. Remove an account when it is done')
    }
    busy()
    const yes = await o.ask({ type: 'question', message: `Remove “${it.name}” from KapeCut?`, detail: `KapeCut signs it out here. The ${CALLED[it.agent]} account itself stays as it is.${it.used ? ' The first account is used from then on.' : ''}`, buttons: ['Cancel', 'Remove'], defaultId: 0, cancelId: 0, noLink: true })
    if (yes !== 1) return false
    busy()
    if (!(await signOut(it.agent, folderOf(it.id)!))) throw new Error('It could not be signed out. Check your connection and try again')
    await o.accounts.drop(it.id)
    return true
  })
  /** Those of the AI in use, by the program itself, so it takes a moment. */
  handle('connect:models', async (_e, name: unknown): Promise<Models> => o.models.all(RUNNABLE.find((a) => a === name) ?? null))
  handle('connect:model', async (_e, name: unknown, model: unknown, effort: unknown): Promise<Models> => o.models.choose(name, model, effort))
  handle('connect:stop', stop)
  handle('connect:key', async (_e, refused: unknown) => {
    const taken = await o.key.window.ask(refused === true)
    if (taken) await o.pick('key')
    return taken
  })
  return { busy: () => !!now, stop }
}
