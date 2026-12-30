/** 'waits': an Export was clicked and waits for its turn, or a Template is being saved, from pages of its own. 'draws': the Export has the film's pages, checks and save dialog included. */
export type Exporting = 'waits' | 'draws' | undefined
/** What goes on around the Stage of an open film. */
export type OnStage = {
  /** A Replay build. covers: its pictures are over the film. */
  replay: { running(): boolean; covers(): boolean }
  playing(): boolean
  /** The Stage shows a moment that a drag asks for, not the playhead's. */
  peeking(): boolean
  /** Pages are being replaced. */
  loading(): boolean
  /** The AI's film is being checked, on the same graphics card. */
  checking(): boolean
}

/** Who has the Stage: whoever wants something of it asks here, and combines nothing. film: only asked by what needs an open one, so not by `work` and `give`. */
export function stageUse(exporting: () => Exporting, film: () => OnStage) {
  const may = {
    /** The user may change the film, play and step it, or open another Project. */
    work: () => !exporting(),
    /** The film's pages may be drawn on: for the Stage, or for a copy. */
    draw: () => exporting() !== 'draws' && !film().replay.covers(),
    /** The pages may get other hand edits and captions. Not in the middle of an Export; a Replay build draws none of them. */
    give: () => exporting() !== 'draws',
    /** The playhead may be moved, or the film played, by itself. Whether the user is at work is for the caller to know. */
    lead: () => may.work() && !film().playing() && !film().replay.running(),
    /** The Stage stands still on the playhead's Frame, so something may be laid over it or tried on its page. */
    lend: () => may.lead() && !film().peeking(),
    /** The graphics card is free for the film to be drawn ahead (ADR 0025). */
    drawAhead: () => may.work() && !film().loading() && !film().checking(),
  }
  return may
}
