import { expect, test } from 'vitest'
import type { FilmPart } from '../viewer/parts'
import { asHistory, drawsOf, filmNow, MOST_BYTES, MOST_FIXES, MOST_SAVES, MOST_THINGS, saveOf, storyOf, withFilm, type History } from './story'

// How a film was made, and what a Replay build may say of it (ADR 0026)
const rows = [{ file: 'one.html', start: 0, end: 10 }]
const word = (id: string, from: number, more: Partial<FilmPart> = {}): FilmPart => ({ lane: 'type', id, label: id.toUpperCase(), from, to: from + 2, start: from, end: from + 2, file: 'one.html', scene: 0, firstFrame: 0, endFrame: 1, begins: true, box: { x: 100, y: 200, w: 300, h: 80 }, ...more })
const now = (...parts: FilmPart[]) => filmNow(rows, parts, (p) => ({ ...p.box, text: p.label, color: p.color }), [])
const wide = (w: number) => ({ box: { x: 100, y: 200, w, h: 80 } })
const made = (...films: ReturnType<typeof now>[]) => films.reduce<History | null>((h, f, i) => withFilm(h, f, 'ai', i, true), null)!

test('each save keeps what came, went and got another value, by whom and when', () => {
  const was = now(word('plant', 1), word('pot', 3))
  expect(saveOf(was, now(word('plant', 1, wide(200)), word('fish', 5)), 'check', 77)).toEqual({
    at: 77, by: 'check', came: ['one.html #fish'], gone: ['one.html #pot'], fixed: [{ key: 'one.html #plant', what: 'size', was: [300, 80], now: [200, 80] }], drew: [], redrew: [],
  })
  expect(saveOf(was, was, 'ai', 1)).toBeNull()
})

test('a film KapeCut did not see begin: what was there is known to have been there, and nothing more', () => {
  const h = withFilm(null, now(word('plant', 1)), 'ai', 1)!
  expect(h.saves).toEqual([])
  expect(storyOf(h, h.film)).toBeNull()
  const next = withFilm(h, now(word('plant', 1), word('fish', 5)), 'ai', 2)!
  expect([...storyOf(next, next.film)!.came]).toEqual([['one.html', 0], ['one.html #plant', 0], ['one.html #fish', 1]])
})

test('corrections are told in their order, each once, with who made it', () => {
  let h = made(now(word('plant', 1, wide(420))))
  h = withFilm(h, now(word('plant', 1, wide(360))), 'check', 2)!
  h = withFilm(h, now(word('plant', 1.5, wide(300))), 'hand', 3)!
  const says = storyOf(h, h.film)!.fixes.map((f) => f.says)
  expect(says[0]).toBe('PLANT from 420 to 360 px after the check')
  expect(says.slice(1).sort()).toEqual(['PLANT ends 3.00s to 3.50s by hand', 'PLANT from 360 to 300 px by hand', 'PLANT starts 1.00s to 1.50s by hand'])
})

test('a value that was put back is no correction', () => {
  const h = made(now(word('plant', 1, wide(420))), now(word('plant', 1, wide(200))), now(word('plant', 1, wide(420))))
  expect(h.saves).toHaveLength(3)
  expect(storyOf(h, h.film)!.fixes).toEqual([])
})

test('nothing is said of a value that is not the one the film has', () => {
  const h = made(now(word('plant', 1, wide(420))), now(word('plant', 1, wide(300))))
  expect(storyOf(h, h.film)!.fixes).toHaveLength(1)
  expect(storyOf(h, now(word('plant', 1, wide(250))))!.fixes).toEqual([])
})

test('what was taken out is told by its name, and what comes again begins anew', () => {
  const h = made(now(word('plant', 1), word('fish', 5, wide(400))), now(word('plant', 1), word('fish', 5)), now(word('plant', 1)))
  expect(storyOf(h, h.film)!.gone).toEqual([{ save: 3, name: 'fish' }])
  const again = withFilm(h, now(word('plant', 1), word('fish', 5)), 'ai', 9)!
  expect(storyOf(again, again.film)).toMatchObject({ gone: [], fixes: [] })
  expect(storyOf(again, again.film)!.came.get('one.html #fish')).toBe(4)
})

test('it stays small: old saves are only known to have been, and a huge film has none', () => {
  let h: History | null = null
  for (let i = 0; i < 400; i++) h = withFilm(h, now(...Array.from({ length: 20 }, (_, k) => word(`p${k}`, 1, wide(100 + ((i * 7 + k) % 300))))), 'ai', i, true)
  expect(h!.saves.length).toBeLessThanOrEqual(MOST_SAVES)
  expect(h!.saves.reduce((n, s) => n + s.fixed.length, 0)).toBeLessThanOrEqual(MOST_FIXES)
  expect(JSON.stringify(h).length).toBeLessThan(MOST_BYTES / 4)
  expect(h!.base).toContain('one.html #p3')
  expect(asHistory(JSON.parse(JSON.stringify(h)))).toEqual(JSON.parse(JSON.stringify(h)))
  expect(withFilm(null, now(...Array.from({ length: MOST_THINGS + 1 }, (_, k) => word(`p${k}`, 1))), 'ai', 1, true)).toBeNull()
})

test('a file anyone can write: what is no history is none, and what is wrong in one is left out', () => {
  const h = JSON.parse(JSON.stringify(made(now(word('plant', 1, wide(420))), now(word('plant', 1)))))
  for (const bad of [null, 3, 'x', [], {}, { ...h, version: 2 }, { ...h, film: null }, { ...h, film: { ...h.film, parts: [{ key: 'a' }] } }, { ...h, film: { ...h.film, strips: 'no' } }]) expect(asHistory(bad)).toBeNull()
  const odd = { ...h, saves: [...h.saves, null, { at: 'x', by: 'ai' }, { at: 1, by: 'nobody' }, { at: 1, by: 'ai', came: [3, 'ok'], gone: 'no', fixed: [{ key: 'a', what: 'size', was: 'x', now: [1, 2] }, { key: 'a', what: 'nothing', was: 1, now: 2 }] }] }
  expect(asHistory(odd)!.saves.slice(h.saves.length)).toEqual([{ at: 1, by: 'ai', came: ['ok'], gone: [], fixed: [], drew: [], redrew: [] }])
})

const page = (...ids: string[]) => new Map([['one.html', ids.map((id) => `draw.${id.replace('!', '')} = () => fill(${id.length})`).join('\n')]])

test('a film saved in steps: its Parts come first, then which of them each save drew, and which it drew again', () => {
  const film = now(word('plant', 1), word('pot', 3), word('fish', 5))
  let h = withFilm(null, film, 'ai', 1, true, drawsOf(page('plant')))
  h = withFilm(h, film, 'ai', 2, true, drawsOf(page('plant', 'pot')))
  h = withFilm(h, film, 'check', 3, true, drawsOf(page('plant!', 'pot', 'fish')))
  expect(h!.saves.map((s) => [s.came.length, s.drew, s.redrew])).toEqual([[4, [], []], [0, ['one.html #pot'], []], [0, ['one.html #fish'], ['one.html #plant']]])
  const story = storyOf(asHistory(JSON.parse(JSON.stringify(h))), film)!
  expect(story.drew.map((d) => [d.key, d.save, d.again, d.by])).toEqual([['one.html #pot', 2, false, 'ai'], ['one.html #fish', 3, false, 'check'], ['one.html #plant', 3, true, 'check']])
  // KapeCut closed and opened again: the same page is no new drawing
  expect(withFilm(asHistory(JSON.parse(JSON.stringify(h))), film, 'ai', 4, false, drawsOf(page('plant!', 'pot', 'fish')))!.saves).toHaveLength(3)
  // and one that could not be read is no change
  expect(withFilm(h, film, 'ai', 4, false, undefined)!.saves).toHaveLength(3)
})
