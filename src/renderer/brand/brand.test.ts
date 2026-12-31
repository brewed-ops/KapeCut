import { expect, test } from 'vitest'
import { readStyle } from '../captions/captions'
import { captionsOf, coloursIn, hardToRead, hexOf, logoOn, mainColours, NEW_BRAND, type Brand, type Use } from './brand'

const brand = (...colours: [string, Use][]): Brand => ({ ...NEW_BRAND, name: 'Acme', colours: colours.map(([hex, use]) => ({ hex, use })) })

test('a colour as people type it', () => {
  expect(['#FF5722', 'ff5722', ' #f52 ', 'red', '#12345', '', '#ff572280'].map(hexOf)).toEqual(['#ff5722', '#ff5722', '#ff5522', undefined, undefined, undefined, undefined])
})

test('words that nobody can read on the ground are named', () => {
  expect(hardToRead(brand(['#ffffff', 'ground'], ['#111111', 'words'], ['#ffee00', 'accent']))).toEqual([])
  expect(hardToRead(brand(['#ffffff', 'ground'], ['#ffee00', 'words']))).toEqual(['#ffee00 is hard to read on #ffffff'])
  // 4.5 to one is the line: #767676 is the lightest grey that reads on white
  expect(hardToRead(brand(['#ffffff', 'ground'], ['#767676', 'words']))).toEqual([])
  expect(hardToRead(brand(['#ffffff', 'ground'], ['#777777', 'words']))).toHaveLength(1)
})

test('a dark and a light ground, each with its own words, is no fault; words that fit neither are', () => {
  const two: [string, Use][] = [['#101010', 'ground'], ['#fafafa', 'ground'], ['#ffffff', 'words'], ['#000000', 'words']]
  expect(hardToRead(brand(...two))).toEqual([])
  expect(hardToRead(brand(['#101010', 'ground'], ['#fafafa', 'ground'], ['#ffffff', 'words']))).toEqual(['No colour for words reads on #fafafa'])
  expect(hardToRead(brand(['#101010', 'ground'], ['#ffffff', 'words'], ['#222222', 'words']))).toEqual(['#222222 is hard to read on #101010'])
})

test('without colours, or with half of them, there is still a set to draw with that reads', () => {
  expect(mainColours(brand())).toEqual({ ground: '#111111', words: '#ffffff', accent: '#ffffff' })
  expect(mainColours(brand(['#ffffff', 'ground']))).toEqual({ ground: '#ffffff', words: '#000000', accent: '#000000' })
  expect(mainColours(brand(['#ffffff', 'ground'], ['#eeeeee', 'words'], ['#222222', 'words'], ['#ff0000', 'accent']))).toEqual({ ground: '#ffffff', words: '#222222', accent: '#ff0000' })
})

test('the logo is the one for that ground, else the one there is', () => {
  const [dark, light] = [{ file: 'logo-aaaaaaaaaaaa.png', clear: true }, { file: 'logo-bbbbbbbbbbbb.png', clear: true }]
  const both = { ...NEW_BRAND, logos: { dark, light } }
  expect([logoOn(both, '#101010'), logoOn(both, '#ffffff')]).toEqual([dark, light])
  expect(logoOn({ ...NEW_BRAND, logos: { dark } }, '#ffffff')).toEqual(dark)
  expect(logoOn(NEW_BRAND, '#ffffff')).toBeUndefined()
})

test('captions have the look, the font for text and the colours, in the words of project.json', () => {
  const own: Brand = { ...brand(['#0a0a0a', 'ground'], ['#ffffff', 'words'], ['#ff5722', 'accent']), captions: 'tile', fonts: { headline: { family: 'Archivo' }, text: { family: '3270 Nerd', file: 'font-aaaaaaaaaaaa.ttf' } } }
  expect(readStyle(captionsOf(own))).toMatchObject({ look: 'tile', color: '#ffffff', ground: '#0a0a0a', accent: '#ff5722', font: '"3270 Nerd"' })
  expect(captionsOf({ ...own, captions: '' })).not.toHaveProperty('look')
  // A Brand that names no colour leaves the look its own
  expect(readStyle(captionsOf({ ...NEW_BRAND, captions: 'lit' }))).toMatchObject({ color: '#ffffff', accent: '#ffd23f' })
})

const pixels = (...runs: [r: number, g: number, b: number, a: number, count: number][]) => new Uint8ClampedArray(runs.flatMap(([r, g, b, a, n]) => Array.from({ length: n }, () => [r, g, b, a]).flat()))
test('a logo gives its colours, the most used first: no clear pixel, no edge, no near twin, six at most', () => {
  expect(coloursIn(pixels([0, 0, 0, 0, 5000], [255, 87, 34, 255, 600], [252, 90, 36, 255, 80], [16, 16, 16, 255, 300], [130, 50, 20, 255, 3], [255, 87, 34, 90, 900]))).toEqual(['#ff5722', '#101010'])
  const eight = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? 255 : 0, i & 2 ? 255 : 0, i & 4 ? 255 : 0, 255, 100 + i] as [number, number, number, number, number])
  expect(coloursIn(pixels(...eight))).toHaveLength(6)
  expect(coloursIn(pixels([9, 9, 9, 0, 50]))).toEqual([])
})
