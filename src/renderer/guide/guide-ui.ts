import { kapecut } from '../bridge'
import { $ } from '../dom'
import { provide } from '../menus/commands'

/**
 * The Guide, Crew > Guide (#27). Called once Setup has passed: with seen false (the first launch) the
 * panel opens by itself and main keeps it seen, so it never opens by itself again.
 */
export function wireGuide(seen: boolean) {
  const panel = $('guide-panel') as HTMLDialogElement
  const open = () => {
    panel.showModal()
    panel.focus() // the panel, not the first control: no focus ring on Close
  }
  provide({ guide: { run: open } })
  $('guide-close').addEventListener('click', () => panel.close())
  // Keys in the panel are not the transport's or the Notes' (Space, N), as in Settings.
  panel.addEventListener('keydown', (e) => panel.open && e.stopPropagation()) // not while it fades out, still holding the focus
  // Step 1 says to drop a folder on the window: the drop goes through, and the Guide steps aside to show it.
  window.addEventListener('drop', (e) => e.dataTransfer?.files.length && panel.open && panel.close(), true)
  const first = () => {
    if (!panel.open) open() // the user may have opened it by hand while Setup showed
    // shortcut: a failed write opens it again next launch, which is the safe side.
    kapecut.settings.markGuideSeen().catch((e) => console.error('[kapecut] Guide seen could not be saved:', e))
  }
  // Setup can pass and still show (an outdated skill, All set): the first open waits for it to close, not over it.
  const setup = $('setup')
  if (!seen && setup.hidden) first()
  else if (!seen) {
    const watch = new MutationObserver(() => setup.hidden && (watch.disconnect(), first()))
    watch.observe(setup, { attributes: true, attributeFilter: ['hidden'] })
  }
}
