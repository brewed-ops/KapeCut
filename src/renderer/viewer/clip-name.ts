import { fileOf, type SceneEntry } from './strips'

let words = new Map<string, string>()
/** What the plan of the film says of each of its files. True when a name changed by it. */
export function nameClips(plan: readonly { file: string | null; says: string }[]) {
  const next = new Map(plan.flatMap((s) => (s.file && s.says ? [[s.file, s.says] as const] : [])))
  const same = next.size === words.size && [...next].every(([file, says]) => words.get(file) === says)
  words = next
  return !same
}
/** A clip's name on screen: the plan's words for it, else its file's name without the folder and the ending. The file itself is for a tip. */
export function clipName(clip: SceneEntry | string) {
  const file = typeof clip === 'string' ? clip : fileOf(clip)
  return words.get(file) ?? (file.slice(file.lastIndexOf('/') + 1).replace(/(.)\.[^.]+$/, '$1'))
}
