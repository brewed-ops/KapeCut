import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, win32 } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { fileTools, open } from './files'

let root: string, project: string, reads: string
let sees = true
let use: ReturnType<typeof fileTools>
beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'kapecut-files-')))
  ;[project, reads] = ['film', 'skill'].map((d) => join(root, d))
  for (const d of [project, reads, join(root, 'film-2'), join(project, '.git'), join(project, '.kapecut/film'), join(project, 'assets')]) mkdirSync(d, { recursive: true })
  for (const f of ['secret.txt', 'film-2/secret.txt', 'film/.git/config', 'film/.env', 'skill/SKILL.md', 'film/.kapecut/film/plan.json']) writeFileSync(join(root, f), `words of ${f}`)
  writeFileSync(join(project, 'scene-1.html'), '<p>one</p>\n<p>two</p>\n<p>one</p>')
  sees = true
  use = fileTools({ project, reads: [reads], sees: () => sees })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
const read = (file_path: string) => use('Read', { file_path })
const write = (file_path: string) => use('Write', { file_path, content: 'new' })

test('it reads and writes in the film folder, and only reads the instructions', async () => {
  expect((await read('scene-1.html')).text).toContain('<p>two</p>')
  expect((await read(join(project, '.kapecut/film/plan.json'))).ok).toBe(true)
  expect(await write('new/scene-2.html')).toMatchObject({ ok: true })
  expect(readFileSync(join(project, 'new/scene-2.html'), 'utf8')).toBe('new')
  expect((await read(join(reads, 'SKILL.md'))).ok).toBe(true)
  expect((await write(join(reads, 'SKILL.md'))).ok).toBe(false)
  expect(readFileSync(join(reads, 'SKILL.md'), 'utf8')).toContain('words')
})
test('nothing outside is read, written or even named: by .., a full path, a folder that begins alike, a hidden file', async () => {
  for (const f of ['../secret.txt', join(root, 'secret.txt'), '../film-2/secret.txt', 'assets/../../secret.txt', '.git/config', '.env', '/etc/hosts', '~/x', 'a\0b', '', '..\\secret.txt']) {
    const [r, w] = [await read(f), await write(f)]
    expect(w.ok, f).toBe(false)
    expect(r.ok, f).toBe(false)
    expect(r.text, f).not.toContain('words of')
  }
  for (const dir of ['..', root, '.git']) for (const tool of ['Glob', 'Grep']) expect((await use(tool, { pattern: 'secret', path: dir })).ok, dir).toBe(false)
  expect((await use('Glob', { pattern: '**' })).text).toBe('.kapecut/film/plan.json\nscene-1.html')
  expect((await use('Grep', { pattern: 'words of' })).text).toBe('.kapecut/film/plan.json:1: words of film/.kapecut/film/plan.json')
  expect(existsSync(join(root, 'new'))).toBe(false)
})
test.skipIf(process.platform === 'win32')('a link does not lead out, nor to a hidden folder', async () => {
  symlinkSync(root, join(project, 'out'))
  symlinkSync(join(root, 'secret.txt'), join(project, 'note.txt'))
  symlinkSync(join(root, 'not-there'), join(project, 'later'))
  symlinkSync(join(project, '.git'), join(project, 'git'))
  for (const f of ['out/secret.txt', 'out/made.txt', 'note.txt', 'later', 'later/x.txt', 'git/config']) {
    expect(await read(f), f).toMatchObject({ ok: false })
    expect(await write(f), f).toMatchObject({ ok: false })
  }
  expect([existsSync(join(root, 'made.txt')), existsSync(join(root, 'not-there'))]).toEqual([false, false])
  expect(readFileSync(join(root, 'secret.txt'), 'utf8')).toBe('words of secret.txt')
  expect((await use('Glob', { pattern: '**' })).text).not.toContain('secret')
})
test('Windows paths follow the same rules', () => {
  const may = (file: string, write = false) => open('C:\\films\\one', ['D:\\kapecut\\skill'], win32.resolve('C:\\films\\one', file), write, win32)
  for (const yes of ['a.html', 'assets\\b.png', 'c:\\Films\\ONE\\a.html', '.kapecut\\film\\plan.json', 'D:\\kapecut\\skill\\SKILL.md']) expect(may(yes), yes).toBe(true)
  for (const no of ['..\\two\\a.html', 'C:\\films\\one-more\\a', 'D:\\a.html', '\\\\server\\share\\a', '\\Windows\\a', '.git\\config', 'a.html:hidden', 'C:\\Users\\x\\.ssh\\id']) expect(may(no), no).toBe(false)
  expect(may('D:\\kapecut\\skill\\SKILL.md', true)).toBe(false)
})
test('an edit needs the piece exactly once, and says what is wrong', async () => {
  const edit = (old_string: string, more = {}) => use('Edit', { file_path: 'scene-1.html', old_string, new_string: '<b>$&</b>', ...more })
  expect((await edit('<p>three</p>')).text).toContain('not in the file')
  expect((await edit('<p>one</p>')).text).toContain('2 times')
  expect((await edit('<p>two</p>')).ok).toBe(true)
  expect((await edit('<p>one</p>', { replace_all: true })).ok).toBe(true)
  expect(readFileSync(join(project, 'scene-1.html'), 'utf8')).toBe('<b>$&</b>\n<b>$&</b>\n<b>$&</b>')
  expect(await use('Write', { file_path: 'x.html' })).toEqual({ ok: false, text: 'content is missing.' })
  expect((await use('Bash', { command: 'ls' })).ok).toBe(false)
})
test('a picture goes along when the model can see, else it is told that it cannot; a long file comes in parts', async () => {
  writeFileSync(join(project, 'assets/a.PNG'), 'dot')
  expect((await read('assets/a.PNG')).picture).toEqual({ name: 'assets/a.PNG', type: 'image/png', data: Buffer.from('dot').toString('base64') })
  sees = false
  expect(await read('assets/a.PNG')).toEqual({ ok: true, text: expect.stringContaining('cannot look at pictures') })
  writeFileSync(join(project, 'long.txt'), Array.from({ length: 5000 }, (_, i) => `${i + 1} ${'x'.repeat(95)}`).join('\n'))
  const first = (await read('long.txt')).text
  const next = Number(/offset (\d+)/.exec(first)![1])
  expect((await use('Read', { file_path: 'long.txt', offset: next, limit: 1 })).text).toMatch(new RegExp(`^${next} x`))
  writeFileSync(join(project, 'clip.mp4'), Buffer.from([0, 1, 0]))
  expect((await read('clip.mp4')).text).toContain('not text')
})
