import type { Lost } from '../../main/hand-wins'

// The words for hand edits a save from outside took (#105). The app cannot know whether the user asked their Agent for it,
// so they say what is different and blame nobody.

const WORDS: Record<string, string> = {
  from: 'start', to: 'end', hold: 'held moment', off: 'on or off', join: 'way in',
  fadeIn: 'fades', fadeOut: 'fades', points: 'volume', down: 'volume under a voice', time: 'place',
  amount: 'strength', effects: 'effects', cut: 'cut-out of the speaker',
  x: 'place', y: 'place', w: 'size', h: 'size', color: 'colour', text: 'words', ease: 'easing', turn: 'turn', opacity: 'opacity',
}
/** A setting this list does not have is said by its own name, so a new one needs no line here. */
const wordOf = (kind: Lost['kind'], key: string) => (kind === 'sound' && key === 'start' ? 'place' : Object.hasOwn(WORDS, key) ? WORDS[key] : key.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`))
/** What is said of the whole film, by its key. */
const FILM: Record<string, string> = { name: 'the name of the film', platforms: 'where you post it', soundFollows: 'Sound follows', captions: 'the captions' }
const DONE = { dropped: 'taken out', back: 'in the film again', moved: 'its place in the order' }

/** One line for each Strip, sound, marker or Part. */
export function lostLines(lost: Lost[]) {
  const all = new Map<string, Set<string>>()
  for (const { kind, name, in: scene, what, gone } of lost) {
    const thing = kind === 'film' ? (FILM[name] ?? name) : scene ? `${name} in ${scene}` : name || (kind === 'over' ? 'a thing over the film' : `a ${kind}`)
    const words = all.get(thing) ?? all.set(thing, new Set()).get(thing)!
    for (const w of typeof what === 'string' ? [DONE[what]] : what.map((k) => (kind === 'film' && k === name ? 'changed' : wordOf(kind, k)))) words.add(w)
    if (gone) words.add('its file is gone')
  }
  return [...all].map(([thing, words]) => `${thing} (${[...words].join(', ')})`)
}
