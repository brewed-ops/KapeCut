import { expect, test } from 'vitest'
import { OVER } from '../over/over'
import { all, alone, count, follow, has, joined, NONE, only, pickedOf, toggled, upTo, type Lists } from './selection'

const lists = (strip: unknown[], sound: unknown[] = [], effect: unknown[] = []): Lists => ({ strip, sound, part: [], join: strip, effect })

test('a click takes one thing, Mod adds or takes one away, Shift takes all up to it', () => {
  const one = only('strip', 2)
  expect([one.strip, one.sound]).toEqual([[2], []])
  const both = toggled(toggled(one, 'sound', 1), 'strip', 0)
  expect([both.strip, both.sound, count(both)]).toEqual([[0, 2], [1], 3])
  expect(toggled(both, 'strip', 2).strip).toEqual([0])
  expect([has(both, 'strip', 2), has(both, 'strip', 1), has(both, 'sound', 1)]).toEqual([true, false, true])
  const run = upTo(only('strip', 3), 'strip', 1)
  expect(run.strip).toEqual([1, 2, 3])
  expect(upTo(run, 'strip', 5).strip).toEqual([3, 4, 5]) // still from the one clicked first
})

test('Shift on another kind of thing, or with nothing picked yet, adds just that one', () => {
  expect(upTo(NONE, 'sound', 2)).toMatchObject({ strip: [], sound: [2] })
  expect(upTo(only('strip', 1), 'sound', 2)).toMatchObject({ strip: [1], sound: [2] })
})

test('everything, and a drag that adds to what was picked', () => {
  expect(all(lists(['a', 'b'], [{ file: 'x.wav' }]))).toMatchObject({ strip: [0, 1], sound: [0] })
  expect(joined(only('strip', 1), [{ kind: 'strip', at: 1 }, { kind: 'strip', at: 0 }, { kind: 'sound', at: 0 }])).toMatchObject({ strip: [0, 1], sound: [0] })
})

test('another list came: what is picked stays on the same thing wherever that went', () => {
  const cut = { file: 'b.html', from: 1 }
  const picked = toggled(only('strip', 1), 'strip', 2)
  // Moved, and one put in before it.
  expect(follow(picked, lists(['a.html', cut, 'c.html']), lists(['new.html', 'c.html', 'a.html', cut])).strip).toEqual([1, 3])
  // Its values changed, in place or on the way.
  expect(follow(only('sound', 0), lists([], [{ file: 'x.wav', start: 0 }]), lists([], [{ file: 'x.wav', start: 4 }])).sound).toEqual([0])
  expect(follow(only('strip', 1), lists(['a.html', cut]), lists([{ file: 'b.html', from: 2 }, 'a.html'])).strip).toEqual([0])
  // Two Strips of one Scene, told apart by what they show.
  expect(follow(only('strip', 1), lists(['b.html', cut]), lists([cut, 'a.html', 'b.html'])).strip).toEqual([0])
})

test('what is gone, or cannot be told from its twin, is no longer picked: never another thing in its place', () => {
  expect(follow(only('strip', 1), lists(['a.html', 'b.html', 'c.html']), lists(['a.html', 'c.html'])).strip).toEqual([])
  expect(follow(only('strip', 0), lists(['a.html', 'a.html', 'b.html']), lists(['a.html', 'b.html'])).strip).toEqual([])
  expect(follow(toggled(only('strip', 0), 'sound', 0), lists(['a.html'], [{ file: 'x.wav', start: 0 }]), lists(['a.html'], [])).sound).toEqual([])
})

test('a range starts from the same thing after the list changed, and anew when that is gone', () => {
  const before = lists(['a.html', 'b.html', 'c.html', 'd.html'])
  expect(upTo(follow(only('strip', 1), before, lists(['b.html', 'c.html', 'd.html'])), 'strip', 2).strip).toEqual([0, 1, 2])
  expect(upTo(follow(only('strip', 1), before, lists(['a.html', 'c.html', 'd.html'])), 'strip', 2).strip).toEqual([2])
})

test('a join or an effect over the film is picked alone, whatever keys are held, and lets go of the rest; the rest lets go of it', () => {
  const strips = toggled(only('strip', 0), 'sound', 1)
  for (const kind of ['join', 'effect'] as const) {
    for (const next of [only(kind, 1), toggled(strips, kind, 1), upTo(strips, kind, 1)]) expect([count(next), alone(next)]).toEqual([1, { kind, at: 1 }])
    for (const next of [only('strip', 2), toggled(only(kind, 1), 'strip', 2), upTo(only(kind, 1), 'strip', 2), joined(only(kind, 1), [{ kind: 'strip', at: 2 }])]) expect([next.strip, alone(next)]).toEqual([[2], undefined])
  }
  expect(alone(all(lists(['a.html'], [], [{ kind: 'grain' }])))).toBeUndefined()
})

test('an effect over the film stays picked where it goes, and never turns into another one', () => {
  const [grain, glow, dark] = [{ kind: 'grain', start: 0 }, { kind: 'glow', start: 1 }, { kind: 'vignette', start: 2 }]
  const after = (effects: unknown[]) => follow(only('effect', 1), lists([], [], [grain, glow]), lists([], [], effects)).effect
  expect(after([glow, grain])).toEqual([0])
  expect(after([grain, { ...glow, start: 3 }])).toEqual([1])
  expect(after([grain])).toEqual([])
  expect(after([grain, dark])).toEqual([])
})

test('one answer to what is picked: things of one kind, what lies over the film by itself, or several kinds', () => {
  const parts = ['a.html title', `${OVER} logo`, `${OVER} words`]
  expect(pickedOf(NONE, parts)).toBeUndefined()
  expect(pickedOf(toggled(only('strip', 2), 'strip', 0), parts)).toEqual({ kind: 'strip', places: [0, 2] })
  expect(pickedOf(only('join', 1), parts)).toEqual({ kind: 'join', places: [1] })
  expect(pickedOf(only('effect', 0), parts)).toEqual({ kind: 'effect', places: [0] })
  expect(pickedOf(only('part', 0), parts)).toEqual({ kind: 'part', places: [0] })
  expect(pickedOf(toggled(only('part', 1), 'part', 2), parts)).toEqual({ kind: 'over', places: [1, 2] })
  expect(pickedOf(toggled(only('part', 0), 'part', 1), parts)).toEqual({ kind: 'several' })
  expect(pickedOf(toggled(only('strip', 0), 'sound', 0), parts)).toEqual({ kind: 'several' })
})
