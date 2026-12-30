import { expect, test } from 'vitest'
import { changesOf, keyed, movedIn, type FilmNow, type PartNow, type StripNow } from './changes'

const strip = (file: string, start: number, len = 2, over: Partial<StripNow> = {}): StripNow => ({ key: file, file, start, end: start + len, ...over })
const film = (over: Partial<FilmNow> = {}): FilmNow => ({ strips: [strip('a', 0), strip('b', 2), strip('c', 4)], parts: [], sounds: [], ...over })
const part = (id: string, values: PartNow['values'] = {}, over: Partial<PartNow> = {}): PartNow => ({ key: `a #${id}`, strip: 'a', file: 'a', id, lane: 'type', label: values.text ?? id, from: 0, to: 1, values: { x: 0, y: 0, w: 10, h: 10, text: 'Hi', color: '#fff', ...values }, ...over })
const parts = (...list: PartNow[]) => film({ parts: list })

test('the same film twice has no changes', () => {
  expect(changesOf(parts(part('t')), parts(part('t')))).toEqual([])
})

test('a Scene moved is that one Scene, not all that made room for it', () => {
  expect(movedIn(['a', 'b', 'c', 'd'], ['c', 'a', 'b', 'd'])).toEqual(['c'])
  expect(movedIn(['a', 'b', 'c', 'd'], ['b', 'c', 'd', 'a'])).toEqual(['a'])
  expect(movedIn(['a', 'b'], ['a', 'x', 'b'])).toEqual([])
  expect(changesOf(film(), film({ strips: [strip('c', 0), strip('a', 2), strip('b', 4)] }))).toEqual([{ on: 'strip', key: 'c', kind: 'moved' }])
})

test('a Scene that is new, gone, longer or cut at its start', () => {
  expect(changesOf(film(), film({ strips: [strip('a', 0), strip('b', 2, 3), strip('d', 5)] }))).toEqual([
    { on: 'strip', key: 'c', kind: 'removed' },
    { on: 'strip', key: 'b', kind: 'cut', end: 'end', by: 1 },
    { on: 'strip', key: 'd', kind: 'added' },
  ])
  expect(changesOf(film(), film({ strips: [strip('a', 0, 1.5, { from: 0.5 }), strip('b', 1.5), strip('c', 3.5)] }))).toEqual([{ on: 'strip', key: 'a', kind: 'cut', end: 'start', by: -0.5 }])
})

test('the Parts of a Scene that came or went are no changes of their own', () => {
  const of = (file: string) => ({ ...part('t'), key: `${file} #t`, strip: file, file })
  expect(changesOf(film({ parts: [of('c')] }), film({ strips: [strip('a', 0), strip('b', 2), strip('d', 4)], parts: [of('d')] })).map((c) => c.on)).toEqual(['strip', 'strip'])
})

test('a Part: moved, longer, other words, another colour, elsewhere in the picture', () => {
  const kinds = (values: PartNow['values'], over: Partial<PartNow> = {}) => changesOf(parts(part('t')), parts(part('t', values, over)))
  const on = { on: 'part', key: 'a #t' }
  expect(kinds({}, { from: 0.5, to: 1.5 })).toEqual([{ ...on, kind: 'moved' }])
  expect(kinds({}, { to: 1.5 })).toEqual([{ ...on, kind: 'cut', end: 'end', by: 0.5 }])
  expect(kinds({ text: 'Hello' })).toEqual([{ ...on, kind: 'words', was: 'Hi', now: 'Hello' }])
  expect(kinds({ color: '#FFF' })).toEqual([])
  expect(kinds({ color: '#f00' })).toEqual([{ ...on, kind: 'colour', was: '#fff', now: '#f00' }])
  expect(kinds({ x: 40 })).toEqual([{ ...on, kind: 'place', sized: false }])
  expect(kinds({ w: 40, text: 'Yo' }).map((c) => c.kind)).toEqual(['place', 'words'])
  expect(kinds({ opacity: 0.5 })).toEqual([{ ...on, kind: 'other' }])
})

test('a Part without an id that got other words is still that Part', () => {
  const old = (label: string, from = 0): PartNow => ({ key: `a type ${label}`, strip: 'a', file: 'a', lane: 'type', label, from, to: from + 1 })
  expect(changesOf(parts(old('Hi'), old('there', 1)), parts(old('Hello'), old('there', 1)))).toEqual([{ on: 'part', key: 'a type Hello', kind: 'words', was: 'Hi', now: 'Hello' }])
  expect(changesOf(parts(old('Hi')), parts(old('Later', 3))).map((c) => c.kind)).toEqual(['removed', 'added'])
})

test('a sound moved, cut or louder', () => {
  const sound = (over = {}) => film({ sounds: [{ key: 'v.wav', file: 'v.wav', start: 0, volume: 1, ...over }] })
  expect(changesOf(sound(), sound({ start: 2 }))).toEqual([{ on: 'sound', key: 'v.wav', kind: 'moved' }])
  expect(changesOf(sound(), sound({ to: 2 })).map((c) => c.kind)).toEqual(['cut'])
  expect(changesOf(sound(), sound({ volume: 0.5 })).map((c) => c.kind)).toEqual(['other'])
})

test('entries that are alike get names of their own', () => {
  expect(keyed(['a', 'b', 'a'], (x) => x)).toEqual(['a', 'b', 'a ~1'])
})

test('a Part drawn in another way counts, unless more of it changed', () => {
  const [was, now] = [parts(part('t'), part('u')), parts(part('t'), part('u', { x: 5 }))]
  expect(changesOf(was, now, () => true)).toEqual([{ on: 'part', key: 'a #t', kind: 'drawn' }, { on: 'part', key: 'a #u', kind: 'place', sized: false }])
  expect(changesOf(was, now, (p) => p.id === 'none')).toHaveLength(1)
})
