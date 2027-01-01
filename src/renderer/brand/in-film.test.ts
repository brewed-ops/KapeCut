import { expect, test } from 'vitest'
import { contrast, readStyle } from '../captions/captions'
import { LOOKS, lookOf, valuesOf } from '../over/looks'
import { readOver, type OverItem } from '../over/over'
import { VALUES } from '../viewer/edits'
import { covered, PLATFORMS } from '../zone/zone'
import { NEW_BRAND, type Brand } from './brand'
import { captionsBegin, colourNames, logoEntry, logosOf, looksIn, toBrand } from './in-film'

const [TALL, WIDE, SQUARE] = [{ w: 1080, h: 1920 }, { w: 1920, h: 1080 }, { w: 1080, h: 1080 }]
const brand: Brand = {
  ...NEW_BRAND, name: 'Corner Cafe',
  logos: { dark: { file: 'logo-aaaaaaaaaaaa.png', clear: true }, light: { file: 'logo-bbbbbbbbbbbb.svg', clear: true } },
  colours: [{ hex: '#ffffff', use: 'ground' }, { hex: '#1b4d3e', use: 'words' }, { hex: '#fff4e0', use: 'words' }, { hex: '#ff5722', use: 'accent' }],
  fonts: { headline: { family: 'House Sans', file: 'font-cccccccccccc.woff2' }, text: { family: 'Figtree' } },
  captions: 'tile',
}
const look = (id: string, of: Brand | null = brand) => looksIn(of).find((l) => l.id === id)!.values

test('without a Brand the looks and the captions are the very same', () => {
  expect(looksIn(null)).toBe(LOOKS)
  expect(captionsBegin(null, {})).toEqual({ look: 'lit' })
  expect(captionsBegin(null, { look: 'box', at: 'high' })).toEqual({ look: 'box', at: 'high' })
})

test('new words have the font for their size and the colours: on a box those of its ground, over a picture the lightest', () => {
  expect(look('title')).toMatchObject({ font: 'House Sans', weight: 400, color: '#fff4e0', accent: '#ff5722' })
  expect(look('box')).toMatchObject({ font: 'Figtree', color: '#1b4d3e', ground: '#ffffff' })
  expect(look('rect')).toMatchObject({ color: '#ff5722' })
})

test('words read on their own box and edge, whatever the colours', () => {
  for (const colours of [brand.colours, [{ hex: '#111111', use: 'words' }], [{ hex: '#ffd84d', use: 'accent' }], [{ hex: '#223344', use: 'ground' }], []] as Brand['colours'][])
    for (const { id, kind, values: v } of looksIn({ ...brand, colours })) {
      if (kind !== 'words') continue
      const ink = v.color ?? '#ffffff'
      if (v.ground && v.form !== 'step') expect(contrast(ink, v.ground), `${id} on its box`).toBeGreaterThan(4.5)
      if (v.form === 'step') expect(contrast(v.accent!, v.ground!), 'the number').toBeGreaterThan(3)
      if (v.edge) expect(contrast(ink, v.edge), `${id} and its edge`).toBeGreaterThan(3)
    }
})

test('each look is still found by its values, and all of them are good ones', () => {
  for (const l of looksIn(brand)) {
    const values = valuesOf(l, TALL)
    expect(lookOf(l.kind, { ...values, size: 5 }, looksIn(brand))?.id).toBe(l.id)
    for (const [name, value] of Object.entries(values)) expect(VALUES.get(name)![0](value), `${l.id} ${name}`).toBe(true)
  }
})

test('a Brand that names no colour leaves those of the look', () => {
  const none = { ...brand, colours: [] }
  expect(look('price', none)).toMatchObject({ ground: '#ffd84d', color: '#141210', font: 'House Sans' })
  expect(look('rect', none)).toEqual(look('rect', null))
})

test('what is there gets them too: only what differs, by its size in this film', () => {
  const items = readOver([
    { id: 'words-1', kind: 'words', text: 'Big', from: 0, to: 2, x: 0, y: 0, w: 300, h: 100, size: 40 },
    { id: 'words-2', kind: 'words', text: 'small', from: 0, to: 2, x: 0, y: 0, w: 300, h: 100, size: 20, font: 'Figtree', weight: 700, color: '#fff4e0', accent: '#ff5722' },
    { id: 'shape-1', kind: 'shape', from: 0, to: 2, x: 0, y: 0, w: 30, h: 10, color: '#00ff00' },
    { id: 'picture-1', kind: 'picture', file: 'a.png', from: 0, to: 2, x: 0, y: 0, w: 30, h: 10 },
  ]).items as OverItem[]
  expect(toBrand(items, brand, { w: 360, h: 640 })).toEqual({
    'words-1': { font: 'House Sans', color: '#fff4e0', accent: '#ff5722' },
    'shape-1': { color: '#ff5722' },
  })
})

test('captions begin with the Brand’s look, font and colours; how they were when they were taken off wins', () => {
  const first = captionsBegin(brand, {})
  expect(first).toEqual({ look: 'tile', font: 'Figtree', color: '#1b4d3e', ground: '#ffffff', accent: '#ff5722' })
  expect(readStyle(first)).toMatchObject({ look: 'tile', font: 'Figtree' })
  expect(captionsBegin(brand, { look: 'box', at: 'high' })).toEqual({ look: 'box', at: 'high' })
})

test('the logos are named by the ground they are for, one file once', () => {
  expect(logosOf(brand)).toEqual([{ file: 'brand/logo-aaaaaaaaaaaa.png', says: 'Logo for dark grounds', on: 'dark' }, { file: 'brand/logo-bbbbbbbbbbbb.svg', says: 'Logo for light grounds', on: 'light' }])
  expect(logosOf({ ...brand, logos: { dark: brand.logos.dark } })).toEqual([{ file: 'brand/logo-aaaaaaaaaaaa.png', says: 'Logo', on: 'dark' }])
  expect(logosOf({ ...brand, logos: { dark: brand.logos.dark, light: brand.logos.dark } })).toHaveLength(1)
  expect(logosOf(null)).toEqual([])
})

test('a logo of any shape lies whole in the safe zone, as it is, for the whole film', () => {
  const all = PLATFORMS.map((p) => p.id)
  for (const size of [TALL, WIDE, SQUARE, { w: 360, h: 640 }]) for (const [width, height] of [[400, 100], [100, 100], [80, 400], [3000, 90]]) for (const platforms of [[], all, [all[0]]]) {
    const { items: [item], problems } = readOver([logoEntry({ file: 'brand/logo-aaaaaaaaaaaa.png', width, height }, size, platforms, 12, 'picture-1')])
    expect(problems).toEqual([])
    const box = { x: Number(item.x), y: Number(item.y), w: Number(item.w), h: Number(item.h) }
    expect(covered(box, platforms.length ? platforms : all, size)).toEqual([])
    expect(box.x >= size.w * 0.02 && box.y >= size.h * 0.02 && box.x + box.w <= size.w * 0.98 && box.y + box.h <= size.h * 0.98).toBe(true)
    expect(Math.abs(box.w / box.h / (width / height) - 1)).toBeLessThan(0.001)
    expect([item.from, item.to]).toEqual([0, 12])
  }
})

test('a colour is named by what it is for', () => {
  expect(colourNames(brand)[3]).toEqual({ hex: '#ff5722', name: '#ff5722, accent' })
  expect(colourNames({ ...brand, colours: [{ hex: '#ffffff', use: 'ground' }, { hex: '#ffffff', use: 'words' }] })).toEqual([{ hex: '#ffffff', name: '#ffffff, ground and words' }])
})
