import { $ } from '../dom'
import { clickAt, commandActs, showActs } from '../menus/act-menu'
import type { CommandId } from '../menus/commands'
import { NO_KEYS } from './press'
import type { Select } from './select-ui'
import { only, type Picked, type Thing } from './selection'

/** What can be done to each kind of picked thing, the way out last. All of it is in the menu bar too. */
const ACTS: Record<Picked['kind'], readonly (CommandId | readonly [CommandId, string])[]> = {
  strip: ['split', 'trim-start', 'trim-end', 'speed', 'hold', 'scene-off', 'free-sound', 'duplicate', 'copy', ['move-earlier', 'Move earlier'], ['move-later', 'Move later'], ['remove', 'Remove']],
  sound: ['split', ['mute-sound', 'Mute'], ['solo-sound', 'Hear it alone'], ['lock-sound', 'Lock'], 'fade-in', 'fade-out', 'add-point', 'free-sound', 'duplicate', 'copy', ['remove', 'Remove']],
  part: [['part-edit', 'Edit'], ['part-point', 'Add or remove a point here'], ['part-back', "Back to the clip's own values"], 'copy', ['remove', 'Remove']],
  over: [['part-edit', 'Edit'], ['part-point', 'Add or remove a point here'], 'duplicate', 'copy', ['remove', 'Remove']],
  join: [['remove', 'Remove']],
  effect: [['nudge-back', 'A Frame earlier'], ['nudge-on', 'A Frame later'], ['remove', 'Remove']],
  several: ['duplicate', 'copy', ['remove', 'Remove']],
}

/**
 * The menu of what is picked: a right click on the thing on the Timeline, which picks it first, and the three dots in the right panel.
 * things: all that lies on the Timeline, what is in front first.
 */
export function wireActs(track: HTMLElement, select: Select, things: () => (Thing & { el: Element })[]) {
  const show = (from: HTMLElement, at?: { x: number; y: number }) => {
    const what = select.what()
    if (what) showActs('What is picked', commandActs(ACTS[what.kind]), from, at)
  }
  track.addEventListener('contextmenu', (e) => {
    const thing = things().find(({ el }) => el.contains(e.target as Element))
    if (!thing) return
    e.preventDefault()
    if (!select.has(thing.kind, thing.at)) thing.kind === 'join' || thing.kind === 'effect' ? select.set(only(thing.kind, thing.at)) : select.click(thing.kind, thing.at, NO_KEYS)
    show(track, clickAt(e))
  })
  // A click with Ctrl is a right click on a Mac: no drag begins with it.
  if (document.documentElement.dataset.platform === 'darwin') track.addEventListener('pointerdown', (e) => e.ctrlKey && e.stopPropagation(), { capture: true })
  const more = $('controls-more')
  more.addEventListener('click', () => show(more))
  const see = () => (more.hidden = !select.what())
  select.watch(see)
  see()
}
