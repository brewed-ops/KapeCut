let cancel: (() => void) | undefined
// First, so Escape does nothing else; the pointer is still down, and what it does from here is nothing.
window.addEventListener('keydown', (e) => e.key === 'Escape' && cancel && (e.preventDefault(), e.stopImmediatePropagation(), cancel()), true)

/** What Escape does while a drag goes on: call it as the drag begins, and with nothing once it is over. One at a time. */
export const onEscape = (run?: () => void) => void (cancel = run)
