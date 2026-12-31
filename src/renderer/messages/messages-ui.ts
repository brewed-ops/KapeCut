import { $ } from '../dom'
import { createMessages } from './messages'

// The one line over the foot of the window, whatever tab is in front: nothing moves for it. Styles: messages.css.

const line = $('files-status')
const messages = createMessages((text) => {
  line.textContent = text
  line.classList.toggle('long', text.length > 400) // it may need a scroll, so it takes the pointer
}, () => performance.now())
for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, messages.touched, true)
$('message-close').addEventListener('click', messages.close)

/** A teller for whoever has something to say: messages.ts. */
export const { teller } = messages
export type { Say } from './messages'
