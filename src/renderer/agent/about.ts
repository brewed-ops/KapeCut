import type { Picked } from '../timeline/selection'

// What an ask is about: the thing that is picked, else the whole film. The box says it in two words, and the AI gets the place.

/** The lists the places are in. parts: the names of the Parts that can be edited; lanes: the Lane of each. */
type Film = { scenes: readonly unknown[]; audio: readonly { file: string }[]; effects?: readonly { kind: string }[]; parts: readonly string[]; lanes: readonly (string | undefined)[] }
/** picked: for the AI. whole: nothing is picked. ideas: what is often asked of such a thing. */
export type About = { label: string; whole?: true; picked?: string; ideas: readonly string[] }

export const WHOLE: About = { label: 'The whole film', whole: true, ideas: ['Make it shorter', 'Warmer colours', 'Bigger words'] }
const fileOf = (entry: unknown) => (typeof entry === 'string' ? entry : ((entry as { file?: string } | undefined)?.file ?? ''))

export function aboutOf(what: Picked | undefined, film: Film): About {
  if (!what) return WHOLE
  if (what.kind === 'several') return { label: 'All you picked', ideas: [] }
  const { kind, places } = what
  const many = places.length > 1
  const said = (one: (at: number) => string) => places.map(one).join(', ')
  const clip = (at: number) => `clip ${at + 1} of the film (${fileOf(film.scenes[at])})`
  if (kind === 'strip') return { label: many ? 'These clips' : 'This clip', picked: said(clip), ideas: many ? ['Make them alike', 'Make them shorter'] : ['Make it warmer', 'Slow it down', 'Zoom in slowly'] }
  if (kind === 'sound') return { label: many ? 'These sounds' : 'This sound', picked: said((at) => `sound ${at + 1} of \`audio\` (${film.audio[at]?.file})`), ideas: ['Quieter', 'Fade it out'] }
  if (kind === 'join') return { picked: `the join into ${clip(places[0])}`, ideas: ['Make it softer', 'Make it quicker'], label: 'This transition' }
  if (kind === 'effect') return { label: 'This effect', picked: said((at) => `effect ${at + 1} of \`effects\` (${film.effects?.[at]?.kind})`), ideas: ['Make it weaker', 'Make it stronger'] }
  const words = places.every((at) => film.lanes[at] === 'type')
  return { label: words ? 'These words' : many ? 'These parts' : 'This part', picked: said((at) => `Part "${film.parts[at]}"`), ideas: words ? ['Make them bigger', 'Say it shorter', 'Another colour'] : ['Make it bigger', 'Move it up'] }
}
