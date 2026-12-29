let landed = 0 // how many of them are done
let line: Promise<unknown> | undefined // the undos on their way and what was asked for after them, in the order asked

/** Puts a job at the end of the line: an undo or a redo, done once the page shows the film without that edit. */
export function takeTurn(job: () => unknown) {
  const me: Promise<unknown> = (line ?? Promise.resolve())
    .then(job)
    .catch((e) => console.error('[kapecut] An edit failed:', e))
    .finally(() => void (landed++, line === me && (line = undefined)))
  line = me
}

/**
 * Runs an edit now, or after the undos still on their way (#96). Until the page has read project.json again it works from
 * the film as it was before the undo, and main refuses an edit made from that. Whatever a key or a click changes goes
 * through here, and must look at the lists inside `edit`, not before; menu commands marked
 * `edits` do already (commands.ts).
 */
export const inTurn = (edit: () => unknown) => void (line ? takeTurn(edit) : edit())

/** Call it as a drag begins. What it returns says who changed the film since: an undo that was on its way then, else the Agent. */
export function whoSince() {
  const was = landed
  return () => (landed === was ? 'Your Agent' : 'Undo')
}
