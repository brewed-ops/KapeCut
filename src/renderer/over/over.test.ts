import { expect, test } from 'vitest'
import { VALUES } from '../viewer/edits'
import { boxOf, entryOf, LOOKS, lookOf, pictureEntry, restyled, valuesOf } from './looks'
import { freshId, overClock, overParts, readOver, withHand } from './over'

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
