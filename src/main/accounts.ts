import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { accountIn, HOLDS_ACCOUNT, type AccountAgent } from './agents'
import { keptFile } from './recent-projects'

// More than one account of the same AI (ADR 0035). The first is the one the user's own program has: KapeCut leaves it where it is. Each added one has a folder of KapeCut's own,
// which the program is told to keep its things in and signs in to by itself. Kept here: a name and which one is used, nothing of the sign-in.

export const MAX_NAME = 30
type Added = { id: string; agent: AccountAgent; name: string }
/** first: what the user calls the first one. used: the id of an added one, else the first is used. */
type Kept = { first: Partial<Record<AccountAgent, string>>; added: Added[]; used: Partial<Record<AccountAgent, string>> }
/** id: null is the first. */
export type Listed = { agent: AccountAgent; id: string | null; name: string; used: boolean }

const ID = /^[0-9a-f-]{36}$/ // it is the name of a folder that is deleted
const plain = (name: unknown) => (typeof name === 'string' ? name.replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu, ' ').trim().slice(0, MAX_NAME) : '')
const perAgent = (o: unknown, ok: (text: string) => boolean) => Object.fromEntries(HOLDS_ACCOUNT.flatMap((a) => { const v = (o as Record<string, unknown> | undefined)?.[a]; return typeof v === 'string' && ok(v) ? [[a, v]] : [] }))
function from(json: unknown): Kept {
  const { first, added, used } = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  const list = (Array.isArray(added) ? added : []).flatMap((a): Added[] => (a && ID.test(a.id) && HOLDS_ACCOUNT.includes(a.agent) && plain(a.name) ? [{ id: a.id, agent: a.agent, name: plain(a.name) }] : []))
  return { first: perAgent(first, (n) => !!plain(n)), added: list, used: perAgent(used, (id) => list.some((a) => a.id === id)) }
}

/** data: KapeCut's app data. */
export function accounts(data: string) {
  const kept = keptFile(join(data, 'accounts.json'), from)
  const folderOf = (id: string | null) => (id ? join(data, 'accounts', id) : null)
  const apply = (now: Kept) => HOLDS_ACCOUNT.forEach((a) => accountIn(a, folderOf(now.used[a] ?? null)))
  const change = async (to: (now: Kept) => Kept) => apply(await kept.change(to))
  apply(kept.saved())
  const list = (): Listed[] => {
    const now = kept.saved()
    return HOLDS_ACCOUNT.flatMap((agent) => [
      { agent, id: null, name: now.first[agent] ?? 'Account 1', used: !now.used[agent] },
      ...now.added.filter((a) => a.agent === agent).map(({ id, name }) => ({ agent, id, name, used: now.used[agent] === id })),
    ])
  }
  const find = (agent: unknown, id: unknown) => {
    const found = list().find((a) => a.agent === agent && a.id === id)
    if (!found) throw new Error('KapeCut does not have that account any more')
    return found
  }
  return {
    list, find, folderOf,
    /** A folder for one that is about to be signed in to. It is on no list until keep(). */
    fresh() {
      const id = randomUUID()
      mkdirSync(folderOf(id)!, { recursive: true, mode: 0o700 })
      return id
    },
    keep(agent: AccountAgent, id: string) {
      const names = list().filter((a) => a.agent === agent).map((a) => a.name)
      let n = names.length + 1
      while (names.includes(`Account ${n}`)) n++
      return change((now) => ({ ...now, added: [...now.added, { id, agent, name: `Account ${n}` }] }))
    },
    use: (agent: AccountAgent, id: string | null) => change((now) => ({ ...now, used: { ...now.used, [agent]: id ?? undefined } })),
    name(agent: AccountAgent, id: string | null, to: unknown) {
      const name = plain(to)
      if (!name) throw new Error('An account needs a name')
      if (list().some((a) => a.agent === agent && a.id !== id && a.name === name)) throw new Error('Another account has that name')
      return change((now) => (id ? { ...now, added: now.added.map((a) => (a.id === id ? { ...a, name } : a)) } : { ...now, first: { ...now.first, [agent]: name } }))
    },
    /** Off the list, and its folder is gone. Its sign-in is ended by the program itself before this. */
    async drop(id: string) {
      if (!ID.test(id)) throw new Error('Not an account')
      await change((now) => ({ ...now, added: now.added.filter((a) => a.id !== id), used: Object.fromEntries(Object.entries(now.used).filter(([, u]) => u !== id)) }))
      rmSync(folderOf(id)!, { recursive: true, force: true, maxRetries: 10 })
    },
  }
}
export type Accounts = ReturnType<typeof accounts>
