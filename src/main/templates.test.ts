import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { ownCopy } from './owned-writes'
import { changeStyle, copyTemplate, dropStyle, listTemplates, readStyle } from './templates'

const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const CARD = { version: 1, name: 'Paper', line: 'Torn paper.', kinds: ['story'], goodFor: 'Tips', bring: 'Words', colors: ['#fff'], formats: ['9:16'] }
/** Writes a whole Template folder; card: changes to its card, or the file's text. */
function template(root: string, id: string, card: object | string = {}) {
  const dir = join(root, id)
  mkdirSync(join(dir, 'examples'), { recursive: true })
  for (const f of ['style.md', 'project.json', 'motion.js', 'clip.mp4', 'still.jpg', 'examples/scene-1.html']) writeFileSync(join(dir, f), `${id} ${f}`)
  writeFileSync(join(dir, 'template.json'), typeof card === 'string' ? card : JSON.stringify({ ...CARD, name: id, ...card }))
  return dir
}

test('every good folder is listed by name; a broken one is skipped and named with its reasons', async () => {
  const root = temp('templates')
  template(root, 'b-paper', { name: 'Paper' })
  template(root, 'a-zoom', { name: 'Zoom' })
  template(root, 'bad-json', '{ not json')
  template(root, 'bad-card', { colors: ['red'] })
  truncateSync(join(template(root, 'huge-card'), 'template.json'), 2 ** 20)
  mkdirSync(join(root, 'no-card'))
  writeFileSync(join(root, 'README.md'), 'not a Template')
  mkdirSync(join(root, '.git'))
  const said: string[] = []
  const list = await listTemplates(root, (line) => said.push(line))
  expect(list.map((t) => [t.id, t.name])).toEqual([['b-paper', 'Paper'], ['a-zoom', 'Zoom']])
  expect(said).toHaveLength(4)
  expect(said[0]).toMatch(/^Template "bad-card" skipped: colors must be/)
  expect(said[1]).toMatch(/^Template "bad-json" skipped: template\.json is not valid JSON/)
  expect(said[2]).toBe('Template "huge-card" skipped: template.json is over 64 KB')
  expect(said[3]).toBe('Template "no-card" skipped: template.json is missing')
})

test('no folder of Templates is an empty list, and says so', async () => {
  const said: string[] = []
  expect(await listTemplates(join(temp('none'), 'gone'), (line) => said.push(line))).toEqual([])
  expect(said[0]).toMatch(/^No Templates could be read/)
})

test('using one copies it into the Project as style/, whole, and nothing else of the Project changes', async () => {
  const [root, project] = [temp('templates'), temp('project')]
  const dir = template(root, 'paper', { name: 'Paper' })
  mkdirSync(join(dir, 'fonts'))
  writeFileSync(join(dir, 'fonts', 'a.woff2'), 'font')
  writeFileSync(join(dir, '.DS_Store'), 'junk')
  writeFileSync(join(project, 'brief.md'), 'mine')
  expect(await readStyle(project)).toBeNull()
  await copyTemplate(root, 'paper', project)
  expect(readdirSync(project).sort()).toEqual(['brief.md', 'style'])
  expect(readdirSync(join(project, 'style')).sort()).toEqual(['clip.mp4', 'examples', 'fonts', 'motion.js', 'project.json', 'still.jpg', 'style.md', 'template.json'])
  expect(readFileSync(join(project, 'style/examples/scene-1.html'), 'utf8')).toBe('paper examples/scene-1.html')
  expect(await readStyle(project)).toEqual({ name: 'Paper' })
})

test('anything already called style stays as it is: the copy is refused', async () => {
  const root = temp('templates')
  template(root, 'paper')
  const put: ((path: string) => void)[] = [(p) => mkdirSync(p), (p) => writeFileSync(p, 'mine'), (p) => (mkdirSync(p), writeFileSync(join(p, 'style.md'), 'mine'))]
  if (process.platform !== 'win32') put.push((p) => symlinkSync(join(tmpdir(), 'nowhere'), p)) // a link to nothing is still the user's
  for (const make of put) {
    const project = temp('project')
    make(join(project, 'style'))
    await expect(copyTemplate(root, 'paper', project)).rejects.toThrow('This Project already has something called style')
    expect(readdirSync(project)).toEqual(['style']) // and no half copy left beside it
  }
})

test('only a folder on the list can be used', async () => {
  const [root, project] = [temp('templates'), temp('project')]
  template(root, 'bad', { version: 9 })
  template(temp('elsewhere'), 'x')
  for (const id of ['bad', 'gone', '..', '../x', '', '.', 7, null]) await expect(copyTemplate(root, id, project)).rejects.toThrow()
  expect(existsSync(join(project, 'style'))).toBe(false)
})

test.skipIf(process.platform === 'win32')('links in a Template are never followed or copied', async () => {
  const [root, project, outside] = [temp('templates'), temp('project'), temp('outside')]
  writeFileSync(join(outside, 'secret.txt'), 'secret')
  const dir = template(root, 'paper')
  symlinkSync(join(outside, 'secret.txt'), join(dir, 'secret.txt'))
  symlinkSync(outside, join(dir, 'more'))
  symlinkSync(dir, join(root, 'linked'))
  expect((await listTemplates(root, () => {})).map((t) => t.id)).toEqual(['paper'])
  await copyTemplate(root, 'paper', project)
  expect(existsSync(join(project, 'style', 'secret.txt'))).toBe(false)
  expect(existsSync(join(project, 'style', 'more'))).toBe(false)
})

test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('a copy that fails half way leaves nothing behind', async () => {
  const [root, project] = [temp('templates'), temp('project')]
  chmodSync(join(template(root, 'paper'), 'motion.js'), 0o000)
  await expect(copyTemplate(root, 'paper', project)).rejects.toThrow()
  expect(readdirSync(project)).toEqual([])
})

test('a Style is its guide: one without a good card has no name', async () => {
  const project = temp('project')
  mkdirSync(join(project, 'style'))
  writeFileSync(join(project, 'style', 'notes.txt'), 'x')
  expect(await readStyle(project)).toBeNull() // a folder of the user's own by that name
  writeFileSync(join(project, 'style', 'style.md'), '# Look')
  expect(await readStyle(project)).toEqual({ name: null })
  writeFileSync(join(project, 'style', 'template.json'), JSON.stringify({ name: 'My\nlook' }))
  expect(await readStyle(project)).toEqual({ name: 'My look' }) // the rest of the card does not matter here
})

test('the Style copied in is the app\'s own, file by file (#76); a folder of the user\'s by that name is not', async () => {
  const [root, project, mine] = [temp('templates'), temp('project'), temp('project')]
  template(root, 'paper')
  await copyTemplate(root, 'paper', project)
  for (const f of ['style', 'style/style.md', 'style/examples/scene-1.html']) expect(ownCopy(join(project, f)), f).toBe(true)
  expect(ownCopy(join(project, 'style-2.md'))).toBe(false)
  mkdirSync(join(mine, 'style'))
  await expect(copyTemplate(root, 'paper', mine)).rejects.toThrow()
  expect(ownCopy(join(mine, 'style/style.md'))).toBe(false)
})

/** Two Templates, a Project with the first as its Style, and a trash that keeps what it is given by its name. */
async function styled() {
  const [root, project, bin] = [temp('templates'), temp('project'), temp('bin')]
  template(root, 'paper', { name: 'Paper' })
  template(root, 'neon', { name: 'Neon' })
  await copyTemplate(root, 'paper', project)
  const trash = async (path: string) => renameSync(path, join(bin, path.split(/[\\/]/).pop()!))
  const text = (file: string) => readFileSync(join(project, 'style', file), 'utf8')
  return { root, project, bin, trash, text }
}

test('changing an untouched Style puts the new one in whole and the old one in the trash', async () => {
  const { root, project, bin, trash, text } = await styled()
  writeFileSync(join(project, 'style', '.DS_Store'), 'Finder made this') // looking at a folder is no edit
  expect(await changeStyle(root, 'neon', project, trash, false)).toBe('done')
  expect(await readStyle(project)).toEqual({ name: 'Neon' })
  expect(text('examples/scene-1.html')).toBe('neon examples/scene-1.html')
  expect(readdirSync(project)).toEqual(['style'])
  expect(readdirSync(bin)).toEqual(['style-old']) // so Put Back never lands on the new one
  expect(readFileSync(join(bin, 'style-old', 'style.md'), 'utf8')).toBe('paper style.md')
  for (const f of ['style/style.md', 'style-old']) expect(ownCopy(join(project, f)), f).toBe(true) // not the Agent's work (#76)
})

test('a Project without a Style gets one the same way; a style folder that is no Style is never trashed', async () => {
  const { root, trash, bin } = await styled()
  const [bare, own] = [temp('project'), temp('project')]
  expect(await changeStyle(root, 'neon', bare, trash, false)).toBe('done')
  expect(await readStyle(bare)).toEqual({ name: 'Neon' })
  mkdirSync(join(own, 'style'))
  writeFileSync(join(own, 'style', 'mine.css'), 'mine')
  await expect(changeStyle(root, 'neon', own, trash, true)).rejects.toThrow('already has something called style')
  expect(readFileSync(join(own, 'style', 'mine.css'), 'utf8')).toBe('mine')
  expect(readdirSync(bin)).toEqual([])
})

const edits: [string, (style: string) => void][] = [
  ['a changed file', (d) => writeFileSync(join(d, 'style.md'), 'paper style.mD')], // the same size
  ['an added file', (d) => writeFileSync(join(d, 'logo.svg'), '<svg/>')],
  ['an added hidden file', (d) => writeFileSync(join(d, '.notes'), 'x')],
  ['a removed file', (d) => rmSync(join(d, 'motion.js'))],
  ['no card', (d) => rmSync(join(d, 'template.json'))],
  ['a card no Template has', (d) => writeFileSync(join(d, 'template.json'), JSON.stringify({ ...CARD, name: 'My own' }))],
]
test.each(edits)('a Style with %s is only replaced once the user said so', async (_what, edit) => {
  const { root, project, bin, trash } = await styled()
  edit(join(project, 'style'))
  const before = readdirSync(join(project, 'style'))
  expect(await changeStyle(root, 'neon', project, trash, false)).toBe('edited')
  expect(readdirSync(join(project, 'style'))).toEqual(before)
  expect([readdirSync(project), readdirSync(bin)]).toEqual([['style'], []])
  expect(await changeStyle(root, 'neon', project, trash, true)).toBe('done')
  expect(await readStyle(project)).toEqual({ name: 'Neon' })
  expect(readdirSync(join(bin, 'style-old'))).toEqual(before)
})

test('letting the AI pick takes the Style out, to the trash; a style folder that is no Style stays, and so does one the trash refuses', async () => {
  const { project, bin, trash, text } = await styled()
  await expect(dropStyle(project, () => Promise.reject(new Error('No trash here')))).rejects.toThrow('No trash here')
  expect(text('style.md')).toBe('paper style.md')
  await dropStyle(project, trash)
  expect([await readStyle(project), readdirSync(project), readdirSync(bin)]).toEqual([null, [], ['style-old']])
  expect(ownCopy(join(project, 'style-old'))).toBe(true) // not the Agent's work
  mkdirSync(join(project, 'style'))
  writeFileSync(join(project, 'style', 'mine.txt'), 'mine')
  await dropStyle(project, trash)
  expect(readdirSync(project)).toEqual(['style'])
})

test('a trash that refuses leaves the old Style in its place', async () => {
  const { root, project, text } = await styled()
  await expect(changeStyle(root, 'neon', project, () => Promise.reject(new Error('No trash here')), false)).rejects.toThrow('No trash here')
  expect(text('style.md')).toBe('paper style.md')
  expect(readdirSync(project)).toEqual(['style'])
})

test('a Template that cannot be copied leaves the old Style in its place, never in the trash', async () => {
  const { root, project, bin, trash, text } = await styled()
  template(root, 'bad', { version: 9 })
  for (const id of ['bad', 'gone', '../paper', 7]) await expect(changeStyle(root, id, project, trash, true)).rejects.toThrow()
  expect(text('style.md')).toBe('paper style.md')
  expect([readdirSync(project), readdirSync(bin)]).toEqual([['style'], []])
})

test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('a copy that stops half way leaves the old Style in its place', async () => {
  const { root, project, bin, trash, text } = await styled()
  chmodSync(join(root, 'neon', 'motion.js'), 0o000)
  await expect(changeStyle(root, 'neon', project, trash, false)).rejects.toThrow()
  expect(text('style.md')).toBe('paper style.md')
  expect([readdirSync(project), readdirSync(bin)]).toEqual([['style'], []])
})

test('a style-old of the user\'s own is left alone', async () => {
  const { root, project, bin, trash } = await styled()
  mkdirSync(join(project, 'style-old'))
  await changeStyle(root, 'neon', project, trash, false)
  expect(readdirSync(project).sort()).toEqual(['style', 'style-old'])
  expect(readdirSync(bin)).toEqual(['style-old-2'])
})

test('two changes at once run one after the other', async () => {
  const { root, project, bin, trash } = await styled()
  expect(await Promise.all(['neon', 'paper'].map((id) => changeStyle(root, id, project, async (p) => (await trash(p), renameSync(join(bin, 'style-old'), join(bin, `${id}-took`))), false)))).toEqual(['done', 'done'])
  expect(await readStyle(project)).toEqual({ name: 'Paper' })
  expect(readdirSync(bin).sort()).toEqual(['neon-took', 'paper-took'])
})
