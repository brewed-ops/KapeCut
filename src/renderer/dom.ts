/** An element index.html must have; a missing one is a bug in the page, so it throws. */
export const $ = (id: string) => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`#${id} missing from index.html`)
  return el
}

// What is written for each Frame while the film plays goes through these two. The styles ask in many places what is in an element (:has), so an element that
// comes, goes or gets an attribute, be it the same again, has the browser look at the whole window anew: thousands of elements, several times a Frame (#156).
/** The words of an element that holds nothing else. Nothing is done when it has them; else its text changes and no node is made. */
export function write(el: Element, text: string) {
  const has = el.firstChild
  if (has instanceof Text && has === el.lastChild && text) has.data === text || (has.data = text)
  else if (el.textContent !== text) el.textContent = text
}
export const hide = (el: HTMLElement, on: boolean) => void (el.hidden === on || (el.hidden = on))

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
