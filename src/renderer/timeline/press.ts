/** px: a press that moves less is a click. */
export const NEAR = 4
/** A press with none of the keys that add to what is picked. */
export const NO_KEYS = { shiftKey: false, ctrlKey: false, metaKey: false }

const drags: (() => void)[] = []
// First, so Escape does nothing else; the pointer is still down, and what it does from here is nothing.
window.addEventListener('keydown', (e) => e.key === 'Escape' && drags.length && (e.preventDefault(), e.stopImmediatePropagation(), drags.at(-1)!()), true)

/** What Escape does while a drag goes on: call it as the drag begins, and what it returns once that is over. Of two, the one that began last has the key. */
export function onEscape(cancel: () => void) {
  drags.push(cancel)
  return () => void (drags.includes(cancel) && drags.splice(drags.indexOf(cancel), 1))
}
