import { expect, test } from 'vitest'
import type { FilmPart } from '../viewer/parts'
import type { Written } from './page-parts'
import { unsavedParts } from './unsaved'

const part = (id: string, from: number, to: number): Written => ({ id, lane: 'type', label: id, from, to })
const spot = { scene: 2, from: 10, to: 15 }

test('a Part of a page in hand stands where its Scene will be, and is on at no Frame', () => {
  const [a, b] = unsavedParts('new.html', [part('late', 2, 4), part('early', 0, 9)], spot, [])
  expect(a).toMatchObject({ id: 'early', file: 'new.html', scene: 2, start: 10, end: 15 }) // never past what the plan gives it
  expect(b).toMatchObject({ id: 'late', start: 12, end: 14 })
  expect(a.firstFrame <= 1e9).toBe(false)
})

test('one the film has already is the film’s; of two alike one shows', () => {
  const film = [{ ...part('had', 0, 1), file: 'new.html' }, { ...part('other', 0, 1), file: 'else.html' }] as FilmPart[]
  expect(unsavedParts('new.html', [part('had', 0, 2), part('other', 0, 1), part('other', 2, 3)], spot, film).map((p) => p.id)).toEqual(['other'])
  expect(unsavedParts('new.html', [part('after', 7, 8)], spot, [])).toEqual([])
})
