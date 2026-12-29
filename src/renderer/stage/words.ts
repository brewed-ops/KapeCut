import { VALUES } from '../viewer/edits'

const MAX = 500 // characters, as VALUES has it
/** Typed or pasted text as a Part may have it: a tab is a space, any other sign it may not have goes. */
export const plainWords = (text: string) => {
  const words = text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').slice(0, MAX)
  return VALUES.get('text')![0](words) ? words : [...words].filter((c) => VALUES.get('text')![0](c)).join('')
}

/**
 * A field for the words of a Part, on the Stage or in the Motion panel (#103): the picture has them as they are typed. Enter
 * or leaving the field keeps them, as one step for Undo; Escape puts back what was there; Shift+Enter is a new line.
 */
export function wireWords(field: HTMLTextAreaElement, o: { show(words: string): void; keep(words: string): void; drop(): void; done?(): void }) {
  field.maxLength = MAX
  let was: string | undefined // what it held before the first letter; undefined while nothing was typed
  let had = field.value
  const keep = () => {
    const typed = was !== undefined && field.value !== was
    if (typed) o.keep(plainWords(field.value))
    else if (was !== undefined) o.drop()
    was = undefined
    had = field.value
  }
  const drop = () => {
    if (was !== undefined) (field.value = had = was), o.drop()
    was = undefined
  }
  field.addEventListener('input', () => {
    was ??= had
    o.show(plainWords(field.value))
  })
  // The window losing the focus is no end to it: only leaving the field is.
  field.addEventListener('blur', () => document.hasFocus() && (keep(), o.done?.()))
  field.addEventListener('keydown', (e) => {
    if (e.isComposing || (e.key !== 'Escape' && (e.key !== 'Enter' || e.shiftKey))) return
    e.preventDefault()
    e.stopPropagation() // Escape lets go of nothing else
    if (e.key === 'Escape') drop()
    else keep()
    o.done?.()
  })
  return {
    /** Its words are these now, unless some are being typed. */
    set(words: string) {
      if (was !== undefined) return
      if (field.value !== words) field.value = words
      had = words
    },
    keep,
    drop,
  }
}
