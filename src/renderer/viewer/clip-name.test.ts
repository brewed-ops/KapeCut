import { afterEach, expect, test } from 'vitest'
import { clipName, nameClips } from './clip-name'

afterEach(() => void nameClips([]))

test('a clip has the name of its file, without the folder and the ending', () => {
  expect(['hill.html', 'examples/scene-2.html', 'my.first.cup.html', { file: 'a/b/red-2.html', in: 1 }, '.html'].map((c) => clipName(c))).toEqual(['hill', 'scene-2', 'my.first.cup', 'red-2', '.html'])
})

test('the words of the plan come first, where it has any', () => {
  expect(nameClips([{ file: 'pour.html', says: 'The first cup' }, { file: 'end.html', says: '' }, { file: null, says: 'Later' }])).toBe(true)
  expect(['pour.html', 'end.html'].map(clipName)).toEqual(['The first cup', 'end'])
  expect(nameClips([{ file: 'pour.html', says: 'The first cup' }])).toBe(false)
})
