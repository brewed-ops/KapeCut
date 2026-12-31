import { fileOf, type SceneEntry } from './strips'

let words = new Map<string, string>()
/** What the plan of the film says of each of its files. True when a name changed by it. */
export function nameClips(plan: readonly { file: string | null; says: string }[]) {
  const next = new Map(plan.flatMap((s) => (s.file && s.says ? [[s.file, s.says] as const] : [])))
  const same = next.size === words.size && [...next].every(([file, says]) => words.get(file) === says)
  words = next
  return !same
}
// The pages KapeCut writes for the clip of `talk.html` when its speaker is cut out, and when the background is put back (ADR 0033).
const TWIN = /\.(cut-out|with-background)(-\d+)?(?=\.html$)/
/** What such a page is called, without its number and ending. */
export const twinName = (page: string, cut: boolean) => `${firstPage(page).replace(/\.html?$/i, '')}.${cut ? 'cut-out' : 'with-background'}`
/** The page the clip had before, whose name it keeps. Any other page is its own. */
export const firstPage = (page: string) => page.replace(TWIN, '')
/** Whether the film shows this page's clip already, with or without its background. */
export const isTwin = (page: string, film: readonly string[]) => film.some((f) => f !== page && firstPage(f) === firstPage(page))

/** A clip's name on screen: the plan's words for it, else its file's name without the folder and the ending. The file itself is for a tip. */
export function clipName(clip: SceneEntry | string) {
  const file = firstPage(typeof clip === 'string' ? clip : fileOf(clip))
  return words.get(file) ?? (file.slice(file.lastIndexOf('/') + 1).replace(/(.)\.[^.]+$/, '$1'))
}
