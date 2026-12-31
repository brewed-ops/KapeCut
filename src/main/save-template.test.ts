import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { dropOldStages, finishTemplate, lookAtFilm, renameTemplate, stageTemplate, type Pick } from './save-template'
import { changeStyle, copyTemplate, listAllTemplates, templateAt } from './templates'

const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const write = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) (mkdirSync(dirname(join(dir, f)), { recursive: true }), writeFileSync(join(dir, f), text))
}
const all = (dir: string) => (readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => !d.isDirectory()).map((d) => join(d.parentPath, d.name).slice(dir.length + 1).replaceAll('\\', '/')).sort())
const CARD = { version: 1, name: 'Paper', line: 'Torn paper.', kinds: ['story'], goodFor: 'Tips', bring: 'Words', colors: ['#ffffff'], formats: ['16:9', '1:1'] }

/** A film with a Style, whose Scenes load every kind of file. */
function film() {
  const dir = temp('film')
  write(dir, {
    'project.json': JSON.stringify({ name: 'Bakery', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html', 'b.html', 'sub/c.html'], audio: [{ file: 'voice.mp3', start: 0 }] }),
    'a.html': '<link rel=stylesheet href=look.css><script src="style/motion.js?v=2"></script><script src="kc.js"></script><script>/* don\'t */ const s = \'Fresh bread\'; load("my photo.jpg?v=1")</script>',
    'b.html': "<script src='./style/motion.js'></script><script src=\"/kc-video.js\"></script><script>kcVideo('talk.mp4'); fetch('data.json')</script>",
    'sub/c.html': '<script src="../style/motion.js"></script><script>load(`../style/textures/${n}.png`)</script>',
    'look.css': '@font-face { src: url(fonts/own.woff2) } body { background: url("style/grain.png") }',
    'kc.js': 'const beat = "voice.mp3", other = "b.html", note = "notes.json"',
    'fonts/own.woff2': 'font',
    'data.json': '{}',
    'my photo.jpg': 'photo',
    'talk.mp4': 'video',
    'voice.mp3': 'sound',
    'unused.png': 'x',
    'notes.json': '[]',
    'notes/note-1.png': 'x',
    'style/style.md': '# Look\nGround `#e9e6df`.\n\n## The examples\n\n- `examples/old.html`: gone.\n\n## Avoid\n\nBounces.\n',
    'style/motion.js': 'const motion = {}',
    'style/template.json': JSON.stringify(CARD),
    'style/project.json': '{}',
    'style/clip.mp4': 'old clip',
    'style/still.jpg': 'old still',
    'style/examples/old.html': 'old',
    'style/fonts/s.woff2': 'font',
    'style/grain.png': 'grain',
    'style/textures/1.png': 'one',
    'style/hum.wav': 'sound',
  })
  return dir
}
const pick = (more: Partial<Pick> = {}): Pick => ({ name: 'My bakery', line: 'Warm and slow.', scenes: ['a.html'], take: [], colors: [], ...more })
const free = () => Promise.resolve()

test('looking at a film says which pictures and footage each Scene needs, what goes along, and never offers sound or Notes', async () => {
  const dir = film()
  const seen = await lookAtFilm(dir, { 'a.html': ['kc.js', '../../etc/passwd', 'notes/note-1.png', 'voice.mp3'], 'sub/c.html': ['style/textures/1.png'] })
  expect(seen.missing).toEqual([])
  expect(seen.line).toBe('Torn paper.')
  expect(seen.media).toEqual([
    { file: 'my photo.jpg', size: 5, scenes: ['a.html'], style: false, video: false },
    { file: 'style/grain.png', size: 5, scenes: ['a.html'], style: true, video: false },
    { file: 'style/textures/1.png', size: 3, scenes: ['sub/c.html'], style: true, video: false },
    { file: 'talk.mp4', size: 5, scenes: ['b.html'], style: false, video: true },
  ])
  expect(seen.along['a.html']).toEqual(['fonts/own.woff2', 'kc.js', 'look.css'])
  expect(seen.along['b.html']).toEqual(['data.json'])
})

test('a film without a Style, or with half of one, says what is missing', async () => {
  const dir = film()
  writeFileSync(join(dir, 'style', 'motion.js'), '')
  expect((await lookAtFilm(dir, {})).missing).toEqual(['style/motion.js'])
  await expect(stageTemplate(temp('own'), dir, pick(), {}, free)).rejects.toThrow('style/motion.js')
  rmSync(join(dir, 'style'), { recursive: true })
  expect(await lookAtFilm(dir, {})).toMatchObject({ missing: ['style/style.md', 'style/motion.js'], line: 'The look of Bakery.' })
})

test('the stage holds the Style and the picked Scenes, their shared files re-pointed, and leaves the Project as it was', async () => {
  const [dir, own] = [film(), join(temp('data'), 'templates')]
  const before = all(dir).map((f) => readFileSync(join(dir, f), 'utf8'))
  const stage = await stageTemplate(own, dir, pick({ scenes: ['sub/c.html', 'a.html'], take: ['my photo.jpg', 'style/grain.png', 'style/textures/1.png', 'unused.png'] }), {}, free)
  expect(all(stage.dir)).toEqual(['examples/a.html', 'examples/fonts/own.woff2', 'examples/kc.js', 'examples/look.css', 'examples/my photo.jpg', 'examples/sub/c.html', 'fonts/s.woff2', 'grain.png', 'motion.js', 'project.json', 'style.md', 'template.json', 'textures/1.png'])
  const read = (f: string) => readFileSync(join(stage.dir, f), 'utf8')
  expect(read('examples/a.html')).toContain('src="../motion.js?v=2"')
  expect(read('examples/a.html')).toContain('"my photo.jpg?v=1"')
  expect(read('examples/look.css')).toContain('url("../grain.png")')
  expect(read('examples/sub/c.html')).toContain('src="../../motion.js"')
  expect(read('examples/sub/c.html')).toContain('`../../textures/${n}.png`')
  expect(JSON.parse(read('project.json'))).toEqual({ name: 'My bakery', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['examples/a.html', 'examples/sub/c.html'] }) // the film's order, no sound
  expect(JSON.parse(read('template.json'))).toEqual({ version: 1, name: 'My bakery', line: 'Warm and slow.', kinds: ['story'], goodFor: 'Tips', bring: 'Words', colors: ['#ffffff'], formats: ['9:16'] })
  expect(read('style.md')).toBe('# Look\nGround `#e9e6df`.\n\n## The examples\n\n- `examples/a.html`\n- `examples/sub/c.html`\n\n## Avoid\n\nBounces.\n')
  expect(all(dir).map((f) => readFileSync(join(dir, f), 'utf8'))).toEqual(before)
})

test('a look made by somebody else keeps its credit and their licence when a film with it is saved as a Template', async () => {
  const dir = film()
  write(dir, { 'style/template.json': JSON.stringify({ ...CARD, credit: 'Somebody, MIT' }), 'style/LICENSE.txt': 'MIT License' })
  const stage = await stageTemplate(temp('own'), dir, pick(), {}, free)
  expect(JSON.parse(readFileSync(join(stage.dir, 'template.json'), 'utf8'))).toMatchObject({ name: 'My bakery', credit: 'Somebody, MIT' })
  expect(readFileSync(join(stage.dir, 'LICENSE.txt'), 'utf8')).toBe('MIT License')
})

test('the hand edits of the picked Scenes go along under their new names (ADR 0015); a Style brings none of its own', async () => {
  const dir = film()
  write(dir, {
    'edits.json': JSON.stringify({ version: 1, scenes: { 'sub/c.html': { title: { x: 4 } }, 'b.html': { title: { x: 5 } } } }),
    'style/edits.json': JSON.stringify({ version: 1, scenes: { 'examples/old.html': {} } }),
  })
  const stage = await stageTemplate(temp('own'), dir, pick({ scenes: ['a.html', 'sub/c.html'] }), { 'a.html': ['edits.json'] }, free)
  expect(JSON.parse(readFileSync(join(stage.dir, 'edits.json'), 'utf8'))).toEqual({ version: 1, scenes: { 'examples/sub/c.html': { title: { x: 4 } } } })
  expect(all(stage.dir)).not.toContain('examples/edits.json')
  const plain = await stageTemplate(temp('own'), dir, pick(), {}, free)
  expect(all(plain.dir)).not.toContain('edits.json')
  plain.asked('edits.json') // each page looks for it
  expect(plain.lost()).toEqual([])
})

test('what the user did not tick stays out, and is not called lost; a file the Scenes ask for by a name nobody could find is', async () => {
  const dir = film()
  const stage = await stageTemplate(temp('own'), dir, pick({ scenes: ['a.html', 'b.html'] }), {}, free)
  expect(all(stage.dir).filter((f) => /jpg|png|mp4|mp3|wav|notes/.test(f))).toEqual([])
  expect(stage.left).toEqual({ 'a.html': ['my photo.jpg', 'style/grain.png'], 'b.html': ['talk.mp4'] })
  for (const asked of ['examples/my photo.jpg', 'examples/talk.mp4', 'examples/voice.mp3', 'examples/never-there.js', 'grain.png']) stage.asked(asked)
  expect(stage.lost()).toEqual([])
  stage.asked('examples/style/motion.js')
  stage.asked('examples/unused.png') // drawn by a name made while it runs: nobody was asked about it
  expect(stage.lost()).toEqual(['style/motion.js', 'unused.png'])
})

test('what a crash left behind goes at the next start, one still being made stays', async () => {
  const own = temp('own')
  for (const d of ['.saving-999999-1', `.saving-${process.pid}-1`, 'mine']) mkdirSync(join(own, d))
  await dropOldStages(own)
  expect(readdirSync(own).sort()).toEqual([`.saving-${process.pid}-1`, 'mine'])
  await dropOldStages(join(own, 'nothing'))
})

test('a Scene that names files from /project/ is refused: that path is another film in the next Project', async () => {
  const [dir, own] = [film(), temp('own')]
  writeFileSync(join(dir, 'a.html'), '<script src="/project/kc.js"></script>')
  await expect(stageTemplate(own, dir, pick(), {}, free)).rejects.toThrow(/a\.html.*\/project\//)
  expect(readdirSync(own)).toEqual([])
})

test('only Scenes of the film can be picked, a link out of the Project never goes along, and a stop leaves nothing', async () => {
  const [dir, own, out] = [film(), temp('own'), temp('out')]
  await expect(stageTemplate(own, dir, pick({ scenes: ['../a.html'] }), {}, free)).rejects.toThrow('not in this film')
  await expect(stageTemplate(own, dir, pick({ scenes: [] }), {}, free)).rejects.toThrow('Pick at least one Scene')
  await expect(stageTemplate(own, dir, pick({ name: ' ' }), {}, free)).rejects.toThrow('name')
  await expect(stageTemplate(own, dir, pick(), {}, () => Promise.reject(new Error('Stopped')))).rejects.toThrow('Stopped')
  if (process.platform !== 'win32') {
    writeFileSync(join(out, 'secret.js'), 'secret')
    symlinkSync(join(out, 'secret.js'), join(dir, 'secret.js'))
    writeFileSync(join(dir, 'a.html'), '<script src="secret.js"></script>')
    const stage = await stageTemplate(own, dir, pick(), {}, free)
    expect(all(stage.dir)).not.toContain('examples/secret.js')
    rmSync(stage.dir, { recursive: true })
  }
  expect(readdirSync(own)).toEqual([])
})

test('the colours are the film\'s own with the Style\'s after them; without a card, the guide\'s', async () => {
  const dir = film()
  const colors = async (more?: Partial<Pick>) => JSON.parse(readFileSync(join((await stageTemplate(temp('own'), dir, pick(more), {}, free)).dir, 'template.json'), 'utf8')).colors
  expect(await colors({ colors: ['#ABCDEF', 'red', '#abcdef', '#123'] })).toEqual(['#abcdef', '#123', '#ffffff'])
  expect(await colors()).toEqual(['#ffffff'])
  rmSync(join(dir, 'style', 'template.json'))
  expect(await colors()).toEqual(['#e9e6df'])
})

test('a placeholder\'s words are not passed on', async () => {
  const dir = film()
  writeFileSync(join(dir, 'style', 'template.json'), JSON.stringify({ ...CARD, line: 'Here until a real one is in.', standIn: true }))
  expect((await lookAtFilm(dir, {})).line).toBe('The look of Bakery.')
  const stage = await stageTemplate(temp('own'), dir, pick({ line: '' }), {}, free)
  expect(JSON.parse(readFileSync(join(stage.dir, 'template.json'), 'utf8'))).toMatchObject({ line: 'A look of my own.', kinds: ['yours'], bring: 'Your words', colors: ['#ffffff'] })
})

/** A film's encode, as the page streams it. */
const encode = (file: string) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=540x960:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', file], { timeout: 30_000 })
async function save(own: string, dir: string, more: Partial<Pick> = {}) {
  const stage = await stageTemplate(own, dir, pick(more), {}, free)
  encode(join(stage.dir, '.encoded.mp4'))
  return finishTemplate(own, stage, 0.5, new AbortController().signal)
}

test('a name Windows keeps for itself is no folder name', async () => {
  const own = temp('own')
  await save(own, film(), { name: 'Con' })
  expect(readdirSync(own)).toEqual(['con-template'])
})

test('a finished one is on the list as the user\'s own, beside a shipped one in a folder of the same name, and works in another Project', async () => {
  const [dir, own, shipped, second] = [film(), temp('own'), temp('shipped'), temp('second')]
  await save(own, dir, { name: 'Caf\u00e9 / look' })
  await save(own, dir, { name: 'Cafe look' })
  await save(own, dir, { name: '\u732b' })
  expect(readdirSync(own).sort()).toEqual(['cafe-look', 'cafe-look-2', 'template'])
  expect(all(join(own, 'cafe-look')).filter((f) => f.startsWith('.'))).toEqual([])
  write(shipped, Object.fromEntries(all(join(own, 'template')).map((f) => [`cafe-look/${f}`, f === 'template.json' ? JSON.stringify({ ...CARD, name: 'Shipped' }) : 'x'])))
  const said: string[] = []
  const list = await listAllTemplates({ shipped, own }, (line) => said.push(line))
  expect(said).toEqual([])
  expect(list.map((t) => [t.id, t.name, t.own])).toEqual([['own:cafe-look', 'Caf\u00e9 / look', true], ['own:cafe-look-2', 'Cafe look', true], ['own:template', '\u732b', true], ['cafe-look', 'Shipped', false]])
  expect(list[0].kinds).toEqual(['story', 'yours'])

  const [root, id] = templateAt({ shipped, own }, 'own:cafe-look')!
  await copyTemplate(root, id, second)
  expect(readFileSync(join(second, 'style/examples/a.html'), 'utf8')).toContain('../motion.js')
  // Untouched, whichever folder it is from: changing it asks nothing.
  expect(await changeStyle(shipped, 'cafe-look', second, async (p) => rmSync(p, { recursive: true }), false, [shipped, own])).toBe('done')
})

test('no folder of the user\'s own yet is no problem to name; an id is never a path', async () => {
  const shipped = temp('shipped')
  const said: string[] = []
  expect(await listAllTemplates({ shipped, own: join(shipped, 'nothing') }, (line) => said.push(line))).toEqual([])
  expect(said).toEqual([])
  const roots = { shipped: '/s', own: '/o' }
  for (const id of ['', '..', 'own:', 'own:..', 'a/b', 'own:a\\b', '.git', 7]) expect(templateAt(roots, id)).toBeNull()
  expect(templateAt(roots, 'own:a')).toEqual(['/o', 'a'])
  expect(templateAt(roots, 'a')).toEqual(['/s', 'a'])
})

test('a clip ffmpeg cannot read leaves no Template', async () => {
  const [dir, own] = [film(), temp('own')]
  const stage = await stageTemplate(own, dir, pick(), {}, free)
  writeFileSync(join(stage.dir, '.encoded.mp4'), 'not a video')
  await expect(finishTemplate(own, stage, 0, new AbortController().signal)).rejects.toThrow('could not be made')
  expect(readdirSync(own)).toEqual([])
})

test('renaming changes the name on the card only', async () => {
  const [dir, own] = [film(), temp('own')]
  await save(own, dir)
  await renameTemplate(own, 'my-bakery', '  Slow\nbread ')
  expect(readdirSync(own)).toEqual(['my-bakery'])
  expect(JSON.parse(readFileSync(join(own, 'my-bakery', 'template.json'), 'utf8'))).toMatchObject({ name: 'Slow bread', line: 'Warm and slow.' })
  await expect(renameTemplate(own, 'my-bakery', ' ')).rejects.toThrow('name')
  await expect(renameTemplate(own, 'gone', 'X')).rejects.toThrow('not there any more')
  expect(existsSync(join(own, 'gone'))).toBe(false)
})

test('a film of Strips gives its whole Scenes, each once', async () => {
  const dir = film()
  const json = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...json, scenes: [{ file: 'a.html', to: 1 }, 'b.html', { file: 'a.html', from: 1, speed: 2 }] }))
  expect((await lookAtFilm(dir, {})).media.find((m) => m.file === 'my photo.jpg')!.scenes).toEqual(['a.html'])
  const stage = await stageTemplate(temp('own'), dir, pick(), {}, free)
  expect(stage.scenes).toEqual([{ file: 'a.html', page: 'examples/a.html' }])
  expect(JSON.parse(readFileSync(join(stage.dir, 'project.json'), 'utf8')).scenes).toEqual(['examples/a.html'])
})
