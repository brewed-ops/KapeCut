import type { FilmNow } from '../crew/changes'
import { asHistory, drawsOf, storyOf, withFilm, type By, type History, type Story } from './story'

type Wiring = {
  /** This page has the film's first Scene, just made: all of its making is seen. */
  begun: boolean
  /** The film as it is now; null while a Scene of it does not open. */
  film(): FilmNow | null
  /** The text of a Scene's page as it is on the disk. */
  page(file: string): Promise<string>
  read(): Promise<unknown>
  write(history: History): Promise<void>
}

/**
 * Keeps how the film is made (ADR 0026), a save at a time. Nothing waits for it, and nothing but a Replay build reads it: one that cannot be
 * read or written is as good as none. A film that is only looked at has none written into its folder.
 */
export function wireHistory({ begun, film, page, read, write }: Wiring) {
  let history: History | null = null
  let by: By | null = null
  let opened = false
  let kept: History | null = null // what the file has, or is being given
  let line: Promise<unknown> = read().then((json) => (history = kept = asHistory(json)), () => {})
  const keep = async () => {
    if (!history?.saves.length || history === kept) return
    kept = history
    await write(history).catch((e) => console.error('[kapecut] How the film was made could not be kept:', e))
  }
  return {
    /** Who made the change that is being taken in; without a word it is the user's own. */
    is: (who: By) => void (by = who),
    /** The film is as it is after a change. */
    saw() {
      const now = film()
      const who = by ?? (opened ? 'hand' : 'ai') // what changed while KapeCut was closed was not seen: nothing is said of who did it
      by = null
      if (!now) return
      opened = true
      const at = Date.now()
      const files = [...new Set(now.strips.map((s) => s.file))]
      const pages = Promise.all(files.map(async (file) => [file, await page(file)] as const)).then((all) => drawsOf(new Map(all)), () => undefined)
      line = line.then(async () => {
        history = withFilm(history, now, who, at, begun, await pages)
        await keep()
      })
    },
    story(): Story | null {
      const now = history && film()
      return now ? storyOf(history, now) : null
    },
  }
}
