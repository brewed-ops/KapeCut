import type { UndoNames } from '../../main/undo-list'
import { kapecut } from '../bridge'
import { errorText, toast } from '../dom'
import { menusChanged, provide, type Command } from './commands'
import { takeTurn } from './turn'

type Way = 'undo' | 'redo'

/**
 * Undo and Redo of the film's edits (#91): their items name the edit they would take, and what was taken is said. The
 * list itself is main's (src/main/undo-list.ts), so it is there again after the page reloads itself. In a text field the
 * same items and keys are the text's own (commands.ts). To put an edit on the list, see saveEdit in project-files.ts.
 */
export function wireUndo(o: {
  /** True while an Export runs. */
  paused(): boolean
  /** Runs a job after the Scene moves asked for before it. */
  inTurn(job: () => Promise<unknown>): Promise<unknown>
  /** project.json was written: read it again. Settles once the page shows it. */
  changed(): Promise<unknown>
  /** Says why something did not happen, until the next message. */
  say(text: string): void
}) {
  let names: UndoNames = {}
  kapecut.project.onUndoNames((now) => ((names = now), menusChanged(), drawButtons()))
  // A pointer held down is a drag: it writes from what it began with, so undo waits for it. One that was pressed in another
  // window and only passes over is none.
  let held = false
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const)
    window.addEventListener(type, (e) => void (held = (held || type === 'pointerdown') && type !== 'pointercancel' && e.buttons > 0), true)

  let said = false // the message showing is one of these: the next step that goes well clears it
  const say = (text: string) => ((said = !!text), o.say(text))
  const wait = (verb: string) => `${verb} once the Export is done`
  const command = (way: Way): Command => {
    const [Verb, did] = way === 'undo' ? ['Undo', 'Undid'] : ['Redo', 'Redid']
    const take = async () => {
      if (o.paused()) return say(wait(Verb))
      const taken = await kapecut.project.takeStep(way)
      if (!taken) return
      if ('cannot' in taken) return say(`${taken.name} cannot be undone. ${taken.cannot}. ${Verb} again goes on to the edit before it`)
      await o.changed()
      const who = taken.under ? `"${taken.under}" came after it and` : 'your AI or another app'
      if (taken.kept === 'all') return say(`${Verb} ${taken.name} changed nothing: ${who} changed the same thing since, and that was kept`)
      if (taken.kept === 'some') say(`${did} ${taken.name}, but not all of it: ${who} changed some of it since, and that was kept`)
      else if (said) say('')
      toast(`${did} ${taken.name}`)
    }
    const run = () => {
      if (o.paused()) return say(wait(Verb))
      if (held) return say(`Let go of what you are dragging, then ${way}`)
      takeTurn(() => o.inTurn(() => take().catch((e) => (say(errorText(e)), o.changed()))))
    }
    return {
      run,
      refused: run, // greyed by an Export, which it says; or an edit is still on its way, and main takes it after that
      enabled: () => !o.paused() && !!names[way],
      label: () => {
        if (o.paused()) return `${Verb} (once the Export is done)`
        const next = names[way]
        return !next ? Verb : 'cannot' in next ? `Cannot undo ${next.name}` : `${Verb} ${next.name}`
      },
    }
  }
  const both = { undo: command('undo'), redo: command('redo') }
  provide(both)

  // The same two on the Timeline, for who does not look in a menu. Their names stay, and the title names the edit.
  const buttons = (['undo', 'redo'] as const).map((way) => ({ way, button: document.getElementById(way) as HTMLButtonElement | null }))
  for (const { way, button } of buttons) button?.addEventListener('click', () => both[way].run())
  function drawButtons() {
    for (const { way, button } of buttons) {
      if (!button) continue
      const next = names[way]
      button.disabled = !next
      button.title = `${next ? both[way].label?.() : way === 'undo' ? 'Nothing to undo' : 'Nothing to redo'} (${way === 'undo' ? '' : 'Shift+'}${document.documentElement.dataset.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+Z)`
    }
  }
  drawButtons()
}
