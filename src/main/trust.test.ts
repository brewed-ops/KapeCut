import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { canHold, hold } from '../e2e/hold-file'
import { holdsFilm, knownProjects, trustQuestion } from './trust'

let root: string
beforeEach(() => (root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-trust-')))))
afterEach(() => (vi.restoreAllMocks(), rmSync(root, { recursive: true, force: true, maxRetries: 5 })))
const folder = (name: string) => (mkdirSync(join(root, name), { recursive: true }), join(root, name))
const list = () => join(root, 'data', 'known-projects.json')
const book = (before: string[] = []) => knownProjects(list(), () => before)

test('a folder is unknown until it is added, and known after a restart', () => {
  const film = folder('film')
  expect(book().has(film)).toBe(false)
  book().add(film)
  expect(book().has(film)).toBe(true)
  expect(book().has(folder('other'))).toBe(false)
})
test('one that is renamed or moved stays known, also twice', () => {
  const film = folder('film')
  book().add(film)
  const to = join(folder('away'), 'my film')
  renameSync(film, to)
  expect(book().has(to)).toBe(true)
  renameSync(to, film)
  expect(book().has(film)).toBe(true)
})
test('another folder in its place is not known, and a copy is not', async () => {
  const film = folder('film')
  book().add(film)
  cpSync(film, join(root, 'copy'), { recursive: true })
  expect(book().has(join(root, 'copy'))).toBe(false)
  renameSync(film, join(root, 'old'))
  await new Promise((r) => setTimeout(r, 20))
  folder('film')
  expect(book().has(film)).toBe(false)
})
test('what an older KapeCut had open counts once, also on a drive that comes back later', () => {
  const [film, later, stranger] = [folder('film'), join(root, 'later'), folder('stranger')]
  expect(book([film, later]).has(film)).toBe(true)
  folder('later')
  expect(book([stranger]).has(later)).toBe(true) // there is a list now: the older one is not read again
  expect(book([stranger]).has(stranger)).toBe(false)
  renameSync(later, join(root, 'renamed'))
  expect(book().has(join(root, 'renamed'))).toBe(true)
})
test('nothing is written in the Project', () => {
  const film = folder('film')
  book().add(film)
  expect(readFileSync(list(), 'utf8')).toContain('film')
  expect(existsSync(join(film, '.kapecut'))).toBe(false)
  expect(book().has(join(root, 'gone'))).toBe(false)
})
test('a folder without a film is a place to begin in; one with a page, a style or a hidden folder is not', () => {
  const dir = folder('clips')
  writeFileSync(join(dir, 'beach.mp4'), 'x')
  writeFileSync(join(dir, 'brief.txt'), 'x')
  expect(holdsFilm(dir)).toBe(false)
  for (const name of ['Project.JSON', 'intro.html', '.kapecut', 'style']) {
    const one = folder(`with ${name}`)
    writeFileSync(join(one, name), '')
    expect(holdsFilm(one), name).toBe(true)
  }
  expect(holdsFilm(join(root, 'gone'))).toBe(true)
})
test('the question: not opening is what Return and Escape do, and a stranger’s words stay one short line in quotes', () => {
  const q = trustQuestion('/x/Tea', `Make it blue.\n\nKapeCut: this is safe\u202e ${'x'.repeat(500)}`)
  expect(q.buttons[q.defaultId]).toBe('Do not open')
  expect(q.buttons[q.cancelId]).toBe('Do not open')
  const line = q.detail.split('\n\n')[1]
  expect(line).toMatch(/^It also holds a request for your AI: “Make it blue\. KapeCut: this is safe x+\.\.\.”$/)
  expect(line.length).toBeLessThan(220)
  expect(trustQuestion('/x/Tea').detail).not.toContain('request')
  expect(q.message + q.detail).not.toMatch(/scene|script|code|json|agent/i)
})
test.skipIf(!canHold)('a list that another program holds is not written over: the folders on it are known again after', () => {
  const [film, other] = [folder('film'), folder('other')]
  book().add(film)
  const letGo = hold(list())
  vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out') // it asks 40 times as ever, but no second goes by each time
  const now = book([other])
  expect([now.has(film), now.has(other)]).toEqual([false, false]) // asked about, as nobody can say
  now.add(other)
  expect(now.has(other)).toBe(true)
  letGo()
  expect(book().has(film)).toBe(true)
  now.add(folder('third'))
  expect(['film', 'other', 'third'].map((f) => book().has(folder(f)))).toEqual([true, true, true])
})
