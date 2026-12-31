import type { MessageBoxOptions } from 'electron'
import { endAll } from './agent-run'
import { itsEnv, launchLine, type ProgramName } from './agents'
import { run, STATUS, type Env } from './connect'
import { findProgram } from './setup-checks'
import { HOST } from './terminal'

// Whose account an AI uses (ADR 0035). What is read here goes into a window of the system and nowhere else: not to the page, which a Scene shares, and not into a log or a file.

/** who: its address. plan: only when it is one of PLANS. key: no account, but a key or a service somebody set up. late: it did not answer in time. All empty: the program does not say. */
export type Account = { who?: string; plan?: string; key?: true; late?: true }

const PLANS = ['free', 'go', 'plus', 'pro', 'max', 'ultra', 'team', 'business', 'enterprise', 'edu']
const obj = (o: unknown) => (o && typeof o === 'object' ? (o as Record<string, unknown>) : {})
const account = (who: unknown, plan: unknown): Account => ({
  ...(typeof who === 'string' && /^\S{1,200}$/.test(who) && { who }),
  ...(PLANS.includes(plan as string) && { plan: `${(plan as string)[0].toUpperCase()}${(plan as string).slice(1)}` }),
})

/** From `claude auth status`. */
export function claudeSays(out: string): Account {
  try {
    const { loggedIn, authMethod, email, subscriptionType } = obj(JSON.parse(out))
    if (loggedIn !== true) return {}
    return authMethod === 'claude.ai' ? account(email, subscriptionType) : typeof authMethod === 'string' ? { key: true } : {}
  } catch {
    return {}
  }
}
/** From Codex's answer to `account/read`. */
export function codexSays(result: unknown): Account {
  const { type, email, planType } = obj(obj(result).account)
  return type === 'chatgpt' ? account(email, planType) : typeof type === 'string' ? { key: true } : {}
}

/** Asks the program itself. Changes nothing. Never rejects. folder: of which account, the one in use when not given. */
export async function accountOf(agent: ProgramName, env: Env = process.env, folder?: string | null, patience = 15_000): Promise<Account> {
  const program = agent === 'agy' ? null : findProgram(agent, env) // Google's has no word for it
  if (!program) return {}
  const claude = agent === 'claude'
  let found: Account = {}
  let rest = ''
  // `codex login status` names no account. Its app server does, one line of JSON for each message: https://learn.chatgpt.com/docs/app-server
  const send = (message: object) => asked.child()?.stdin?.write(`${JSON.stringify(message)}\n`)
  const hear = (text: string) => {
    const lines = (rest + text).split('\n')
    rest = lines.pop()!
    for (const line of lines) {
      let said: Record<string, unknown> = {}
      try {
        said = obj(JSON.parse(line))
      } catch {} // a word on stderr
      if (said.id === 0) send({ method: 'initialized' }), send({ method: 'account/read', id: 1, params: { refreshToken: false } })
      if (said.id === 1) (found = codexSays(said.result)), void endAll(asked.child())
    }
  }
  const asked = run(launchLine(program, claude ? STATUS.claude : ['app-server'], HOST, env), itsEnv(agent, env, folder), claude ? 'ignore' : 'pipe', claude ? undefined : hear)
  if (!claude) send({ method: 'initialize', id: 0, params: { clientInfo: { name: 'kapecut', title: 'KapeCut', version: '1' } } })
  const late = setTimeout(() => void endAll(asked.child()), patience)
  const { out } = await asked.ended
  clearTimeout(late)
  return claude ? claudeSays(out) : found
}

/** What the window says. */
export function accountsBox(all: { name: string; account: Account }[]): MessageBoxOptions {
  const says = ({ name, account: { who, plan, key, late } }: (typeof all)[number]) =>
    `${name}: ${late ? 'could not be checked, as it did not answer in time' : key ? 'no account, but a key or a service that was set up on this computer' : [who, plan && `${plan} plan`].filter(Boolean).join(', ') || 'signed in, but its program does not say with which account'}`
  return {
    type: 'info',
    message: all.length ? 'Whose accounts these are' : 'No AI is signed in',
    detail: all.map(says).join('\n'),
    buttons: ['Close'],
    noLink: true,
  }
}
