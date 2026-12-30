import { describe, expect, it } from 'vitest'
import { movedTo, rangeIn, rescaled, withEnd, withStart } from './range'

// Frames; `to` is the first Frame after the range. A film of 300 Frames.
describe('range', () => {
  it('runs from the in point to the Frame of the out point, that one included', () => {
    expect(rangeIn(withEnd(withStart({}, 30), 89), 300)).toEqual({ from: 30, to: 90 })
    expect(rangeIn(withEnd({}, 0), 300)).toEqual({ from: 0, to: 1 })
  })

  it('with one point set runs to that end of the film, however long that gets', () => {
    expect(rangeIn(withStart({}, 30), 300)).toEqual({ from: 30, to: 300 })
    expect(rangeIn(withStart({}, 30), 400)).toEqual({ from: 30, to: 400 })
    expect(rangeIn(withEnd({}, 89), 300)).toEqual({ from: 0, to: 90 })
    expect(rangeIn({}, 300)).toBeUndefined()
  })

  it('lets go of the other point when that would be on the wrong side', () => {
    expect(withStart({ from: 10, to: 50 }, 50)).toEqual({ from: 50 })
    expect(withStart({ from: 10, to: 50 }, 49)).toEqual({ from: 49, to: 50 })
    expect(withEnd({ from: 40, to: 50 }, 39)).toEqual({ to: 40 })
    expect(withEnd({ from: 40, to: 50 }, 40)).toEqual({ from: 40, to: 41 })
  })

  it('ends with a film that got shorter, and is back when that is undone', () => {
    const marks = { from: 100, to: 200 }
    expect(rangeIn(marks, 150)).toEqual({ from: 100, to: 150 })
    expect(rangeIn(marks, 100)).toBeUndefined()
    expect(rangeIn(marks, 300)).toEqual({ from: 100, to: 200 })
  })

  it('moves whole, and stays in the film', () => {
    expect(movedTo({ from: 100, to: 160 }, 20, 300)).toEqual({ from: 20, to: 80 })
    expect(movedTo({ from: 100, to: 160 }, -5, 300)).toEqual({ from: 0, to: 60 })
    expect(movedTo({ from: 100, to: 160 }, 290, 300)).toEqual({ from: 240, to: 300 })
  })

  it('stays at its time when the film gets another frame rate', () => {
    expect(rescaled({ from: 30, to: 90 }, 30, 60)).toEqual({ from: 60, to: 180 })
    expect(rescaled({ from: 31, to: 61 }, 60, 30)).toEqual({ from: 15, to: 31 }) // a Frame it covers half of is in it
  })
})
