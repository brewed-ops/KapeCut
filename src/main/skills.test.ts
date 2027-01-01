import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { savedNews } from './saved-news'
import { addSkill, cardOf, isSkill, LIMITS, removeSkill, skillsHere, skillsOf, skillsReady, skillsSay } from './skills'
import { fileTools } from './key/files'
import { writeZip } from './zip'

// Skills (ADR 0038): directions for the AI, copied into the film from this computer, a file or a stranger.
const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const put = (dir: string, files: Record<string, string | Buffer>) => {
  for (const [f, data] of Object.entries(files)) (mkdirSync(dirname(join(dir, f)), { recursive: true }), writeFileSync(join(dir, f), data))
  return dir
}
const card = (name: string, about = 'How it moves') => `---\nname: ${name}\ndescription: ${about}\n---\n# Moves\n`
const zip = async (name: string, files: Record<string, string>) => {
  const file = join(temp('zip'), name)
  writeFileSync(file, await writeZip(new Map(Object.entries(files).map(([f, text]) => [f, Buffer.from(text)]))))
  return file
}
const tree = (dir: string) => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => !d.isDirectory()).map((d) => join(d.parentPath, d.name).slice(dir.length + 1).replaceAll('\\', '/')).sort() : [])
const home = (film: string) => join(film, '.kapecut/skills')
/** Why it was not taken; nothing of it may stay. */
const refused = async (path: string, film = temp('film')) => {
  const before = tree(home(film))
  const why = await addSkill(film, path).then(() => 'taken', (e: Error) => e.message)
  expect(tree(home(film))).toEqual(before)
  return why
}

test('the name and the line of a SKILL.md, however they are written', () => {
  expect(cardOf(card('paper-moves'), 'x')).toEqual({ name: 'paper-moves', about: 'How it moves' })
  expect(cardOf('---\r\nname: "Paper: moves"\r\ndescription: >-\r\n  One line\r\n  and the next\r\nlicense: MIT\r\n---\r\nText', 'x')).toEqual({ name: 'Paper: moves', about: 'One line and the next' })
  expect(cardOf('# My way\n\nSlow and warm.', 'my-way')).toEqual({ name: 'my-way', about: 'Slow and warm.' })
  expect(cardOf('', '')).toEqual({ name: 'Skill', about: '' })
})

test('a folder: what an AI has a use for is copied, the rest is named, and no link is followed', async () => {
  const film = temp('film')
  const from = put(join(temp('from'), 'paper'), { 'SKILL.md': card('Paper Moves'), 'references/ease.md': 'slow', 'scripts/run.py': 'print(1)', 'fonts/a.woff2': 'font', 'tool.exe': 'MZ', '.git/config': 'secret', 'node_modules/a/index.js': 'x', LICENSE: 'MIT' })
  const secret = put(temp('secret'), { 'key.txt': 'secret' })
  if (process.platform !== 'win32') (symlinkSync(join(secret, 'key.txt'), join(from, 'key.txt')), symlinkSync(secret, join(from, 'more')))
  const { name, left } = await addSkill(film, from)
  expect(name).toBe('Paper Moves')
  expect(left.sort()).toEqual(process.platform === 'win32' ? ['tool.exe'] : ['key.txt', 'more', 'tool.exe'])
  expect(tree(home(film))).toEqual(['paper-moves/LICENSE', 'paper-moves/SKILL.md', 'paper-moves/fonts/a.woff2', 'paper-moves/references/ease.md', 'paper-moves/scripts/run.py'])
  if (process.platform !== 'win32') expect(statSync(join(home(film), 'paper-moves/scripts/run.py')).mode & 0o111).toBe(0)
  expect(await skillsOf(film)).toEqual([{ id: 'paper-moves', name: 'Paper Moves', about: 'How it moves' }])
})

test('a zip or a .skill, with its folder in it or without, also as a Mac packs one', async () => {
  const film = temp('film')
  await addSkill(film, await zip('a.skill', { 'SKILL.md': card('one'), 'a/b.md': 'x' }))
  const { left } = await addSkill(film, await zip('two.zip', { 'two/SKILL.md': card('two'), 'two/look.png': 'x', 'two/run.exe': 'MZ', '__MACOSX/two/._SKILL.md': 'x', 'two/.DS_Store': 'x' }))
  expect(left).toEqual(['run.exe'])
  expect(tree(home(film))).toEqual(['one/SKILL.md', 'one/a/b.md', 'two/SKILL.md', 'two/look.png'])
  if (process.platform === 'darwin') {
    const from = put(temp('from'), { 'three/SKILL.md': card('three') })
    execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', join(from, 'three'), join(from, 'three.zip')], { timeout: 20_000 })
    expect(await addSkill(film, join(from, 'three.zip'))).toEqual({ name: 'three', left: [] })
  }
})

test('one text: a SKILL.md stands for its folder only when that has its name, any .md is a skill of its own', async () => {
  const from = put(temp('from'), { 'ink/SKILL.md': card('ink'), 'ink/more.md': 'x', 'downloads/SKILL.md': card('wash'), 'downloads/bank.txt': 'private', 'my way.md': 'Slow and warm.' })
  const film = temp('film')
  for (const f of ['ink/SKILL.md', 'downloads/SKILL.md', 'my way.md']) await addSkill(film, join(from, f))
  expect(tree(home(film))).toEqual(['ink/SKILL.md', 'ink/more.md', 'my-way/SKILL.md', 'wash/SKILL.md'])
})

test('what is refused leaves nothing', async () => {
  const from = put(temp('from'), { 'none/a.md': 'x', 'several/a/SKILL.md': card('a'), 'several/b/SKILL.md': card('b'), 'photo.png': 'x', 'half.zip': 'half', 'empty/SKILL.md': '', 'binary.md': Buffer.from([1, 0, 2]) })
  expect(await refused(join(from, 'none'))).toContain('no SKILL.md')
  expect(await refused(join(from, 'several'))).toContain('more than one skill: a, b')
  expect(await refused(join(from, 'photo.png'))).toContain('A skill is a SKILL.md')
  expect(await refused(join(from, 'half.zip'))).toContain('not a zip KapeCut can open')
  expect(await refused(join(from, 'empty'))).toContain('no text')
  expect(await refused(join(from, 'binary.md'))).toContain('no text')
  expect(await refused(join(from, 'gone'))).toContain('not there any more')
  expect(await refused(await zip('up.zip', { 'SKILL.md': card('up'), '../out.md': 'x' }))).toContain('name KapeCut does not take')
  const many = put(join(temp('from'), 'many'), { 'SKILL.md': card('many') })
  for (let i = 0; i <= LIMITS.files; i++) writeFileSync(join(many, `${i}.md`), 'x')
  expect(await refused(many)).toContain(`over ${LIMITS.files} files`)
  expect(await refused(put(join(temp('from'), 'big'), { 'SKILL.md': card('big'), 'a.txt': Buffer.alloc(LIMITS.one + 1) }))).toContain('too big')
})

test('five at most, none twice, and one taken off is gone', async () => {
  const film = temp('film')
  const from = put(temp('from'), Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => [`${n}/SKILL.md`, card(n)])))
  await addSkill(film, join(from, 'a'))
  expect(await refused(join(from, 'a'), film)).toContain('a skill called a already')
  for (const n of ['b', 'c', 'd', 'e']) await addSkill(film, join(from, n))
  expect(await refused(join(from, 'f'), film)).toContain('5 skills at most')
  await removeSkill(film, '../../..')
  await removeSkill(film, 'a')
  expect((await skillsOf(film)).map((s) => s.name)).toEqual(['b', 'c', 'd', 'e'])
  expect(existsSync(join(home(film), 'a'))).toBe(false)
})

test('a font of it that the film draws stays when it is taken off, and it can come back', async () => {
  const film = put(temp('film'), { 'one.html': "new FontFace('Ink', 'url(.kapecut/skills/ink/a.woff2)')" })
  const ink = put(join(temp('from'), 'ink'), { 'SKILL.md': card('ink'), 'a.woff2': 'font' })
  await addSkill(film, ink)
  await removeSkill(film, 'ink')
  expect(await skillsOf(film)).toEqual([])
  expect(tree(home(film))).toEqual(['ink/a.woff2'])
  await addSkill(film, ink)
  expect(await skillsOf(film)).toMatchObject([{ id: 'ink-2', name: 'ink' }])
})

test('those on this computer: from each program, one of a name once, KapeCut’s own not among them', async () => {
  const user = put(temp('user'), { '.claude/skills/ink/SKILL.md': card('ink', 'From one'), '.claude/skills/kapecut/SKILL.md': card('kapecut'), '.claude/skills/broken/readme.md': 'x', '.codex/skills/ink/SKILL.md': card('ink', 'From two'), '.codex/skills/.system/SKILL.md': card('system'), 'kept/wash/SKILL.md': card('wash') })
  mkdirSync(join(user, '.agents/skills'), { recursive: true })
  if (process.platform !== 'win32') symlinkSync(join(user, 'kept/wash'), join(user, '.agents/skills/wash')) // programs keep them so
  else put(user, { '.agents/skills/wash/SKILL.md': card('wash') })
  expect((await skillsHere(user)).map(({ id, name, about }) => [id, name, about])).toEqual([['.claude/skills/ink', 'ink', 'From one'], ['.agents/skills/wash', 'wash', 'How it moves']])
  expect(await skillsHere(temp('nobody'))).toEqual([])
})

test.skipIf(process.platform === 'win32')('a film from somebody else: a skill that is a link is none, and one that leads out is not written to', async () => {
  const out = put(temp('out'), { 'ink/SKILL.md': card('ink') })
  const film = temp('film')
  mkdirSync(join(film, '.kapecut/skills/wash'), { recursive: true })
  symlinkSync(join(out, 'ink'), join(home(film), 'ink'))
  symlinkSync(join(out, 'ink/SKILL.md'), join(home(film), 'wash/SKILL.md'))
  expect(await skillsOf(film)).toEqual([])
  const other = temp('film')
  mkdirSync(join(other, '.kapecut'))
  symlinkSync(out, home(other))
  expect(await skillsOf(other)).toEqual([])
  expect(await refused(join(out, 'ink'), other)).toContain('links outside')
})

test('what is a skill by itself when it is dropped', async () => {
  const from = put(temp('from'), { 'ink/SKILL.md': card('ink'), 'photos/a.png': 'x', 'notes.md': 'x' })
  expect(await isSkill(join(from, 'ink'))).toBe(true)
  expect(await isSkill(join(from, 'ink/SKILL.md'))).toBe(true)
  expect(await isSkill(await zip('a.zip', { 'SKILL.md': card('a') }))).toBe(true)
  for (const f of [join(from, 'photos'), join(from, 'notes.md'), join(from, 'gone'), await zip('b.zip', { 'a.md': 'x' })]) expect(await isSkill(f)).toBe(false)
})

test('the AI is told of them with how to use them, can read them by API key too, and the list of the film comes first', async () => {
  const film = put(temp('film'), { 'one.html': 'x' })
  expect(await skillsSay(film, async () => 'Rules')).toBe('')
  await addSkill(film, put(join(temp('from'), 'ink'), { 'SKILL.md': card('Ink "x"') }))
  expect(await skillsSay(film, async () => 'Rules')).toBe('\n\nRules\nThe skills of this film: [{"name":"Ink \\"x\\"","read":".kapecut/skills/ink-x/SKILL.md"}]')
  const use = fileTools({ project: realpathSync.native(film), reads: [], sees: () => false })
  expect((await use('Read', { file_path: '.kapecut/skills/ink-x/SKILL.md' })).text).toContain('# Moves')
  expect((await use('Glob', { pattern: '**' })).text.split('\n')).toEqual(['one.html', '.kapecut/skills/ink-x/SKILL.md'])
  expect(savedNews('.kapecut/skills/ink-x/SKILL.md', 'ai')).toBeNull()
})

test('the rules it gets are KapeCut’s own', () => expect(readFileSync('skills/kapecut/skills.md', 'utf8')).toMatch(/^# Skills the user added/))

test('one that comes with KapeCut: in no film until it is picked, and it takes none of the five places', async () => {
  const [ours, ...more] = await skillsReady('resources/skills')
  expect([more, ours.id, ours.name, ours.ready]).toEqual([[], 'ready/hyperframes-motion', 'HyperFrames motion', true])
  const film = temp('film')
  expect(await skillsSay(film, async () => 'rules')).toBe('')
  const from = put(temp('from'), Object.fromEntries(['a', 'b', 'c', 'x', 'z'].map((n) => [`${n}/SKILL.md`, card(n)])))
  for (const n of ['a', 'b', 'c', 'x', 'z']) await addSkill(film, join(from, n))
  expect(await addSkill(film, ours.dir, ours.ready)).toEqual({ name: 'HyperFrames motion', left: [] })
  expect((await skillsOf(film)).map((s) => s.id).sort()).toEqual(['a', 'b', 'c', 'hyperframes-motion', 'x', 'z'])
  expect(tree(home(film))).toEqual(expect.arrayContaining(['hyperframes-motion/LICENSE.txt', 'hyperframes-motion/NOTICE.txt']))
  expect(await skillsSay(film, async () => 'rules')).toContain('.kapecut/skills/hyperframes-motion/SKILL.md')
  await removeSkill(film, 'hyperframes-motion')
  expect((await skillsOf(film)).map((s) => s.id)).toEqual(['a', 'b', 'c', 'x', 'z'])
})

test('its guide asks for nothing a film has not: no command, no other program, no address', () => {
  const text = readFileSync('resources/skills/hyperframes-motion/SKILL.md', 'utf8')
  expect(text).not.toMatch(/npx|npm |gsap|https?:|data-|tl\.|timeline|\u2014/i)
})
