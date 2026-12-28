import { describe, expect, it } from 'vitest'
import { applyChanges, changesBetween, reversed } from './changes'

const at = (file: string, start: number, more = {}) => ({ file, start, volume: 1, ...more })
const undo = (before: unknown, after: unknown, now: unknown = after) => applyChanges(now, reversed(changesBetween(before, after)!))

// What each edit the app makes, now and in the tickets after, does to the files.
const EDITS: Record<string, [before: unknown, after: unknown]> = {
  'the first sound, in a film without a list': [{ fps: 30 }, { fps: 30, audio: [at('a.wav', 0)] }],
  'a sound moved': [{ audio: [at('a.wav', 0), at('b.wav', 1)] }, { audio: [at('a.wav', 0), at('b.wav', 2)] }],
  'one of two of the same sound moved past the other': [{ audio: [at('a.wav', 0), at('a.wav', 1)] }, { audio: [at('a.wav', 3), at('a.wav', 1)] }],
  'one of two equal sounds removed': [{ audio: [at('a.wav', 0), at('b.wav', 1), at('a.wav', 0)] }, { audio: [at('b.wav', 1), at('a.wav', 0)] }],
  'the only sound removed': [{ audio: [at('a.wav', 0)] }, { audio: [] }],
  'a Scene moved later': [{ scenes: ['a', 'b', 'c', 'd'] }, { scenes: ['b', 'c', 'a', 'd'] }],
  'a Scene listed twice moved': [{ scenes: ['a', 'b', 'a', 'c'] }, { scenes: ['a', 'a', 'b', 'c'] }],
  'platforms picked for the first time': [{}, { platforms: ['tiktok'] }],
  'a platform left out': [{ platforms: ['tiktok', 'youtube-shorts'] }, { platforms: ['youtube-shorts'] }],
  'a Strip trimmed, from a plain name': [{ scenes: ['a', 'b'] }, { scenes: ['a', { file: 'b', from: 0.4 }] }],
  'a Strip back to its plain name': [{ scenes: [{ file: 'a', to: 2 }] }, { scenes: ['a'] }],
  'a Strip split': [{ scenes: ['a', 'b', 'c'] }, { scenes: ['a', { file: 'b', to: 1 }, { file: 'b', from: 1 }, 'c'] }],
  'a split Strip split again': [
    { scenes: [{ file: 'b', to: 1 }, { file: 'b', from: 1 }] },
    { scenes: [{ file: 'b', to: 1 }, { file: 'b', from: 1, to: 2 }, { file: 'b', from: 2 }] },
  ],
  'a cut rolled between two Strips': [{ scenes: [{ file: 'a', to: 2 }, 'b'] }, { scenes: [{ file: 'a', to: 1 }, { file: 'b', from: 0.2 }] }],
  'a selection moved': [
    { audio: [at('a.wav', 0), at('b.wav', 1), at('a.wav', 2)], scenes: ['a', 'b', 'c', 'd'] },
    { audio: [at('a.wav', 1), at('b.wav', 2), at('a.wav', 3)], scenes: ['c', 'd', 'a', 'b'] },
  ],
  'a selection removed, one thing beside the other': [{ scenes: ['a', 'b', 'c', 'd', 'e'] }, { scenes: ['a', 'e'] }],
  'a Marker added, moved past another and named': [
    { markers: [{ time: 1, name: 'hook' }, { time: 3, name: '' }] },
    { markers: [{ time: 2, name: 'new' }, { time: 3, name: '' }, { time: 4, name: 'the hook' }] },
  ],
  'volume points, one added and one moved': [
    { audio: [at('a.wav', 0, { points: [{ time: 0, volume: 1 }, { time: 2, volume: 0.5 }] })] },
    { audio: [at('a.wav', 0, { points: [{ time: 0, volume: 1 }, { time: 1, volume: 0.2 }, { time: 2.5, volume: 0.4 }] })] },
  ],
  'a switch': [{}, { soundFollows: true }],
  'a Part, in a second file that was not there': [{ 'project.json': { fps: 30 } }, { 'project.json': { fps: 30 }, 'edits.json': { 'a.html': { title: { x: 4 } } } }],
}

describe.each(Object.entries(EDITS))('%s', (_name, [before, after]) => {
  it('undo gives back what was there, redo what the edit made', () => {
    const c = changesBetween(before, after)!
    expect(applyChanges(before, c)).toEqual({ value: after, left: 0 })
    const back = applyChanges(after, reversed(c))
    expect(back).toEqual({ value: before, left: 0 })
    expect(Object.keys(back.value as object)).toEqual(Object.keys(before as object)) // no key left behind as undefined
  })
})

it('any two lists: undo and redo are exact, whatever was added, removed, moved or changed at once', () => {
  let seed = 7
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  const entry = () => [() => 'ab'[random(2)], () => ({ file: 'ab'[random(2)], from: random(3) }), () => ({ time: random(3), volume: random(3) })][random(3)]()
  for (let i = 0; i < 3000; i++) {
    const before = Array.from({ length: random(7) }, entry)
    const after = before.filter(() => random(4)).flatMap((e) => (random(4) ? [e] : [entry(), e]))
    if (after.length > 1 && random(2)) after.splice(random(after.length), 0, ...after.splice(random(after.length), 1))
    const c = changesBetween({ list: before }, { list: after })
    if (!c) expect(after).toEqual(before)
    else {
      expect(applyChanges({ list: before }, c)).toEqual({ value: { list: after }, left: 0 })
      expect(applyChanges({ list: after }, reversed(c))).toEqual({ value: { list: before }, left: 0 })
    }
  }
})

it('holds the values that changed and not the file around them', () => {
  const rest = { name: 'A long name nobody touched', scenes: ['untouched-scene.html'] }
  const c = JSON.stringify(changesBetween({ ...rest, audio: [at('a.wav', 0), at('b.wav', 1), at('far.wav', 9)] }, { ...rest, audio: [at('a.wav', 5), at('b.wav', 1), at('far.wav', 9)] }))
  expect(c).toContain('a.wav')
  for (const other of ['nobody touched', 'untouched-scene', 'far.wav']) expect(c).not.toContain(other)
})

it('nothing changed: nothing to hold', () => {
  expect(changesBetween({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBeUndefined()
})

describe('when someone else changed the file since', () => {
  const sounds = [at('a.wav', 0), at('b.wav', 1)]
  const moved = [at('a.wav', 2), at('b.wav', 1)]

  it('keeps every other change: other keys, new entries, a new order, another value of the same entry', () => {
    const now = { name: 'New', audio: [at('c.wav', 7), at('b.wav', 1, { volume: 0.2 }), at('a.wav', 2, { volume: 0.5, fadeIn: 1 })] }
    expect(undo({ audio: sounds }, { audio: moved }, now)).toEqual({
      value: { name: 'New', audio: [at('c.wav', 7), at('b.wav', 1, { volume: 0.2 }), at('a.wav', 0, { volume: 0.5, fadeIn: 1 })] },
      left: 0,
    })
  })

  it('leaves the same value alone and counts it', () => {
    const now = { audio: [at('a.wav', 3), at('b.wav', 1)] }
    expect(undo({ audio: sounds }, { audio: moved }, now)).toEqual({ value: now, left: 1 })
    expect(undo({ on: false }, { on: true }, { on: 'maybe' })).toEqual({ value: { on: 'maybe' }, left: 1 })
  })

  it('never takes another of the same sound for the one that changed', () => {
    const [before, after] = [[at('a.wav', 1), at('a.wav', 5)], [at('a.wav', 2), at('a.wav', 5)]]
    const now = [at('a.wav', 3), at('a.wav', 5)]
    expect(undo(before, after, now)).toEqual({ value: now, left: 1 })
    const swapped = [at('a.wav', 5), at('x.wav', 0), at('a.wav', 2)]
    expect(undo(before, after, swapped)).toEqual({ value: [at('a.wav', 5), at('x.wav', 0), at('a.wav', 1)], left: 0 })
  })

  it('takes back what it can of an edit of several things', () => {
    const now = [at('a.wav', 1), at('b.wav', 9)]
    expect(undo([at('a.wav', 0), at('b.wav', 1)], [at('a.wav', 1), at('b.wav', 2)], now)).toEqual({ value: [at('a.wav', 0), at('b.wav', 9)], left: 1 })
  })

  it('a value that is back already is no conflict', () => {
    expect(undo({ on: 1 }, { on: 2 }, { on: 1 })).toEqual({ value: { on: 1 }, left: 0 })
    expect(undo([], [at('a.wav', 0)], [])).toEqual({ value: [], left: 0 }) // it was removed, which is what undo is for
    const back = [at('b.wav', 1), at('a.wav', 0)] // removed here, put back there: not twice
    expect(undo(sounds, [at('b.wav', 1)], back)).toEqual({ value: back, left: 0 })
  })

  it('an added sound that was changed since stays', () => {
    const now = [at('a.wav', 0, { volume: 0.3 })]
    expect(undo([], [at('a.wav', 0)], now)).toEqual({ value: now, left: 1 })
  })

  it('a moved Scene goes back among new ones, and stays where someone else moved it', () => {
    expect(undo(['a', 'b', 'c'], ['b', 'c', 'a'], ['new', 'b', 'x', 'c', 'a', 'end'])).toEqual({ value: ['new', 'a', 'b', 'x', 'c', 'end'], left: 0 })
    const later = (now: string[]) => undo(['a', 'b', 'c', 'd'], ['b', 'c', 'd', 'a'], now)
    expect(later(['b', 'a', 'c', 'd'])).toEqual({ value: ['b', 'a', 'c', 'd'], left: 1 })
    expect(later(['b', 'c', 'd'])).toEqual({ value: ['b', 'c', 'd'], left: 1 }) // gone
    expect(later(['a', 'b', 'c', 'd'])).toEqual({ value: ['a', 'b', 'c', 'd'], left: 0 }) // back already
  })

  it('a name that became an object, or an object a name, is still the same Scene', () => {
    expect(undo(['a', 'b'], ['b', 'a'], ['b', { file: 'a', speed: 2 }])).toEqual({ value: [{ file: 'a', speed: 2 }, 'b'], left: 0 })
    expect(undo(['a'], [{ file: 'a', from: 1 }], [{ file: 'a', from: 1, speed: 2 }])).toEqual({ value: [{ file: 'a', speed: 2 }], left: 0 })
    expect(undo([{ file: 'a', from: 1, speed: 2 }], [{ file: 'a', speed: 2 }], ['a'])).toEqual({ value: [{ file: 'a', from: 1 }], left: 0 })
  })

  it('a split goes back whole or not at all, so no moment plays twice', () => {
    const now = [{ file: 'a', to: 1 }, { file: 'a', from: 1, speed: 2 }]
    expect(undo(['a'], [{ file: 'a', to: 1 }, { file: 'a', from: 1 }], now)).toEqual({ value: now, left: 2 })
    expect(undo(['a'], [{ file: 'a', to: 1 }, { file: 'a', from: 1 }], [{ file: 'a', to: 1 }])).toEqual({ value: [{ file: 'a', to: 1 }], left: 2 })
  })

  it('a second file: a Part the Agent added since stays, one it changed is left', () => {
    const edit = (now: unknown) => undo({}, { 'edits.json': { a: { title: { x: 4 } } } }, now)
    expect(edit({ 'edits.json': { a: { title: { x: 4 }, logo: { y: 1 } } } })).toEqual({ value: { 'edits.json': { a: { logo: { y: 1 } } } }, left: 0 })
    expect(edit({ 'edits.json': { a: { title: { x: 9 } } } })).toEqual({ value: { 'edits.json': { a: { title: { x: 9 } } } }, left: 1 })
  })

  it('a list that is something else now is left alone', () => {
    expect(undo({ audio: sounds }, { audio: moved }, { audio: 'none' })).toEqual({ value: { audio: 'none' }, left: 1 })
    expect(undo({ audio: sounds }, { audio: moved }, {})).toEqual({ value: {}, left: 1 })
  })
})

it('a file that leaves out what the app fills in takes the edit, and keeps what else it says', () => {
  // The app reads { file, start } as volume 1; its edit names the volume, the file on disk does not.
  const read = (e: any) => ({ file: e.file, start: e.start, volume: e.volume ?? 1 })
  const now = [{ file: 'a.wav', start: 0, mine: 'kept' }, { file: 'b.wav', start: 1 }]
  const edit = (to: unknown[]) => applyChanges(now, changesBetween(now.map(read), to)!, read)
  expect(edit([at('a.wav', 2), at('b.wav', 1)])).toEqual({ value: [{ file: 'a.wav', start: 2, mine: 'kept' }, { file: 'b.wav', start: 1 }], left: 0 })
  expect(edit([at('b.wav', 1)])).toEqual({ value: [{ file: 'b.wav', start: 1 }], left: 0 })
})
