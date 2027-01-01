import { afterEach, expect, test } from 'vitest'
import { clipName, firstPage, goneSays, isTwin, nameClips } from './clip-name'

afterEach(() => void nameClips([]))

test('a clip has the name of its file, without the folder and the ending', () => {
  expect(['hill.html', 'examples/scene-2.html', 'my.first.cup.html', { file: 'a/b/red-2.html', in: 1 }, '.html'].map((c) => clipName(c))).toEqual(['hill', 'scene-2', 'my.first.cup', 'red-2', '.html'])
})

test('the words of the plan come first, where it has any', () => {
  expect(nameClips([{ file: 'pour.html', says: 'The first cup' }, { file: 'end.html', says: '' }, { file: null, says: 'Later' }])).toBe(true)
  expect(['pour.html', 'end.html'].map(clipName)).toEqual(['The first cup', 'end'])
  expect(nameClips([{ file: 'pour.html', says: 'The first cup' }])).toBe(false)
})

test('a clip keeps its name on the pages KapeCut writes when its speaker is cut out, or gets the background back', () => {
  const pages = ['talk.cut-out.html', 'talk.cut-out-2.html', 'talk.with-background.html', 'talk.with-background-12.html']
  expect(pages.map(firstPage)).toEqual(Array(4).fill('talk.html'))
  expect(pages.map(clipName)).toEqual(Array(4).fill('talk'))
  nameClips([{ file: 'talk.html', says: 'Maria says hello' }])
  expect(pages.map(clipName)).toEqual(Array(4).fill('Maria says hello'))
  expect(['talk-2.html', 'cut-out.html', 'my.cut-outs.html'].map(firstPage)).toEqual(['talk-2.html', 'cut-out.html', 'my.cut-outs.html'])
})

test('a page is no spare one while the film shows the same clip with or without its background', () => {
  expect(isTwin('talk.html', ['a.html', 'talk.cut-out.html'])).toBe(true)
  expect(isTwin('talk.cut-out.html', ['talk.html'])).toBe(true)
  expect(isTwin('talk.cut-out.html', ['talk.with-background.html'])).toBe(true)
  expect(isTwin('talk-2.html', ['talk.html', 'talk.cut-out.html'])).toBe(false) // the clip put in a second time
  expect(isTwin('talk.html', ['a.html'])).toBe(false)
})

test('hand edits of a clip that shows as its twin are not called gone; others are, by the name of their clip', () => {
  const title = (file: string) => ({ id: 'title', file })
  expect(goneSays([title('talk.html')], ['talk.cut-out.html'])).toEqual([]) // after Redo
  expect(goneSays([title('talk.cut-out.html')], ['talk.html'])).toEqual([]) // after Undo
  expect(goneSays([title('old/hill.html')], ['talk.html'])).toEqual(['The film no longer has what you changed here: "title" in hill. Your changes are kept. Undo may bring it back'])
  expect(goneSays(['a', 'b', 'c', 'd', 'e'].map(title), [])[0]).toContain('"title" in c and 2 more.')
})
