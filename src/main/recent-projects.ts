import { readNow, writeAtomic } from './owned-writes'

/** The recent Projects in `file`, a JSON list of folders, newest first. */
export function recentProjects(file: string) {
  /** Throws when another program holds the file: a change made from an empty list would lose all that is in it. */
  const read = (): string[] => {
    const text = readNow(file)
    try {
      const list: unknown = JSON.parse(text ?? '[]')
      return Array.isArray(list) ? list.filter((d) => typeof d === 'string') : []
    } catch {
      return [] // not JSON: nothing in it can be used
    }
  }
  /** As saved, folders that are gone included: a drive plugged back in brings them back. */
  const saved = (): string[] => {
    try {
      return read()
    } catch {
      return [] // start without recents
    }
  }
  let last: Promise<unknown> = Promise.resolve()
  return {
    saved,
    /** Changes go in turn, each made from the list the one before wrote. Resolves to the new list. */
    change(to: (list: string[]) => string[]): Promise<string[]> {
      const write = last.then(async () => {
        const list = to(read())
        await writeAtomic(file, JSON.stringify(list))
        return list
      })
      last = write.catch(() => {}) // a failed write never blocks the next
      return write
    },
  }
}

/** The recent Projects list after opening dir: dir first, no duplicates, at most 8. */
export const addRecent = (list: string[], dir: string) => [dir, ...list.filter((d) => d !== dir)].slice(0, 8)

/** The list without dir. Only a Project already on it: the page names which, it never names a path to act on. */
export function removeRecent(list: string[], dir: unknown) {
  if (typeof dir !== 'string' || !list.includes(dir)) throw new Error(`${dir} is not a recent Project`)
  return list.filter((d) => d !== dir)
}
