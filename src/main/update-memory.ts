import { newer } from '../renderer/whats-new/changelog'
import { readNow, writeAtomic } from './owned-writes'

/** What KapeCut remembers about its versions, in updates.json in app data. used: the last one that ran here. later: the one the user said Later to, and when.
 *  trying: the one a Mac was about to put in KapeCut's place. */
type Memory = { used?: string; later?: { version: string; at: number }; trying?: string }

const DAY = 24 * 60 * 60_000
const isVersion = (v: unknown): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v)

/**
 * now: the version that runs. knownUser: KapeCut was used here before (its Guide was seen), so a missing file means a version from before there was one, and not
 * a first install. A file that cannot be read or written only costs a repeated or a missed message, so nothing here throws.
 */
export function updateMemory(file: string, now: string, knownUser: boolean, time = Date.now) {
  let memory: Memory = {}
  let had = false
  try {
    const text = readNow(file)
    const m = JSON.parse(text ?? 'null')
    had = isVersion(m?.used)
    memory = {
      ...(had && { used: m.used }),
      ...(isVersion(m?.later?.version) && Number.isFinite(m.later.at) && { later: { version: m.later.version, at: m.later.at } }),
      ...(isVersion(m?.trying) && { trying: m.trying }),
    }
  } catch (e) {
    console.error('[kapecut] updates.json could not be read:', e)
  }
  let last: Promise<unknown> = Promise.resolve()
  const save = (change: Memory) => {
    memory = { ...memory, ...change }
    const text = JSON.stringify(memory)
    return (last = last.then(() => writeAtomic(file, text)).catch((e) => console.error('[kapecut] updates.json could not be saved:', e)))
  }

  // Decided once, at launch: Later is quiet until the next launch after a day.
  const { later } = memory
  let quiet = later && Math.abs(time() - later.at) < DAY ? later.version : undefined
  let news = had ? (newer(now, memory.used!) ? { since: memory.used! } : null) : knownUser ? { since: null } : null
  const failed = memory.trying && memory.trying !== now ? memory.trying : undefined
  if (memory.trying || (!news && memory.used !== now)) void save({ trying: undefined, ...(!news && { used: now }) })

  return {
    /** The versions to show by itself after an update: those after `since`, or with null only the one in use. null: nothing. */
    news: () => news,
    /** They were shown. */
    seen: () => ((news = null), save({ used: now })),
    isQuiet: (version: string) => quiet === version,
    later: (version: string) => ((quiet = version), save({ later: { version, at: time() } })),
    /** The user wants it after all. */
    wanted: () => void (quiet = undefined),
    /** The version a Mac could not put in KapeCut's place at the last try. */
    failed,
    trying: (version: string | undefined) => save({ trying: version }),
  }
}
export type UpdateMemory = ReturnType<typeof updateMemory>
