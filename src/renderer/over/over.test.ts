import { expect, test } from 'vitest'
import { VALUES, type SceneEdits } from '../viewer/edits'
import { partMove, timesBack } from '../timeline/part-times'
import { boxOf, entryOf, LOOKS, lookOf, pictureEntry, restyled, valuesOf } from './looks'
import { freshId, overClock, overParts, readOver, usedOf, withHand } from './over'

const [TALL, WIDE] = [{ w: 1080, h: 1920 }, { w: 1920, h: 1080 }]
const words = { id: 'words-1', kind: 'words', text: 'Hello', from: 1, to: 3, x: 100, y: 200, w: 800, h: 300 }

test('an entry gets every value it can have, so all of it can be changed by hand', () => {
  const { items: [item], problems } = readOver([words])
  expect(problems).toEqual([])
  expect(item).toMatchObject({ lane: 'type', text: 'Hello', opacity: 1, turn: 0, font: 'Archivo Black', in: 'none', shadow: 0 })
})
test('a broken entry is left out with a reason, a broken value has the usual one, and the rest stays', () => {
  const { items, problems } = readOver([words, words, null, { ...words, id: 'b', kind: 'smoke' }, { ...words, id: 'c', from: 3 }, { id: 'd', kind: 'picture', file: '../x.png', from: 0, to: 1, x: 0, y: 0, w: 1, h: 1 }, { ...words, id: 'e', color: 'red' }])
  expect(items.map((i) => i.id)).toEqual(['words-1', 'e'])
  expect(items[1].color).toBe('#ffffff')
  expect(problems).toHaveLength(6)
  expect(readOver('no').problems).toHaveLength(1)
  expect(readOver(undefined)).toEqual({ items: [], problems: [] })
})
test('a clip whose speaker is cut out has that file and its seconds; one that makes no sense leaves the clip as it is, with a reason', () => {
  const clip = { id: 'clip-1', kind: 'clip', file: 'footage/a.mp4', from: 0, to: 4, x: 0, y: 0, w: 100, h: 100 }
  const cut = { file: 'footage/a.cut-out.webm', from: 1, to: 5 }
  expect(readOver([{ ...clip, cut }])).toMatchObject({ items: [{ file: clip.file, cut }], problems: [] })
  expect(readOver([{ ...clip, cut: { ...cut, fps: 15 } }]).items[0].cut).toEqual({ ...cut, fps: 15 })
  for (const wrong of ['a.webm', { ...cut, file: '../a.webm' }, { ...cut, from: 'x' }, { ...cut, to: 1 }]) {
    const { items: [item], problems } = readOver([{ ...clip, cut: wrong }])
    expect([item.file, 'cut' in item, problems.length]).toEqual([clip.file, false, 1])
  }
})
test('the film uses of a clip what is seen of it: up to its own end and that of the film, at its speed', () => {
  const { items: [clip] } = readOver([{ id: 'clip-1', kind: 'clip', file: 'footage/a.mp4', from: 2, to: 6, start: 1, x: 0, y: 0, w: 100, h: 100 }])
  expect(usedOf(clip, 20, 30)).toEqual({ from: 1, to: 5, speed: 1 })
  expect(usedOf(clip, 5, 30)).toEqual({ from: 1, to: 4, speed: 1 })
  expect(usedOf(clip, 20, 3)).toEqual({ from: 1, to: 3, speed: 1 })
  expect(usedOf({ ...clip, speed: 2 }, 20, 30)).toEqual({ from: 1, to: 9, speed: 2 })
  expect(usedOf({ ...clip, start: 50 }, 20, 30)).toEqual({ from: 29.9, to: 30, speed: 1 }) // only its last picture
})
test('the hand edits lie over it, and one that is wrong is skipped', () => {
  const [now] = withHand(readOver([words]).items, { 'words-1': { color: '#ff0000', shadow: 9 } }, TALL)
  expect(now).toMatchObject({ color: '#ff0000', shadow: 0 })
})
test('its Part is on from its from to its to, in the film', () => {
  const part = { id: 'a', lane: 'type' as const, label: 'Hello', from: 1, to: 9 }
  expect(overParts([part], 4, 30)).toEqual([expect.objectContaining({ start: 1, end: 4, firstFrame: 30, endFrame: 120, scene: -1 })])
  expect(overParts([part], 1, 30)).toEqual([])
  expect(overClock(4, 30).at(1 + 1e-9)).toBe(1)
})
test('each look is good values and lies inside the film, tall or wide', () => {
  for (const size of [TALL, WIDE]) for (const look of LOOKS) {
    for (const [name, value] of Object.entries(valuesOf(look, size))) expect(VALUES.get(name)![0](value), `${look.id} ${name}`).toBe(true)
    const box = boxOf(look, size)
    expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= size.w && box.y + box.h <= size.h, look.id).toBe(true)
    const entry = entryOf(look, size, 2, 10, 'x')
    expect(readOver([entry]).problems, look.id).toEqual([])
    expect(lookOf(look.kind, { ...valuesOf(look, size), size: 5 })?.id).toBe(look.id)
    expect(restyled(look, size)).not.toHaveProperty('text')
  }
})
test('one added at the end of the film is still seen, and none runs past it', () => {
  const entry = entryOf(LOOKS[0], TALL, 10, 10, 'x')
  expect(entry).toMatchObject({ from: 9, to: 10 })
  expect(pictureEntry({ file: 'logo.png', width: 400, height: 200, seconds: 0 }, TALL, 0, 3, 'p')).toMatchObject({ kind: 'picture', from: 0, to: 3, w: 454, h: 227 })
})
test('a name is not used twice', () => expect(freshId('words', ['words-1', 'words-3'])).toBe('words-2'))

test('a clip whose start is trimmed shows what it showed at each moment, at any speed, and gets it back when it is pulled out again', () => {
  for (const speed of [1, 2]) {
    const { items: [own] } = readOver([{ id: 'clip-1', kind: 'clip', file: 'footage/a.mp4', from: 10, to: 15, x: 0, y: 0, w: 100, h: 100, start: 1, speed }])
    const drag = (item: typeof own) => partMove([{ file: 'over', id: item.id, from: item.from, to: item.to, moving: item, speed, clock: overClock(20, 30) }], 'from', 30)
    const after = (item: typeof own, by: number) => withHand([own], drag(item).changes(by).over as SceneEdits, TALL)[0]
    const shows = (v: typeof own, t: number) => (v.start ?? 0) + (t - v.from) * speed // needs() in kc-parts.js
    const cut = after(own, 2)
    expect(cut).toMatchObject({ from: 12, start: 1 + 2 * speed })
    expect(shows(cut, 13)).toBeCloseTo(shows(own, 13))
    expect(after(cut, -2)).toEqual(own)
    // No further out than the clip has something to show.
    expect(after(cut, drag(cut).near(-99)).start).toBeCloseTo(0, 1)
    expect(shows(after(cut, drag(cut).near(-99)), 13)).toBeCloseTo(shows(own, 13))
    expect(timesBack(cut, own)).toEqual({ from: null, to: null, start: null })
  }
})
