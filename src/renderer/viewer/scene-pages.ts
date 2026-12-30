/** What the pages need of the transport: it holds the playhead, and stands still while they load. */
type Playhead = { readonly time: number; readonly reloading: boolean; reload(open: (t: number) => Promise<{ total: number }>): Promise<void> }

type Options = {
  tr: () => Playhead
  /** Draws the film at Project time t; a promise while a picture is on its way. */
  draw: (t: number) => unknown
  /** Takes in all files that were saved since it last did. Says itself what went wrong. */
  take: (files: string[]) => Promise<void>
}

/**
 * The pages of the film's Scenes: in which order they load and draw, and whether the picture is there. One thing at a time holds the pages; what asks for
 * them meanwhile waits for its turn. No DOM in here.
 */
export function createScenePages({ tr, draw, take }: Options) {
  let queue: Promise<unknown> = Promise.resolve()
  let loaded: Promise<unknown> = Promise.resolve() // the last load, with the Frame it ends with
  let drawing: Promise<unknown> = Promise.resolve() // the last picture asked for, there or not
  const saved = new Set<string>()
  let taking: Promise<unknown> = queue // the turn those are taken in

  const pages = {
    /** Pages are being replaced, so nothing can be asked of them. */
    get loading() {
      return tr().reloading
    },
    /** Resolves once no page loads and the picture last asked for is there, or its Scene threw. Also to be asked within a turn. */
    async there() {
      do await loaded.then(() => drawing)
      while (pages.loading) // another save came right after
    },
    /** Does the job once all that was asked for before is done, however that ended. No page is replaced meanwhile. */
    turn<T>(job: () => T | Promise<T>): Promise<T> {
      const mine = queue.catch(() => {}).then(job)
      queue = mine
      return mine
    },
    /** This file was saved. All that are saved before their turn comes are taken in at once. */
    changed(file: string): Promise<unknown> {
      if (!saved.size) taking = pages.turn(() => {
        const files = [...saved]
        saved.clear()
        return take(files)
      })
      saved.add(file)
      return taking
    },
    /** Nothing waits for its turn any more. */
    async settled() {
      for (let was; was !== queue; ) await (was = queue).catch(() => {})
    },
    /** Within a turn: replaces pages by `open`, which gives the film's new length, then draws the Frame at the playhead. */
    load(open: (t: number) => Promise<{ total: number }>) {
      const mine = tr().reload(open)
      loaded = mine.catch(() => {})
      return mine
    },
    /** Draws Project time t. */
    show(t: number): unknown {
      const later = draw(t)
      if (later) drawing = Promise.resolve(later).catch(() => {})
      return later
    },
    /** Draws the Frame on the Stage anew, unless a load is about to. What a Scene threw is told where it is drawn. */
    async again() {
      if (pages.loading) return
      try {
        await pages.show(tr().time)
      } catch {}
    },
  }
  return pages
}
