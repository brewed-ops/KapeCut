import { describe, expect, it } from 'vitest'
import type { Effect } from '../viewer/effects'
import { playStrip } from '../viewer/strips'
import { dressed, newStretch, shifted, timesOf, withColour, withLook, withTimes, withValue } from './dress'

const blur: Effect = { kind: 'blur' }
describe('an effect', () => {
  it('leaves out what it starts with', () => {
    expect(withValue(blur, 'amount', 0.7)).toEqual({ kind: 'blur', amount: 0.7 })
    expect(withValue({ kind: 'blur', amount: 0.7 }, 'amount', 0.4)).toEqual(blur)
    expect(withValue({ kind: 'mirror', side: 'top' }, 'side', 'right')).toEqual({ kind: 'mirror' })
    expect(withValue({ kind: 'frame' }, 'color', '#000000')).toEqual({ kind: 'frame', color: '#000000' })
  })
  it('has its times in the Scene, shown as seconds of the film, at any speed and in a hold', () => {
    const fast = playStrip({ file: 'a.html', from: 1, to: 5, speed: 2 }, 6, 30) // 2 s of film
    expect(withTimes(blur, fast, 0.5, 2)).toEqual({ kind: 'blur', from: 2 })
    expect(timesOf({ kind: 'blur', from: 2 }, fast)).toEqual({ start: 0.5, end: 2 })
    expect(withTimes({ kind: 'blur', from: 2, to: 3 }, fast, 0, 1)).toEqual({ kind: 'blur', to: 3 })
    const hold = playStrip({ file: 'a.html', hold: 3, length: 2 }, 6, 30)
    expect(withTimes(blur, hold, 0.5, 1)).toEqual({ kind: 'blur', from: 0.5, to: 1 })
    expect(timesOf({ kind: 'blur', from: 0.5, to: 1 }, hold)).toEqual({ start: 0.5, end: 1 })
    expect(timesOf({ kind: 'blur', to: 99 }, fast)).toEqual({ start: 0, end: 2 }) // one that was trimmed off
  })
})
it('the order changes, never past the ends', () => {
  expect(shifted(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
  expect(shifted(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
  expect(shifted(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
})
it('a Strip with nothing left on it is a plain name again', () => {
  const scenes = ['a.html', { file: 'b.html', effects: [blur], color: { warmth: 1 } }]
  expect(dressed(scenes, [0], () => ({ effects: [blur] }))).toEqual([{ file: 'a.html', effects: [blur] }, scenes[1]])
  expect(dressed(scenes, [1], () => ({ effects: [], color: {} }))).toEqual(['a.html', 'b.html'])
  expect(dressed(scenes, [1], () => ({ effects: [] }))).toEqual(['a.html', { file: 'b.html', color: { warmth: 1 } }])
})
it('a colour leaves out what is nothing; another look keeps the sliders and starts at its own strength', () => {
  expect(withColour(undefined, 'warmth', 0.2)).toEqual({ warmth: 0.2 })
  expect(withColour({ look: 'mono', warmth: 0.2 }, 'warmth', 0)).toEqual({ look: 'mono' })
  expect(withColour({ look: 'mono', strength: 1 }, 'strength', 0.7)).toEqual({ look: 'mono' })
  expect(withLook({ look: 'mono', strength: 1, warmth: 0.2 }, 'golden')).toEqual({ look: 'golden', warmth: 0.2 })
  expect(withLook({ look: 'mono', strength: 1 }, undefined)).toEqual({})
})
it('each effect over the film has a name of its own', () => {
  expect(newStretch([{ id: 'e4', kind: 'grain', start: 0, end: 1 }, { kind: 'grain', start: 0, end: 1 }], 'blur', 1, 2)).toEqual({ id: 'e5', kind: 'blur', start: 1, end: 2 })
})
