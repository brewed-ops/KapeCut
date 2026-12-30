import { expect, test } from 'vitest'
import { find, kindsOf } from './find'
import type { ListedTemplate } from './template'

const t = (id: string, kinds: string[], more: Partial<ListedTemplate> = {}): ListedTemplate =>
  ({ id, name: id, line: '', kinds, goodFor: '', bring: '', colors: ['#fff'], formats: ['9:16'], standIn: false, own: false, ...more })
const all = [t('Loud', ['ad'], { goodFor: 'Launches' }), t('Paper', ['story', 'ad'], { line: 'Torn paper, one huge word' }), t('Steps', ['how-to'], { bring: 'Caf\u00e9 photos' })]
const ids = (kind: string, words: string) => find(all, kind, words).map((x) => x.id)

test('the kinds come from the Templates, the most used first, then by name', () => {
  expect(kindsOf(all)).toEqual(['ad', 'how-to', 'story'])
  expect(kindsOf([])).toEqual([])
})

test('a kind and the search narrow the wall together; no kind is all of them', () => {
  expect(ids('', '')).toEqual(['Loud', 'Paper', 'Steps'])
  expect(ids('ad', '')).toEqual(['Loud', 'Paper'])
  expect(ids('ad', 'paper')).toEqual(['Paper'])
  expect(ids('how-to', 'paper')).toEqual([])
})

test('the search finds every word, in any order, anywhere on the card, whatever its case or accents', () => {
  expect(ids('', '  HUGE torn ')).toEqual(['Paper'])
  expect(ids('', 'launch')).toEqual(['Loud'])
  expect(ids('', 'how')).toEqual(['Steps'])
  expect(ids('', 'cafe')).toEqual(['Steps'])
  expect(ids('', 'torn metal')).toEqual([])
})
