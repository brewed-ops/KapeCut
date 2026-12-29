import { expect, test } from 'vitest'
import { all, count, follow, has, joined, NONE, only, toggled, upTo, type Lists } from './selection'

const lists = (strip: unknown[], sound: unknown[] = []): Lists => ({ strip, sound, part: [] })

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
