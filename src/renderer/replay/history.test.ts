import { expect, test, vi } from 'vitest'
import type { FilmPart } from '../viewer/parts'
import { wireHistory } from './history'
import { filmNow, type History } from './story'

const part = (id: string, from: number): FilmPart => ({ lane: 'type', id, label: id, from, to: from + 1, start: from, end: from + 1, file: 'a.html', scene: 0, firstFrame: 0, endFrame: 1, begins: true })
const film = (...parts: FilmPart[]) => filmNow([{ file: 'a.html', start: 0, end: 9 }], parts, () => undefined, [])
const settle = () => new Promise((r) => setTimeout(r, 5))
const wired = (first: ReturnType<typeof film> | null, more: { begun?: boolean; read?: () => Promise<unknown>; page?: (file: string) => Promise<string>; write?: (h: History) => Promise<void> } = {}) => {
  const box = { film: first }
  const write = vi.fn(more.write ?? (async () => {}))
  return { box, write, making: wireHistory({ begun: more.begun ?? false, film: () => box.film, page: more.page ?? (async () => ''), read: more.read ?? (async () => null), write }) }
}

test('a film that is only opened has nothing written into its folder', async () => {
  const { making, write } = wired(film(part('a', 1)))
  making.saw()
  making.saw()
  await settle()
  expect(write).not.toHaveBeenCalled()
  expect(making.story()).toBeNull()
})

test('each save is put down with who made it, and the word for one is not kept for the next', async () => {
  const { box, making, write } = wired(film(part('a', 1)))
  making.saw()
  making.is('check')
  box.film = film(part('a', 2))
  making.saw()
  box.film = film(part('a', 3))
  making.saw()
  await settle()
  expect(write.mock.lastCall![0].saves.map((s) => s.by)).toEqual(['check', 'hand'])
  expect(making.story()!.fixes.length).toBeGreaterThan(0)
})

test('a Scene that does not open is no change, and a disk that fails stops nothing', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { box, making, write } = wired(film(part('a', 1)), { read: () => Promise.reject(new Error('no')), write: () => Promise.reject(new Error('full')) })
  making.saw()
  box.film = null
  making.saw()
  expect(making.story()).toBeNull()
  box.film = film(part('a', 1), part('b', 4))
  making.saw()
  await settle()
  expect(write).toHaveBeenCalledTimes(1)
  expect(making.story()!.came.get('a.html #b')).toBe(1)
  quiet.mockRestore()
})

test('it goes on from what was kept', async () => {
  const first = wired(film(part('a', 1)), { begun: true })
  first.making.saw()
  await settle()
  const kept = JSON.parse(JSON.stringify(first.write.mock.lastCall![0]))
  const next = wired(film(part('a', 1), part('b', 4)), { read: async () => kept })
  next.making.saw()
  await settle()
  expect(next.making.story()!.came).toEqual(new Map([['a.html', 1], ['a.html #a', 1], ['a.html #b', 2]]))
})

test('a save that only draws a Part is put down, with the page as it was at that save', async () => {
  let text = '// draw.a'
  const { making, write } = wired(film(part('a', 1)), { page: async () => text, begun: true })
  making.saw()
  await settle()
  text = 'draw.a = () => 1'
  making.saw()
  await settle()
  expect(write.mock.lastCall![0].saves.map((s) => s.drew)).toEqual([[], ['a.html #a']])
})
