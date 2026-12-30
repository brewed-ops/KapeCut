import { $ } from '../dom'

// The header's message line, the button that shows a finished film in its folder, and the Export button beside them.

const button = () => $('export') as HTMLButtonElement
let held = false
/** Off for a moment, a button loses the focus: it comes back with it, so Cancel is there for the keyboard (#122). */
export function exportOff(off: boolean) {
  if (off) held ||= document.activeElement === button()
  button().disabled = off
  if (off) return
  if (held && document.activeElement === document.body) button().focus()
  held = false
}

let said = 0
/** Says it in the header, in place of what stood there. file: a film that is done, whole path. What comes back takes the text off again, unless something else was said since. */
export function sayInHeader(text: string, { file, failed = false }: { file?: string; failed?: boolean } = {}) {
  const mine = ++said
  const [line, show] = [$('export-status'), $('export-show')]
  line.textContent = text
  line.title = file ?? ''
  line.classList.toggle('done', !!file) // the one status in amber
  line.classList.toggle('eyebrow', !file) // a sentence with a name in it, not a small label
  line.classList.toggle('failed', failed)
  if (file) show.setAttribute('aria-description', file)
  if (!file && document.activeElement === show) {
    // It goes away with the focus on it: Export has it next, once it is on again.
    show.blur()
    if (button().disabled) held = true
    else button().focus()
  }
  show.hidden = !file
  return () => void (mine === said && sayInHeader(''))
}
