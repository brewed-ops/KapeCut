import type { KeyInfo } from '../renderer/connect/services'
import { RUNNABLE, type AgentName } from './agents'
import type { State } from './connect'
import type { Settings } from './settings'

// The next AI goes on when one is used up (ADR 0042): the user's list, and which of it is next. Nothing here starts anything; agent-bridge.ts does.

/** on: left out while it is off. key: the service, name and address the API key was for when the user put it in the list. */
export type Next = { on?: true; order: AgentName[]; key?: string }
/** The same, as the page has it. */
export type NextAis = { on: boolean; order: AgentName[] }
/** One that could not go on, and why. */
export type Passed = { agent: AgentName; why: Exclude<State, 'ready'> | 'same-maker' }

const serviceIn = (key: KeyInfo) => `${key.service} ${key.name} ${key.address}`
/** maker: whose model the API key reaches (services.ts). */
export const sameMaker = (a: AgentName, b: AgentName, maker?: AgentName) => a === b || (a === 'key' && maker === b) || (b === 'key' && maker === a)

/** The list as it counts now. A key of another service or address is not in it: the user said yes to paying the one that was there. */
export const orderOf = (next: Next | undefined, key: KeyInfo | null): AgentName[] => (next?.order ?? []).filter((a) => a !== 'key' || (!!key && serviceIn(key) === next!.key))

/** Checked here: one of each maker when it goes on or one is put in, and a key only when there is one. Off always works: two may have become one maker since, by another model of the key. */
export function withNext(settings: Settings, on: unknown, order: unknown, key: KeyInfo | null): Settings {
  if (typeof on !== 'boolean' || !Array.isArray(order) || order.some((a) => !RUNNABLE.includes(a))) throw new Error('KapeCut cannot keep that list')
  if (!on) order = order.filter((a) => a !== 'key' || key)
  else if (order.includes('key') && !key) throw new Error('KapeCut has no API key to put in the list')
  const was = settings.next?.on || !on ? orderOf(settings.next, key) : []
  const list = order as AgentName[]
  if (list.some((a, i) => list.slice(0, i).some((b) => sameMaker(a, b, key?.maker) && (a === b || !was.includes(a) || !was.includes(b))))) throw new Error('Two of these are from the same maker. The list takes one of each')
  const { next: _was, ...rest } = settings
  return on || list.length ? { ...rest, next: { ...(on && { on }), order: [...list], ...(list.includes('key') && { key: serviceIn(key!) }) } } : rest
}

/** As kept in settings.json. */
export function readNext(json: unknown): Next | undefined {
  const { on, order, key } = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  if (!Array.isArray(order)) return undefined
  const all = [...new Set(order)].filter((a) => RUNNABLE.includes(a))
  return on === true || all.length ? { ...(on === true && { on }), order: all, ...(typeof key === 'string' && { key }) } : undefined
}

/**
 * Who goes on. ran: those that worked in this Run, out: those of them that are used up. One of a maker that worked already is passed over: from its plan to its
 * API key, or back, only the user goes (ADR 0035). state: asks the program of one, in the account the Run has for it.
 */
export async function nextAi(o: { order: AgentName[]; ran: Set<AgentName>; out: Set<AgentName>; maker?: AgentName; state: (agent: AgentName) => Promise<State> }): Promise<{ to: AgentName | null; passed: Passed[] }> {
  const passed: Passed[] = []
  for (const agent of o.order) {
    if (o.out.has(agent)) continue
    const twin = [...o.ran].some((a) => a !== agent && sameMaker(a, agent, o.maker))
    const why = twin ? 'same-maker' : await o.state(agent)
    if (why === 'ready') return { to: agent, passed }
    passed.push({ agent, why })
  }
  return { to: null, passed }
}
