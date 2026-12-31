import { expect, it, vi } from 'vitest'
import { createUndoList, KEPT_STEPS } from './undo-list'

// The files as main has them: edit() stands for a write, go() for undo or redo of the newest step.
function film(start: unknown = { n: 0 }) {
  const changed = vi.fn()
  const list = createUndoList(changed)
  let now = start
  return {
    list,
    changed,
    now: () => now,
    outside: (next: unknown) => void (now = next),
    edit(name: string, next: unknown, hold?: string) {
      list.add(name, now, next, hold)
      now = next
    },
    go(way: 'undo' | 'redo') {
      const step = list.next(way)
      if (!step) return
      if (step.cannot !== undefined) return step.done(), { name: step.name, cannot: step.cannot }
      const { value, left } = step.apply(now)
      step.done(now, value)
      now = value
      return { name: step.name, left }
    },
  }
}

it('names the edit undo and redo are about to take; a new edit ends what could be redone', () => {
  const f = film()
  expect(f.list.names()).toEqual({})
  f.edit('Move sound', { n: 1 })
  f.edit('Remove sound', { n: 2 })
  expect(f.list.names()).toEqual({ undo: { name: 'Remove sound' } })
  expect(f.go('undo')).toEqual({ name: 'Remove sound', left: 0 })
  expect(f.now()).toEqual({ n: 1 })
  expect(f.list.names()).toEqual({ undo: { name: 'Move sound' }, redo: { name: 'Remove sound' } })
  f.go('undo')
  expect(f.now()).toEqual({ n: 0 })
  expect(f.go('undo')).toBeUndefined()
  f.go('redo')
  f.go('redo')
  expect(f.now()).toEqual({ n: 2 })
  expect(f.go('redo')).toBeUndefined()
  f.go('undo')
  f.edit('Add sound', { n: 5 })
  expect(f.list.names()).toEqual({ undo: { name: 'Add sound' } })
  expect(f.changed).toHaveBeenCalled()
})

it('an edit that changed nothing is no step', () => {
  const f = film()
  f.edit('Move sound', { n: 0 })
  expect(f.list.names()).toEqual({})
})

it('a held key is one step, also with a save from outside in the middle; the next press is its own', () => {
  const f = film({ n: 0, title: 'a' })
  f.edit('Move sound', { n: 1, title: 'a' }, 'k1')
  f.edit('Move sound', { n: 2, title: 'a' }, 'k1')
  f.outside({ n: 2, title: 'b' })
  f.edit('Move sound', { n: 3, title: 'b' }, 'k1')
  f.edit('Move sound', { n: 4, title: 'b' }, 'k2')
  f.go('undo')
  expect(f.now()).toEqual({ n: 3, title: 'b' })
  f.go('undo')
  expect(f.now()).toEqual({ n: 0, title: 'b' })
  expect(f.list.names().undo).toBeUndefined()
  f.go('redo')
  expect(f.now()).toEqual({ n: 3, title: 'b' })
})

it('a held key that went back to where it began is no step', () => {
  const f = film()
  f.edit('Move sound', { n: 1 }, 'k1')
  f.edit('Move sound', { n: 0 }, 'k1')
  expect(f.list.names()).toEqual({})
})

it('redo puts back only what undo took back', () => {
  const f = film({ a: 0, b: 0 })
  f.edit('Move selection', { a: 1, b: 1 })
  f.outside({ a: 1, b: 7 })
  expect(f.go('undo')).toEqual({ name: 'Move selection', left: 1 })
  expect(f.now()).toEqual({ a: 0, b: 7 })
  f.outside({ a: 0, b: 0 }) // someone puts b back: redo still leaves it
  f.go('redo')
  expect(f.now()).toEqual({ a: 1, b: 0 })
})

it('a step with nothing left to take back is dropped, so the one before it comes next', () => {
  const f = film({ a: 0, b: 0 })
  f.edit('Move sound', { a: 1, b: 0 })
  f.edit('Remove sound', { a: 1, b: 1 })
  f.outside({ a: 1, b: 9 })
  expect(f.go('undo')).toEqual({ name: 'Remove sound', left: 1 })
  expect(f.list.names()).toEqual({ undo: { name: 'Move sound' } })
})

it('what cannot be undone says so once, before the edits under it can be reached', () => {
  const f = film()
  f.edit('Move sound', { n: 1 })
  f.list.addFixed('Delete clip', 'Its page is in the trash')
  expect(f.list.names()).toEqual({ undo: { name: 'Delete clip', cannot: 'Its page is in the trash' } })
  expect(f.go('undo')).toEqual({ name: 'Delete clip', cannot: 'Its page is in the trash' })
  expect(f.now()).toEqual({ n: 1 })
  expect(f.list.names()).toEqual({ undo: { name: 'Move sound' } })
  f.go('undo')
  expect(f.now()).toEqual({ n: 0 })
})

it('keeps the newest steps only', () => {
  const f = film()
  for (let i = 1; i <= KEPT_STEPS + 5; i++) f.edit('Move sound', { n: i })
  for (let i = 0; i < KEPT_STEPS; i++) f.go('undo')
  expect(f.now()).toEqual({ n: 5 })
  expect(f.go('undo')).toBeUndefined()
})

it('what KapeCut did because of an edit goes back with it, and never ends Redo', () => {
  const f = film({ clip: 0, points: 0 })
  const joins = (next: unknown) => (f.list.join(f.now(), next), f.outside(next))
  joins({ clip: 0, points: 1 }) // nothing was edited yet, so there is no step
  expect(f.list.names()).toEqual({})
  f.edit('Trim clip', { clip: 1, points: 1 })
  joins({ clip: 1, points: 2 })
  f.edit('Trim clip', { clip: 2, points: 2 })
  joins({ clip: 2, points: 3 })
  expect(f.go('undo')).toEqual({ name: 'Trim clip', left: 0 })
  expect(f.now()).toEqual({ clip: 1, points: 2 })
  joins({ clip: 1, points: 9 })
  expect(f.list.names().redo).toEqual({ name: 'Trim clip' })
  expect(f.go('undo')).toEqual({ name: 'Trim clip', left: 0 })
  expect(f.now()).toEqual({ clip: 0, points: 1 })
})
