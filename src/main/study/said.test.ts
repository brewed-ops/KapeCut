import { expect, test } from 'vitest'
import type { Facts, Said } from './shape'
import { checkSaid, momentOf } from './said'

const facts: Facts = {
  n: 2, from: 1.8, to: 3.8, begins: { how: 'cut', seconds: 0 }, cuts: [],
  camera: { state: 'moves', moves: [{ way: 'pan right', from: 1.8, to: 2.3, size: '40% of the picture\'s width', small: false, curve: 'out-3' }], shake: null },
  things: [{ id: 1, way: 'in', how: 'slides', from: 2, seconds: 0.4, curve: 'out-3', box: [0.1, 0.7, 0.8, 0.1], by: { y: -0.05 } }],
  rests: [], colors: [{ color: '#27443c', share: 0.7 }], hits: [{ at: 1.8, db: -9 }],
}
const said: Said = {
  shot: { label: 'Pour from above', says: 'A round cup from straight above, centred.' },
  camera: { move: 'pan right', label: 'Fast pan right', says: 'Whips over from the left, then settles.' },
  type: { label: 'Slides up', says: 'One word, heavy, wide, cream on green.' },
  layout: 'The cup fills the middle, the word sits under it.', light: 'Flat, no shadows.', transition: 'A plain cut on the beat.',
  things: [{ id: 1, is: 'text', what: 'headline, one word, heavy', does: 'slides up from just under its place' }],
  happens: 'Quick cut to a pour seen from above. The camera pans right fast, then settles. One big word slides up over 0.4 seconds.',
}
const check = (more: object, f = facts) => checkSaid({ ...said, ...more }, f)
const parts = (more: object, f = facts) => check(more, f).wrong.map((w) => w.part)

test('words that fit what was measured go with its numbers, which are KapeCut’s alone', () => {
  const { said: ok, wrong } = check({ from: 0, to: 99, things: [{ ...said.things[0], from: 9, seconds: 9 }, { id: 7, is: 'text', what: 'a ghost', does: 'x' }], extra: 'x' })
  expect(wrong).toEqual([])
  const m = momentOf(facts, ok, [])
  expect(m).toMatchObject({ n: 2, from: 1.8, to: 3.8, unsure: [], transition: { how: 'cut', seconds: 0, says: 'A plain cut on the beat.' }, sound: { label: '1 hit', hits: [{ at: 1.8, db: -9 }] } })
  expect(m.moves).toEqual([{ ...facts.things[0], is: 'text', what: 'headline, one word, heavy', does: 'slides up from just under its place' }])
  expect(m).not.toHaveProperty('extra')
})

test('a camera, a transition or a time that was measured differently is refused, with the reason for the Agent', () => {
  expect(parts({ camera: { ...said.camera, move: 'still' } })).toEqual(['camera'])
  expect(check({ camera: { ...said.camera, move: 'push in' } }).wrong[0].why).toContain('pan right')
  expect(parts({ transition: 'A soft dissolve from the last shot.' })).toEqual(['begins'])
  expect(parts({ happens: 'The word slides up over 1.3 seconds.' })).toEqual(['times'])
  expect(parts({ happens: 'It lands 0.6 s in, at 2.4 s.' })).toEqual([]) // from the start of the moment, and of the video
  expect(parts({ camera: { ...said.camera, move: 'pan left' } }, { ...facts, camera: { state: 'unsure', moves: [], shake: null } })).toEqual([]) // the stills decide
  expect(parts({ camera: { ...said.camera, move: 'push in' } }, { ...facts, camera: { state: 'still', moves: [], shake: null } })).toEqual(['camera'])
  // A move so small that an eye calls it still.
  expect(parts({ camera: { ...said.camera, move: 'still' } }, { ...facts, camera: { ...facts.camera, moves: [{ ...facts.camera.moves[0], small: true }] } })).toEqual([])
})

test('refused twice: the measured camera stands, the words that were wrong go, and it is marked', () => {
  const { said: s, wrong } = check({ camera: { move: 'push in', label: 'Slow push in', says: 'Comes closer.' }, transition: 'It fades in.' })
  const m = momentOf(facts, s, wrong.map((w) => w.part))
  expect(m.unsure).toEqual(['camera', 'begins'])
  expect(m.camera).toMatchObject({ move: 'pan right', label: 'Pan right', says: '', state: 'moves' })
  expect(m.transition).toEqual({ how: 'cut', seconds: 0, says: '' })
  expect(m.shot.label).toBe('Pour from above')
  // The Agent itself does not know: marked too, without going back.
  const unknown = { ...facts, camera: { state: 'unsure' as const, moves: [], shake: null } }
  const honest = check({ camera: { move: 'unsure', label: 'Not clear', says: '' } }, unknown)
  expect(honest.wrong).toEqual([])
  expect(momentOf(unknown, honest.said, []).unsure).toEqual(['camera'])
})

test('words of the video itself go back, and are taken out when they come again', () => {
  const quoted = { happens: '"Wait for it" pops in one word at a time.', type: { label: 'Pops in', says: 'Reads “WAIT FOR IT”.' } }
  expect(check(quoted).wrong.map((w) => w.why)).toEqual([expect.stringContaining('words of the video')])
  const m = momentOf(facts, check(quoted).said, check(quoted).wrong.map((w) => w.part))
  expect(JSON.stringify(m)).not.toMatch(/wait for it/i)
  expect(m.happens).toBe('the words pops in one word at a time.')
  expect(m.unsure).toEqual([])
})

test('what is no description at all: said so, and the moment still has its times', () => {
  for (const bad of [null, 'text', [], {}, { ...said, happens: '' }, { ...said, camera: { ...said.camera, move: 'fly' } }, { ...said, shot: 'a cup' }]) expect(checkSaid(bad, facts), JSON.stringify(bad)).toMatchObject({ said: null, wrong: [{ part: 'all' }] })
  const m = momentOf(facts, null, ['all'])
  expect(m).toMatchObject({ from: 1.8, to: 3.8, unsure: ['all'], camera: { move: 'pan right', label: 'Pan right' }, happens: '' })
  expect(m.moves).toHaveLength(1)
})

test('it is one plain line each, short, whatever came', () => {
  const { said: s } = check({ layout: `a\u202e\n\nb ${'x'.repeat(5000)}`, shot: { label: 'y'.repeat(200), says: 'ok' } })
  expect(s!.layout).toMatch(/^a b x+…$/)
  expect(s!.layout.length).toBeLessThanOrEqual(600)
  expect(s!.shot.label.length).toBeLessThanOrEqual(40)
})
