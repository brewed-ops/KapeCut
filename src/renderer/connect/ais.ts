import type { AgentName } from '../../main/agents'
import type { Connected } from '../../main/connect-bridge'
import { kapecut } from '../bridge'
import { CHOICES, nameKey } from './words'

// Which AIs are signed in and which one is used, for all that shows it. Asking takes a moment, as each program is started for it, so
// what was known last is there at once, also after KapeCut was closed, and is put right when the answer comes. Main asks again before anything starts.

const LAST = 'ais' // localStorage
const ASKED = 'ais-asked' // sessionStorage: a page that loads anew for each Scene does not ask each time
const FRESH = 30_000 // ms

const read = (): Connected | null => {
  try {
    const { used, picked, states, readsAll, key, accounts } = JSON.parse(localStorage.getItem(LAST) ?? 'null')
    const known = (a: unknown) => a === null || CHOICES.some((c) => c.agent === a)
    return known(used) && known(picked) && CHOICES.every((c) => states[c.agent]) ? { used, picked, states, readsAll: readsAll === 'windows' || readsAll === 'old' ? readsAll : null, key: key?.name ? key : null, accounts: Array.isArray(accounts) ? accounts : [] } : null
  } catch {
    return null // nothing yet
  }
}
let now = read()
nameKey(now?.key ?? null)
let turn = 0
const heard = new Set<() => void>()
const tell = (next: Connected) => {
  now = next
  nameKey(next.key)
  localStorage.setItem(LAST, JSON.stringify(next))
  heard.forEach((cb) => cb())
}

/** As far as is known. null: never asked. */
export const ais = () => now
/** Called on each change, and when another AI is at work. */
export const onAis = (cb: () => void) => void heard.add(cb)

/** Asks each program. */
export async function lookAis(): Promise<Connected> {
  const mine = ++turn
  const next = await kapecut.connect.look()
  sessionStorage.setItem(ASKED, String(Date.now()))
  if (mine === turn) tell(next) // a pick made meanwhile is newer
  return next
}
/** The same, unless that was a moment ago. */
export const freshAis = () => {
  if (now && Date.now() - Number(sessionStorage.getItem(ASKED)) < FRESH) return
  lookAis().catch((e) => console.error('[kapecut] Which AI is signed in could not be asked:', e))
}
/** Keeps the pick of one that is signed in. */
export async function useAi(agent: AgentName) {
  await kapecut.connect.use(agent)
  turn++
  if (now) tell({ ...now, picked: agent, used: now.states[agent] === 'ready' ? agent : null })
}

const busy = new Map<string, AgentName>()
/** what: the job, a run or a study. agent: null once it is over. */
export function setAtWork(what: 'run' | 'study', agent: AgentName | null) {
  if ((busy.get(what) ?? null) === agent) return
  if (agent) busy.set(what, agent)
  else busy.delete(what)
  heard.forEach((cb) => cb())
}
export const atWork = (): AgentName | null => [...busy.values()][0] ?? null
