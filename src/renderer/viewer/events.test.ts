import { describe, expect, it } from 'vitest'
import { filmBeats, readEvents } from './events'
import { sceneLayout } from './scene-layout'

const hit = { name: 'hit', t: 0.5 }

describe('readEvents', () => {
  it('reads the beats of a Scene in time order, a copy with the known fields only', () => {
    expect(readEvents([{ name: 'late', t: 2 }, { ...hit, more: 1 }], 3)).toEqual([hit, { name: 'late', t: 2 }])
  })

  it.each([undefined, null, 'hit', 7, {}, { length: 1, 0: hit }])('no list is no beats: %o', (list) => {
    expect(readEvents(list, 3)).toEqual([])
  })

  it.each([
    null, 'hit', 0.5, {}, { t: 1 }, { name: ' \n ', t: 1 }, { name: 7, t: 1 }, { name: 'a' }, { name: 'a', t: '1' },
    { name: 'a', t: NaN }, { name: 'a', t: Infinity }, { name: 'a', t: -0.1 }, { name: 'a', t: 3.1 },
  ])('skips a bad beat, or one the Scene never reaches, and keeps the rest: %o', (bad) => {
    expect(readEvents([bad, hit], 3)).toEqual([hit])
  })

  it('a name is one short line of plain text, as a Part label is', () => {
    const [odd, long] = readEvents([{ name: ' a\n\tb\u202e <b>c</b> ', t: 0 }, { name: 'x'.repeat(100_000), t: 1 }], 3)
    expect(odd.name).toBe('a b <b>c</b>')
    expect(long.name).toBe('x'.repeat(57) + '...')
  })

  it('reads the first 200', () => {
    expect(readEvents(Array.from({ length: 5000 }, () => hit), 3)).toHaveLength(200)
  })

  it('never throws, and reads each value once', () => {
    const boom = () => { throw new Error('boom') } // prettier-ignore
    expect(readEvents(new Proxy([], { get: boom }), 3)).toEqual([])
    expect(readEvents([Object.defineProperty({}, 'name', { get: boom }), hit], 3)).toEqual([hit])
    let asked = 0
    expect(readEvents([{ name: 'a', get t() { return asked++ ? 'x' : 0.5 } }], 3)).toEqual([{ name: 'a', t: 0.5 }]) // prettier-ignore
  })
})

it('readEvents keeps a kind it knows and no other', () => {
  expect(readEvents([{ ...hit, kind: 'bell' }, { ...hit, kind: 'boom' }, { ...hit, kind: {} }], 3)).toEqual([{ ...hit, kind: 'bell' }, hit, hit])
})

it('filmBeats puts each beat at its Project time, Scene after Scene', () => {
  const beats = { a: [hit], b: [hit, { name: 'end', t: 2 }] }
  expect(filmBeats(sceneLayout([{ file: 'a', total: 1 }, { file: 'b', total: 2 }], 30), (file) => beats[file as 'a' | 'b'])).toEqual([
    { name: 'hit', time: 0.5 }, { name: 'hit', time: 1.5 }, { name: 'end', time: 3 },
  ])
})

it('filmBeats leaves out a beat that is trimmed off, and has the one at a split once', () => {
  const layout = sceneLayout([{ file: 'a', total: 2, to: 0.5, speed: 0.5 }, { file: 'a', total: 2, from: 0.5, to: 1.5 }, { file: 'a', total: 2, hold: 0.5, length: 1 }], 30)
  expect(filmBeats(layout, () => [{ name: 'in', t: 0.25 }, hit, { name: 'gone', t: 1.8 }])).toEqual([{ name: 'in', time: 0.5 }, { name: 'hit', time: 1 }])
})
