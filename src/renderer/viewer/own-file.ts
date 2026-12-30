/**
 * A file that KapeCut writes for the user and reads again when it was saved, both at once at times. What is read while a write is on its way, or began
 * meanwhile, may be older than what the page shows: `read` says so, and once the last write is done `again` has the file read anew.
 */
export function createOwnFile(again: () => void) {
  let writes = 0 // on their way
  let begun = 0 // all there ever were
  let behind = false
  const catchUp = () => {
    if (writes || !behind) return
    behind = false
    again()
  }
  return {
    /** old: what the page has is newer. */
    async read<T>(job: () => Promise<T>): Promise<{ got: T; old: boolean }> {
      const [writing, before] = [writes, begun]
      const got = await job()
      const old = !!writing || begun !== before
      if (old) ((behind = true), catchUp())
      return { got, old }
    },
    /** job: resolves to true when the file may hold something else than the page now. It does after one that failed. */
    async write(job: () => Promise<boolean>): Promise<void> {
      begun++
      writes++
      try {
        if (await job()) behind = true
      } catch (e) {
        behind = true
        throw e
      } finally {
        writes--
        catchUp()
      }
    },
  }
}
