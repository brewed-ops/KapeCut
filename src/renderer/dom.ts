/** An element index.html must have; a missing one is a bug in the page, so it throws. */
export const $ = (id: string) => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`#${id} missing from index.html`)
  return el
}

/** Says something else in an element that holds only text, as many times a second as the film plays. In place: another text node has the page's :has() rules
 *  looked at anew for every element, 20 ms a Frame in a film of 120 Scenes. */
export function write(el: Element, text: string) {
  const [first, last] = [el.firstChild, el.lastChild]
  if (!text || !first || first !== last || first.nodeType !== 3) el.textContent = text
  else if ((first as Text).data !== text) (first as Text).data = text
}

/** How long a passing message (the toast, Copied, a Note's news) stays. */
export const HOLD = 2000

let toastTimer: ReturnType<typeof setTimeout> | undefined
/** Shows the app's one toast (a check and text) for a moment; a second call restarts it. */
export function toast(text: string) {
  $('toast-text').textContent = text
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), HOLD)
}

// A throw in main reaches the page as "Error invoking remote method 'x': Error: <message>"; the user needs the message.
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

/** A confirm modal while main works on its answer: its buttons are off and it cannot close, so the answer lands in it. */
export function lockConfirm(dialog: HTMLDialogElement, on: boolean) {
  for (const b of dialog.querySelectorAll('button')) b.disabled = on
  dialog.setAttribute('closedby', on ? 'none' : 'any')
}
