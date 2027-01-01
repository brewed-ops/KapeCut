import { expect, it } from 'vitest'
import { createEdits } from './edits'

const text = (scenes: unknown) => JSON.stringify({ version: 1, scenes })

it('gives each Scene its edits, by its path however project.json or the page writes it', () => {
  const edits = createEdits()
  expect(edits.read(text({ 'scenes/a b.html': { title: { x: 1 } } }))).toEqual([])
  for (const file of ['scenes/a b.html', './scenes/a b.html', 'scenes//a b.html']) expect(edits.of(file), file).toEqual({ title: { x: 1 } })
  expect(edits.of('b.html')).toEqual({})
  expect(edits.of('constructor')).toEqual({})
})

it('lays a drag over the saved edits, keeps it through a save, and lets go of it', () => {
  const edits = createEdits()
  edits.read(text({ 'a.html': { title: { x: 1, y: 2 }, bar: { x: 5 } } }))
  edits.preview({ 'a.html': { title: { x: 50 } } })
  expect(edits.of('a.html')).toEqual({ title: { x: 50, y: 2 }, bar: { x: 5 } })
  edits.read(text({ 'a.html': { title: { x: 1, y: 3 } } })) // saved meanwhile
  expect(edits.of('a.html')).toEqual({ title: { x: 50, y: 3 } })
  edits.preview(null)
  expect(edits.of('a.html')).toEqual({ title: { x: 1, y: 3 } })
})

it('hands out copies: a Scene cannot change them', () => {
  const edits = createEdits()
  edits.read(text({ 'a.html': { title: { x: 1 } } }))
  edits.of('a.html').title.x = 9
  expect(edits.of('a.html').title.x).toBe(1)
})

it('names the edits that change nothing: their Part, or their Scene, is gone', () => {
  const edits = createEdits()
  edits.read(text({ 'a.html': { title: {}, old: {} }, 'cut.html': { title: {} } }))
  expect(edits.left([{ file: 'a.html', ids: ['title'] }])).toEqual([{ id: 'old', file: 'a.html' }, { id: 'title', file: 'cut.html' }])
  expect(edits.left([{ file: 'a.html' }, { file: 'cut.html', ids: ['title'] }])).toEqual([]) // a Scene that did not open
})
