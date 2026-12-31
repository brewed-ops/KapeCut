import { expect, test } from 'vitest'
import { aboutOf } from './about'

const film = { scenes: ['pour.html', { file: 'cup.html' }], audio: [{ file: 'slow.mp3', start: 0 }], effects: [{ kind: 'grain' }], parts: ['pour title', 'cup steam', 'over name'], lanes: ['type', 'scenes', 'type'] }

test('nothing picked: the whole film, and the AI is told of no thing', () => {
  expect(aboutOf(undefined, film)).toMatchObject({ label: 'The whole film', whole: true })
  expect(aboutOf(undefined, film).picked).toBeUndefined()
})
test('what is picked is named for the user in two words, and for the AI by its file and place', () => {
  expect(aboutOf({ kind: 'strip', places: [1] }, film)).toMatchObject({ label: 'This clip', picked: 'clip 2 of the film (cup.html)' })
  expect(aboutOf({ kind: 'strip', places: [0, 1] }, film)).toMatchObject({ label: 'These clips', picked: 'clip 1 of the film (pour.html), clip 2 of the film (cup.html)' })
  expect(aboutOf({ kind: 'part', places: [0] }, film)).toMatchObject({ label: 'These words', picked: 'Part "pour title"' })
  expect(aboutOf({ kind: 'part', places: [1] }, film).label).toBe('This part')
  expect(aboutOf({ kind: 'over', places: [2] }, film)).toMatchObject({ label: 'These words', picked: 'Part "over name"' })
  expect(aboutOf({ kind: 'sound', places: [0] }, film)).toMatchObject({ label: 'This sound', picked: 'sound 1 of `audio` (slow.mp3)' })
  expect(aboutOf({ kind: 'join', places: [1] }, film)).toMatchObject({ label: 'This transition', picked: 'the join into clip 2 of the film (cup.html)' })
  expect(aboutOf({ kind: 'effect', places: [0] }, film)).toMatchObject({ label: 'This effect', picked: 'effect 1 of `effects` (grain)' })
  expect(aboutOf({ kind: 'several' }, film)).toMatchObject({ label: 'All you picked' })
})
test('each has a few ideas, short enough for a button', () => {
  for (const what of [undefined, { kind: 'strip', places: [0] }, { kind: 'sound', places: [0] }, { kind: 'part', places: [0] }] as const) {
    const { ideas } = aboutOf(what, film)
    expect(ideas.length).toBeGreaterThan(1)
    expect(ideas.every((i) => i.length < 24)).toBe(true)
  }
})
