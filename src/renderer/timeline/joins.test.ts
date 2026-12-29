import { expect, test } from 'vitest'
import type { SceneEntry } from '../viewer/project'
import { copied, placed, removed, type Film } from './film-edits'
import { NONE } from './selection'

// What becomes of a join when the Strips around it change (#107).
const join = { kind: 'fade' as const, length: 0.4 }
const into = (file: string, more: object = {}) => ({ file, ...more, join })
const film = (...scenes: SceneEntry[]): Film => ({ scenes, audio: [] })
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ start: i, end: i + 1 }))
const strips = (...strip: number[]) => ({ ...NONE, strip })

test('a join goes with either of its two Strips, and the others stay', () => {
  const f = film('a.html', into('b.html'), into('c.html'))
  expect(removed(f, strips(0)).scenes).toEqual([{ file: 'b.html' }, into('c.html')])
  expect(removed(f, strips(1)).scenes).toEqual(['a.html', { file: 'c.html' }])
  expect(removed(f, strips(2)).scenes).toEqual(['a.html', into('b.html')])
})

test('it stays when half of the Scene before it goes: the other half is still that Scene', () => {
  const f = film({ file: 'a.html', to: 1 }, { file: 'a.html', from: 1 }, into('b.html'))
  expect(removed(f, strips(1)).scenes).toEqual([{ file: 'a.html', to: 1 }, into('b.html')])
})

test('a Strip that is off is nobody\'s neighbour', () => {
  const f = film('a.html', { file: 'c.html', off: true }, into('b.html'))
  expect(removed(f, strips(1)).scenes).toEqual(['a.html', into('b.html')])
  expect(removed(f, strips(0)).scenes).toEqual([{ file: 'c.html', off: true }, { file: 'b.html' }])
})

test('a copy has the joins between the Strips copied, not the one into the first', () => {
  const f = film('a.html', into('b.html'), into('c.html'), 'd.html')
  expect(copied(f, strips(1, 2), rows(4)).scenes).toEqual([{ file: 'b.html' }, into('c.html')])
  expect(copied(f, strips(0, 2), rows(4)).scenes).toEqual(['a.html', { file: 'c.html' }])
})

test('what is put in at a joined cut takes the join away, a copy of the Scene before it does not', () => {
  const f = film('a.html', into('b.html'))
  const put = (file: string) => placed(f, { scenes: [file], audio: [] }, { index: 1, time: 1 }).change.scenes
  expect(put('c.html')).toEqual(['a.html', 'c.html', { file: 'b.html' }])
  expect(put('a.html')).toEqual(['a.html', 'a.html', into('b.html')])
})
