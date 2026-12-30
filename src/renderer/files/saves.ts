import { kapecut, type Saved } from '../bridge'

/**
 * Who hears of a save, in this order whoever began to listen first.
 * replay: ends before anything else, so the window is as it was for the others.
 * crew: sees the film as it was before the save.
 * film: takes the save in.
 */
const TURNS = ['replay', 'crew', 'status', 'code', 'film', 'style'] as const
type Turn = (typeof TURNS)[number]
const heard: { turn: Turn; hear: (saved: Saved) => unknown }[] = []

/** Calls hear with each file saved in the open Project, when it is that one's turn. */
export function onSaved(turn: Turn, hear: (saved: Saved) => unknown) {
  heard.push({ turn, hear })
  heard.sort((a, b) => TURNS.indexOf(a.turn) - TURNS.indexOf(b.turn))
}

kapecut.onFileSaved((saved) => heard.forEach(({ hear }) => hear(saved)))
