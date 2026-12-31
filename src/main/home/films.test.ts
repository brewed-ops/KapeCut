import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { HomeFilm, StillJob, StillMade } from '../../renderer/home/film'
import { addRecent, recentProjects, removeRecent } from '../recent-projects'
import { knownProjects } from '../trust'
import { homeFilms } from './films'

let root: string
let data: string
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-home-')))
  mkdirSync((data = join(root, 'data')))
})
afterEach(() => (vi.restoreAllMocks(), rmSync(root, { recursive: true, force: true, maxRetries: 5 })))

const film = (name: string, json: object | string = { size: { w: 200, h: 200 }, scenes: ['a.html'] }) => {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'project.json'), typeof json === 'string' ? json : JSON.stringify(json))
  writeFileSync(join(dir, 'a.html'), 'a')
  return dir
}
const JPEG = new Uint8Array([0xff, 0xd8, 1])
/** KapeCut with these films on its list. */
const home = (list: string[], draw = vi.fn(async (_dir: string, _job: StillJob, _stop: AbortSignal): Promise<StillMade | null> => ({ picture: JPEG, seconds: 4 }))) => {
  const recent = recentProjects(join(data, 'recent-projects.json'))
  if (!existsSync(join(data, 'recent-projects.json'))) writeFileSync(join(data, 'recent-projects.json'), JSON.stringify(list))
  const known = knownProjects(join(data, 'known-projects.json'), recent.saved)
  const told: HomeFilm[] = []
  return { recent, known, told, draw, films: homeFilms({ data, version: '1', recent, known, draw, tell: (f) => told.push(f) }) }
}
/** Until the stills are made. */
const drawn = async (h: ReturnType<typeof home>, times: number) => {
  await h.films.list()
  await expect.poll(() => h.draw.mock.calls.length, { timeout: 5000 }).toBe(times)
  await h.films.rest()
}

test('all films, newest first, by the name they have; a folder in which nothing was begun is none', async () => {
  const [one, two] = [film('One', { name: 'Kape Tuesday', size: { w: 2, h: 2 }, scenes: ['a.html'] }), film('Two', '{ broken')]
  mkdirSync(join(root, 'New video'))
  const h = home([two, join(root, 'New video'), one])
  expect(await h.films.list()).toEqual([{ dir: two, name: 'Two' }, { dir: one, name: 'Kape Tuesday', begun: true }])
  await h.films.rest()
})

test('the first time the films an older KapeCut knew beyond its list come too, once', async () => {
  const [one, old] = [film('One'), film('Old')]
  const known = knownProjects(join(data, 'known-projects.json'), () => [])
  known.add(old)
  mkdirSync(join(root, 'Files'))
  known.add(join(root, 'Files'))
  known.add(one)
  const h = home([one])
  expect((await h.films.list()).map((f) => f.name)).toEqual(['One', 'Old'])
  await h.recent.change((l) => removeRecent(l, old))
  await h.films.rest()
  const next = home([])
  expect((await next.films.list()).map((f) => f.name)).toEqual(['One'])
  await next.films.rest()
})

test('a still is made once, and again after a change of the film but not of its name', async () => {
  const dir = film('One')
  const h = home([dir])
  await drawn(h, 1)
  const [{ still, seconds }] = await h.films.list()
  expect([seconds, h.told]).toEqual([4, [expect.objectContaining({ dir, still })]])
  expect(readFileSync(h.films.fileOf(still!)!)).toEqual(Buffer.from(JPEG))
  await h.films.rest()

  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 200, h: 200 }, scenes: ['a.html'], name: 'Another' }))
  const next = home([])
  await next.films.list()
  await new Promise((r) => setTimeout(r, 700))
  await next.films.rest()
  expect(next.draw).not.toHaveBeenCalled()

  writeFileSync(join(dir, 'a.html'), 'another')
  await drawn(next, 1)
  const [now] = await next.films.list()
  expect(now.still).not.toBe(still)
  await next.films.rest()
  expect(readdirSync(join(data, 'stills'))).toContain(now.still!.slice('/stills/'.length))
})

test('a film that cannot be drawn is not tried again until it changes, and loses an old still', async () => {
  const dir = film('One')
  await drawn(home([dir]), 1)
  writeFileSync(join(dir, 'a.html'), 'broken')
  const h = home([], vi.fn(async () => ({})))
  await drawn(h, 1)
  const [now] = await h.films.list()
  expect(now).toEqual({ dir, name: 'One', begun: true })
  await new Promise((r) => setTimeout(r, 700))
  await h.films.rest()
  expect(h.draw).toHaveBeenCalledTimes(1)
})

test('one that hangs keeps its old still and is tried once each time KapeCut runs', async () => {
  const dir = film('One')
  await drawn(home([dir]), 1)
  writeFileSync(join(dir, 'a.html'), 'hangs')
  const hangs = home([], vi.fn(async () => null))
  await drawn(hangs, 1)
  expect((await hangs.films.list())[0].still).toBeTruthy()
  await new Promise((r) => setTimeout(r, 700))
  await hangs.films.rest()
  expect(hangs.draw).toHaveBeenCalledTimes(1)
  await drawn(home([]), 1)
})

test('one that is stopped is made the next time', async () => {
  const dir = film('One')
  const h = home([dir], vi.fn((_d, _j, stop: AbortSignal) => new Promise<null>((r) => stop.addEventListener('abort', () => r(null)))))
  await drawn(h, 1)
  await drawn(home([]), 1)
})

test('a film whose folder is another one now is not run', async () => {
  const dir = film('One')
  home([dir]).known.has(dir)
  renameSync(dir, join(root, 'Before'))
  await new Promise((r) => setTimeout(r, 20))
  film('One')
  const h = home([])
  await h.films.list()
  await new Promise((r) => setTimeout(r, 700))
  await h.films.rest()
  expect(h.draw).not.toHaveBeenCalled()
})

test('a film on a disk that is away stays, with all that was known of it', async () => {
  const dir = film('One', { name: 'Kape Tuesday', size: { w: 2, h: 2 }, scenes: ['a.html'] })
  const h = home([dir])
  await h.films.opened(dir)
  await h.recent.change((l) => addRecent(l, dir))
  await drawn(h, 1)
  renameSync(dir, join(root, 'away'))
  const [gone] = await h.films.list()
  expect(gone).toEqual({ dir, name: 'Kape Tuesday', gone: true, seconds: 4, still: expect.any(String), opened: expect.any(Number) })
  await h.films.rest()
})

test('only a still has an address', () => {
  const { films } = home([])
  for (const path of ['/stills/../films.json', '/stills/a.jpg', '/films.json', `/stills/${'0'.repeat(36)}.jpg/x`]) expect(films.fileOf(path)).toBeNull()
})
