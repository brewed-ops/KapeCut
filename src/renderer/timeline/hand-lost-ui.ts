import { kapecut } from '../bridge'
import { $, errorText, toast } from '../dom'
import { takeTurn } from '../menus/turn'
import { lostLines } from './hand-lost'

const SHOWN = 3 // things named in the line; the rest are in its tooltip

/** The line over the Lanes when a save from outside changed or dropped something the user set by hand (#105): one line however
 *  much it was, there until it is answered or an undo makes it untrue. */
export function wireHandLost(o: {
  /** Runs a job after the Scene moves asked for before it. */
  inTurn(job: () => Promise<unknown>): Promise<unknown>
  /** project.json and edits.json were written: read them again. Settles once the page shows them. */
  changed(): Promise<unknown>
  say(text: string): void
}) {
  const [bar, text, back, keep] = ['hand-lost', 'hand-lost-text', 'hand-lost-back', 'hand-lost-keep'].map($)
  kapecut.project.onLostEdits((lost) => {
    const lines = lostLines(lost)
    const more = lines.length - SHOWN
    // Filled before it shows and emptied when it goes, inside a live region: read out once each time.
    text.textContent = lines.length ? `Not as you set it by hand any more. If you asked for that, keep it: ${lines.slice(0, SHOWN).join(', ')}${more > 0 ? ` and ${more} more` : ''}` : ''
    // What to do comes first, as a small window cuts the list short.
    text.title = lines.join('\n')
    back.hidden = lost.every((l) => l.gone)
    bar.hidden = !lines.length
  })
  const answer = (job: () => Promise<unknown>) => () => takeTurn(() => o.inTurn(() => job().catch((e) => (o.say(errorText(e)), o.changed()))))
  back.onclick = answer(async () => {
    await kapecut.project.putBack()
    await o.changed()
    toast('Your changes are back')
  })
  keep.onclick = answer(() => kapecut.project.keepOutside())
}
