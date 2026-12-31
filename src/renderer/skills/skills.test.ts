import { expect, test } from 'vitest'
import { addedSays, findSkills, withSays } from './skills'

const all = [{ id: 'a', name: 'paper-moves', about: 'Slow paper cuts' }, { id: 'b', name: 'ink', about: 'Loose lines on paper' }]
test('the search takes every word, in the name or the line', () => {
  expect(findSkills(all, ' PAPER ').map((s) => s.id)).toEqual(['a', 'b'])
  expect(findSkills(all, 'paper lines').map((s) => s.id)).toEqual(['b'])
  expect(findSkills(all, '')).toEqual(all)
})
test('what is said of them', () => {
  expect(withSays([])).toBe('No skill added.')
  expect(withSays(all)).toBe('Skills: paper-moves, ink')
  expect(addedSays({ name: 'ink', left: [] })).toBe('Added ink.')
  expect(addedSays({ name: 'ink', left: ['a.exe', 'b.exe', 'c.exe', 'd.exe'] })).toBe('Added ink. Left out, as your AI has no use for it: a.exe, b.exe, c.exe and more.')
})
