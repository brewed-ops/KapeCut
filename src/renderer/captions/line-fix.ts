import type { LineFix } from './captions'

// What the user changes of which words stand together (ADR 0031): project.json's captions.lines, by sound file. The words of a line are hand edits like those of any Part.

/** Where a line is said: the sound file, its first word there, and all that is heard of it (captionLines). */
export type Of = { voice: string; first: number; starts: number[] }
type Lines = Record<string, LineFix>

const fixed = (lines: Lines, voice: string, how: (fix: Required<LineFix>) => LineFix): Lines => {
  const { breaks = {}, gone = [] } = lines[voice] ?? {}
  return { ...lines, [voice]: how({ breaks, gone }) }
}
/** A line begins at its word `at` too. */
export const splitAt = (lines: Lines, of: Of, at: number) => fixed(lines, of.voice, (f) => ({ ...f, breaks: { ...f.breaks, [of.starts[at]]: true } }))
/** `next` goes on where `of` ends. Only two of one sound do. */
export const joined = (lines: Lines, of: Of, next: Of) => (of.voice === next.voice ? fixed(lines, of.voice, (f) => ({ ...f, breaks: { ...f.breaks, [next.first]: false } })) : null)
export const dropped = (lines: Lines, of: Of) => fixed(lines, of.voice, (f) => ({ ...f, gone: [...new Set([...f.gone, of.first])] }))

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean)
/** Where a split goes: before the word the caret is at, else in the middle. Undefined for a line of one word. was: how many words were heard, as the text may have more or fewer. */
export function splitPlace(text: string, caret: number | null, was: number) {
  const words = wordsOf(text)
  if (words.length < 2 || was < 2) return
  const before = caret === null ? 0 : wordsOf(text.slice(0, caret)).length
  const at = before > 0 && before < words.length ? before : Math.ceil(words.length / 2)
  return { texts: [words.slice(0, at).join(' '), words.slice(at).join(' ')] as const, at: words.length === was ? at : Math.min(was - 1, Math.max(1, Math.round((at / words.length) * was))) }
}
