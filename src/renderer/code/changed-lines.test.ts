import { expect, test } from 'vitest'
import { changedLines } from './changed-lines'

const changed = (before: string, after: string) => [...changedLines(before.split(' '), after.split(' '))]

test('the lines a save changed or added, and no others', () => {
  expect(changed('a b c', 'a b c')).toEqual([])
  expect(changed('a b c', 'a X c')).toEqual([1])
  expect(changed('a b c d e f', 'a X c d Y f')).toEqual([1, 4]) // two places, not everything between
  expect(changed('a } b }', 'a } new } b }')).toHaveLength(2) // added lines, though one repeats
  expect(changed('a b c', 'a c')).toEqual([]) // only a removal: nothing new to mark
})

test('a rewritten long file still answers at once', () => {
  const long = (word: string) => Array.from({ length: 50_000 }, (_, i) => (i % 2 ? `same ${i}` : `${word} ${i}`))
  const start = performance.now()
  expect(changedLines(long('old'), long('new')).size).toBe(25_000)
  expect(performance.now() - start).toBeLessThan(1000)
})
