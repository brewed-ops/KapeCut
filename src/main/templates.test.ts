import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { ownCopy } from './owned-writes'
import { copyTemplate, listTemplates, readStyle } from './templates'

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
