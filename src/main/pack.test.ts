import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { crc32, type ZlibOptions } from 'node:zlib'
import { expect, test, vi } from 'vitest'
import { holdsLine, install, lookAtPack, makePack, unpack } from './pack'
import { placeIn, withoutTraces } from './private-parts'
import { dropOldStages } from './save-template'
import { changeStyle, listAllTemplates, listTemplates, readStyle } from './templates'
import { isPlainPath, LIMITS, readZip, writeZip } from './zip'

// The most each unpacking was allowed to give.
const { caps } = vi.hoisted(() => ({ caps: [] as (number | undefined)[] }))
vi.mock('node:zlib', async (real) => {
  const zlib = await real<typeof import('node:zlib')>()
  return { ...zlib, inflateRaw: (data: Buffer, o: ZlibOptions, done: never) => (caps.push(o.maxOutputLength), zlib.inflateRaw(data, o, done)) }
})

// Packs (ADR 0029): a Template as one file, and the way back in from somebody nobody knows.
const STAND_IN = 'src/e2e/fixtures/templates/stand-in'
const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const write = (dir: string, files: Record<string, string | Buffer>) => {
  for (const [f, data] of Object.entries(files)) (mkdirSync(dirname(join(dir, f)), { recursive: true }), writeFileSync(join(dir, f), data))
}
const tree = (dir: string) =>
  Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => !d.isDirectory()).map((d) => join(d.parentPath, d.name).slice(dir.length + 1).replaceAll('\\', '/')).sort().map((f) => [f, readFileSync(join(dir, f)).toString('base64')]))
const mine = (more: Record<string, string | Buffer> = {}) => {
  const dir = join(temp('mine'), 'look')
  cpSync(STAND_IN, dir, { recursive: true })
  write(dir, more)
  return dir
}
const noTrash = () => Promise.reject(new Error('nothing goes to the trash here'))
/** The files of a good pack, some of them others. */
const good = async (more: Record<string, string | Buffer> = {}) => {
  const files = await readZip(await makePack(mine(), ''))
  for (const [f, data] of Object.entries(more)) files.set(f, Buffer.from(data as string))
  return files
}
/** Tries to open these bytes as a pack: why not, and that nothing of it stayed. */
async function refused(zip: Buffer) {
  const root = temp('refused')
  const own = join(root, 'templates')
  writeFileSync(join(root, 'a.kapepack'), zip)
  const why = await unpack(own, join(root, 'a.kapepack')).then(() => 'taken', (e: Error) => e.message)
  expect(existsSync(own) ? readdirSync(own) : []).toEqual([])
  expect(readdirSync(root).filter((f) => !['a.kapepack', 'templates'].includes(f))).toEqual([])
  return why
}
/** The place of a file's record in the list at the end of a zip. */
const recordOf = (zip: Buffer, name: string) => zip.lastIndexOf(Buffer.from(name)) - 46

test('the credit of a look and the licence beside it go along: in a pack, and in a film started from it', async () => {
  const dir = mine({ 'LICENSE.txt': 'MIT License' })
  write(dir, { 'template.json': JSON.stringify({ ...JSON.parse(readFileSync(join(dir, 'template.json'), 'utf8')), credit: 'Somebody, MIT' }) })
  const [own, film] = [join(temp('credit'), 'templates'), temp('film')]
  writeFileSync(join(film, 'look.kapepack'), await makePack(dir, 'Ana'))
  const pack = await unpack(own, join(film, 'look.kapepack'))
  expect(pack).toMatchObject({ from: 'Ana', template: { credit: 'Somebody, MIT' } })
  await changeStyle(own, await install(own, pack, { trash: noTrash }), film, noTrash, false)
  expect(JSON.parse(readFileSync(join(film, 'style', 'template.json'), 'utf8')).credit).toBe('Somebody, MIT')
  expect(readFileSync(join(film, 'style', 'LICENSE.txt'), 'utf8')).toBe('MIT License')
})

test('round trip: shared, installed where nothing was, on the wall as the user\'s own, and the look of a new film', async () => {
  const dir = mine({ 'sounds/pop.wav': 'sound', 'fonts/päper bold.woff2': 'font' })
  const file = join(temp('sent'), 'look.kapepack')
  writeFileSync(file, await makePack(dir, '  Ana\n B. '))
  const own = join(temp('clean'), 'templates')
  const pack = await unpack(own, file)
  expect(pack).toMatchObject({ from: 'Ana B.', template: { name: 'Stand-in' } })
  expect(await listTemplates(own, () => {})).toEqual([]) // not one yet
  const folder = await install(own, pack, { trash: noTrash })
  expect(folder).toBe('stand-in')
  const [got, sent] = [tree(join(own, folder)), tree(dir)]
  expect(Object.keys(got)).toEqual(Object.keys(sent))
  for (const f of Object.keys(sent).filter((f) => !/template\.json|\.(jpg|mp4)$/.test(f))) expect(got[f], f).toBe(sent[f])
  const all = await listAllTemplates({ own, shipped: temp('none') }, () => {})
  expect(all).toMatchObject([{ id: 'own:stand-in', name: 'Stand-in', own: true }])
  if (process.platform !== 'win32') expect(statSync(join(own, folder, 'motion.js')).mode & 0o111).toBe(0) // nothing in it can be run as a program

  const film = temp('film')
  expect(await changeStyle(own, folder, film, noTrash, false)).toBe('done')
  expect(await readStyle(film)).toEqual({ name: 'Stand-in' })
  expect(tree(join(film, 'style'))).toEqual(got)
  // And on to the next: what it says about who made it goes along until it is said anew.
  expect((await lookAtPack(join(own, folder), '')).from).toBe('Ana B.')
  writeFileSync(file, await makePack(join(own, folder), ''))
  expect((await unpack(own, file)).from).toBe('')
})

test('another program reads the file as well', async () => {
  const file = join(temp('sent'), 'look.zip')
  writeFileSync(file, await makePack(mine(), ''))
  const list = (() => {
    try {
      return execFileSync('python3', ['-I', '-c', 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("\\n".join(z.namelist()))', file], { encoding: 'utf8', timeout: 30_000 })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null // no Python on this computer
      throw e
    }
  })()
  if (list) expect(list.trim().split(/\r?\n/).sort()).toEqual(Object.keys(tree(STAND_IN)).sort())
})

test('hidden files, links, Notes and the brief stay behind without a word; a kind no Template needs is named', async () => {
  const dir = mine({ '.kapecut/brief.json': 'secret', '.DS_Store': 'x', 'examples/.git/config': 'x', 'notes.json': 'secret', 'notes/note-1.png': 'secret', 'examples/notes.json': 'secret', 'brief.md': 'secret', 'Thumbs.db': 'x', 'tool.exe': 'MZ', 'run.sh': 'x' })
  if (process.platform !== 'win32') symlinkSync(join(dir, 'motion.js'), join(dir, 'link.js'))
  expect(await lookAtPack(dir, '')).toEqual({ name: 'Stand-in', from: '', holds: 'In it: the written guide, the motion code, 3 example Scenes and 1 font.', out: ['run.sh', 'tool.exe'], names: [] })
  expect([...(await readZip(await makePack(dir, ''))).keys()].sort()).toEqual(Object.keys(tree(STAND_IN)).sort())
})

test('a place on the user\'s computer in a text stops it, by the file\'s name; their name there is said', async () => {
  await expect(lookAtPack(mine({ 'examples/a.html': '<!-- from /Users/somebody/Movies/film/a.html -->' }), '')).rejects.toThrow('examples/a.html names a place on your computer (/Users/somebody/Movies/film/a.html)')
  await expect(makePack(mine({ 'logo.svg': '<svg export="C:\\Users\\somebody\\logo.png"/>' }), '')).rejects.toThrow('logo.svg')
  expect((await lookAtPack(mine({ 'examples/a.html': 'made by Somebody.', 'examples/b.html': 'somebodyelse' }), 'somebody')).names).toEqual(['examples/a.html'])
  for (const text of ['file:///D:/work/a.html', '"/home/me/a.js"', 'C:\\\\work\\\\a.js', '(/Volumes/Disk/a.png)']) expect(placeIn(text), text).not.toBe('')
  for (const text of ['../motion.js', 'https://example.com/home/me/a', 'opened from file://, too', '/project/a.html', '/x:\\s+/', 'a.b/Users/me/']) expect(placeIn(text), text).toBe('')
})

test('no shipped Template would be stopped or lose a file', async () => {
  for (const d of readdirSync('skills/templates')) expect((await lookAtPack(join('skills/templates', d), '')).out, d).toEqual([])
}, 60_000)

test('what a photo or a film tells about its maker is taken out, and it looks the same', () => {
  const dir = temp('photo')
  const run = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 30_000 })
  run('-f', 'lavfi', '-i', 'testsrc=s=64x48', '-frames:v', '1', join(dir, 'a.jpg'))
  run('-f', 'lavfi', '-i', 'testsrc=s=64x48', '-frames:v', '1', join(dir, 'a.png'))
  run('-f', 'lavfi', '-i', 'testsrc=s=64x48:d=0.2', '-pix_fmt', 'yuv420p', '-metadata', 'title=SECRET', '-metadata', 'location=+14.5995+120.9842/', '-movflags', '+faststart', join(dir, 'a.mp4'))
  // As a phone writes it: turned a quarter, with the place beside it.
  const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 44]), Buffer.from('Exif\0\0II*\0'), Buffer.from([8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('GPS SECRET')])
  const plain = readFileSync(join(dir, 'a.jpg'))
  writeFileSync(join(dir, 'a.jpg'), Buffer.concat([plain.subarray(0, 2), exif, plain.subarray(2)]))
  const note = Buffer.from('tEXtAuthor\0SECRET')
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(note.length - 4)
  sum.writeUInt32BE(crc32(note))
  const drawn = readFileSync(join(dir, 'a.png'))
  writeFileSync(join(dir, 'a.png'), Buffer.concat([drawn.subarray(0, 33), length, note, sum, drawn.subarray(33)])) // after its first chunk
  const pixels = (f: string) => execFileSync('ffmpeg', ['-v', 'error', '-noautorotate', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 30_000 }).toString('base64')
  for (const f of ['a.jpg', 'a.png', 'a.mp4']) {
    const before = readFileSync(join(dir, f))
    expect(/SECRET|\+14\.59/.test(before.toString('latin1')), f).toBe(true)
    const after = withoutTraces(f, before)
    expect(after.toString('latin1'), f).not.toMatch(/SECRET|\+14\.59/)
    writeFileSync(join(dir, `clean-${f}`), after)
    expect(pixels(join(dir, `clean-${f}`)), f).toBe(pixels(join(dir, f)))
  }
  const turned = withoutTraces('a.jpg', readFileSync(join(dir, 'a.jpg')))
  expect(turned.subarray(2, 40).toString('hex')).toBe('ffe1002245786966' + '00004d4d002a00000008' + '0001011200030000000100060000' + '00000000' + turned.subarray(38, 40).toString('hex'))
  const chunk = (kind: string, body: Buffer) => Buffer.concat([Buffer.from(kind), Buffer.from([body.length, 0, 0, 0]), body])
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('VP8X', Buffer.from([0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0])), chunk('VP8 ', Buffer.from('pictur')), chunk('EXIF', Buffer.from('SECRET'))])
  const webp = withoutTraces('a.webp', Buffer.concat([Buffer.from('RIFF'), Buffer.from([body.length, 0, 0, 0]), body]))
  expect(webp.toString('latin1')).not.toContain('SECRET')
  expect([webp.readUInt32LE(4), webp[20]]).toEqual([webp.length - 8, 0])
  for (const f of ['a.jpg', 'a.png', 'a.webp', 'a.mp4']) for (const odd of ['', 'x', 'not a picture at all']) expect(withoutTraces(f, Buffer.from(odd)).toString()).toBe(odd)
})

test('a name that leads out, is hidden, or that a system reads another way is refused, and nothing is unpacked', async () => {
  const bad = ['../evil.js', 'a/../../evil.js', '..', '/etc/evil.js', 'C:/evil.js', 'C:evil.js', '..\\evil.js', 'a\\b.js', '//host/share/a.js', './a.js', 'a//b.js', '.hidden.js', 'examples/.git/a.js', '__MACOSX/._a.js', 'CON.js', 'aux', 'examples/nul.tar.js', 'COM1.js', 'lpt¹.js', 'a.js.', 'a.js ', ' a.js', 'dir./a.js', 'a\0.js', 'a\n.js', 'a\u202esj.exe.js', 'a:b.js', 'a?.js', `${'x'.repeat(121)}.js`, `${'d/'.repeat(10)}a.js`]
  for (const name of bad) {
    expect(isPlainPath(name), JSON.stringify(name)).toBe(false)
    expect(await refused(await writeZip(await good({ [name]: 'evil' }))), JSON.stringify(name)).toContain('a name KapeCut does not take')
  }
  for (const name of ['a.js', 'examples/my photo (2).jpg', 'fonts/päper.woff2', 'console.js', 'examples/v1.2/com10.js', '写真.png']) expect(isPlainPath(name), name).toBe(true)
})

test('links, programs, two files of one name and a password are refused', async () => {
  const link = await writeZip(await good({ 'link.js': '/etc/passwd' }))
  link.writeUInt32LE((0o120777 << 16) >>> 0, recordOf(link, 'link.js') + 38)
  expect(await refused(link)).toContain('a link to another place')
  for (const name of ['setup.exe', 'run.sh', 'run.command', 'a.app/Contents/run', 'lib.dylib', 'a.lnk', 'a.html.scr', 'inner.zip', 'a.wasm']) expect(await refused(await writeZip(await good({ [name]: 'x' }))), name).toContain('no use for')
  expect(await refused(await writeZip(await good({ 'Motion.js': 'x' })))).toContain('two files of one name')
  expect(await refused(await writeZip(await good({ 'motion.js/a.js': 'x' })))).toContain('two files of one name')
  expect(await refused(await writeZip(await good({ 'e\u0301.js': 'x', '\u00e9.js': 'y' })))).toContain('two files of one name')
  const locked = await writeZip(await good())
  locked.writeUInt16LE(0x801, recordOf(locked, 'motion.js') + 8)
  expect(await refused(locked)).toContain('password')
})

test('a zip bomb is refused by what it says, and stopped when it lies', async () => {
  expect(await refused(await writeZip(await good({ 'big.txt': Buffer.alloc(8 * 2 ** 20) as never })))).toContain('far more than a Template needs')
  // It says the file is small: unpacking ends at what it said.
  const lies = await writeZip(await good({ 'big.txt': Buffer.alloc(8 * 2 ** 20) as never }))
  lies.writeUInt32LE(1000, recordOf(lies, 'big.txt') + 24)
  caps.length = 0
  expect(await refused(lies)).toContain('damaged')
  expect(caps.at(-1)).toBe(1000)
  const huge = await writeZip(await good())
  huge.writeUInt32LE(LIMITS.one + 1, recordOf(huge, 'motion.js') + 24)
  expect(await refused(huge)).toContain('far more than a Template needs')
  // Many that are each small enough.
  const [a, b, c] = [1, 2, 3].map(() => randomBytes(2 ** 20) as never)
  const sum = await writeZip(await good({ 'a.txt': a, 'b.txt': b, 'c.txt': c }))
  for (const f of ['a.txt', 'b.txt', 'c.txt']) sum.writeUInt32LE(90 * 2 ** 20, recordOf(sum, f) + 24)
  expect(await refused(sum)).toContain('far more than a Template needs')
  expect(await refused(await writeZip(new Map(Array.from({ length: 501 }, (_, i) => [`${i}.txt`, Buffer.from('x')]))))).toContain('over 500 files')
  // The same bytes for many files.
  const over = await writeZip(await good({ 'a.txt': 'aaaa', 'b.txt': 'bbbb' }))
  over.writeUInt32LE(over.readUInt32LE(recordOf(over, 'a.txt') + 42), recordOf(over, 'b.txt') + 42)
  expect(await refused(over)).toContain('damaged')
})

test('a file that is no pack, is cut short, changed on the way or holds no whole Template is refused in plain words', async () => {
  const whole = await writeZip(await good())
  for (const zip of [Buffer.alloc(0), Buffer.from('hello'), Buffer.alloc(100), whole.subarray(0, whole.length - 40), whole.subarray(100), Buffer.concat([Buffer.from('#!/bin/sh\n'), whole]), Buffer.concat([whole, Buffer.from('more')])]) expect(await refused(zip)).toContain('not a KapeCut pack, or it is damaged')
  const changed = Buffer.from(whole)
  changed[changed.indexOf('motion.js') + 40] ^= 1
  expect(await refused(changed)).toContain('damaged')
  const noise = randomBytes(1000)
  const stored = await writeZip(await good({ 'a.txt': noise as never })) // as it is, so only its sum can tell
  stored[stored.indexOf(noise) + 500] ^= 1
  expect(await refused(stored)).toContain('damaged')
  // The record before a file says another name than the list does.
  const two = Buffer.from(whole)
  two.write('m0tion.js', two.indexOf('motion.js'))
  expect(await refused(two)).toContain('damaged')
  const without = await good()
  without.delete('style.md')
  expect(await refused(await writeZip(without))).toBe('This pack holds no whole Template: style.md is missing')
  expect(await refused(await writeZip(await good({ 'template.json': '{ "name": ' })))).toContain('template.json is not valid JSON')
  // Any byte of the list and of the end may be another: it is refused or it is the same pack, never a crash or a file outside.
  for (let at = whole.readUInt32LE(whole.length - 6); at < whole.length; at += 7) {
    const odd = Buffer.from(whole)
    odd[at] ^= 0xff
    await readZip(odd).then((files) => [...files.keys()].forEach((f) => expect(isPlainPath(f)).toBe(true)), (e: Error) => expect(e.message).toMatch(/pack/))
  }
})

test('one of the same name: beside it under another name, or in its place with the old one in the trash; a trash that refuses changes nothing', async () => {
  const [own, bin, file] = [join(temp('own'), 'templates'), temp('bin'), join(temp('sent'), 'a.kapepack')]
  writeFileSync(file, await makePack(mine({ 'motion.js': 'const motion = { new: 1 }' }), ''))
  cpSync(STAND_IN, join(own, 'stand-in'), { recursive: true })
  const old = tree(join(own, 'stand-in'))
  expect(await install(own, await unpack(own, file), { name: 'Stand-in 2', trash: noTrash })).toBe('stand-in-2')
  expect((await listTemplates(own, () => {})).map((t) => t.name)).toEqual(['Stand-in', 'Stand-in 2'])
  expect(tree(join(own, 'stand-in'))).toEqual(old)

  await expect(install(own, await unpack(own, file), { instead: 'stand-in', trash: noTrash })).rejects.toThrow('nothing was changed')
  expect(readdirSync(own).sort()).toEqual(['stand-in', 'stand-in-2'])
  expect(tree(join(own, 'stand-in'))).toEqual(old)

  const now = await install(own, await unpack(own, file), { instead: 'stand-in', trash: async (p) => renameSync(p, join(bin, 'old')) })
  expect(readFileSync(join(own, now, 'motion.js'), 'utf8')).toBe('const motion = { new: 1 }')
  expect(tree(join(bin, 'old'))).toEqual(old)
  expect((await listTemplates(own, () => {})).map((t) => t.name)).toEqual(['Stand-in', 'Stand-in 2'])
})

test('a pack that was open when KapeCut went away goes at the next start', async () => {
  const own = temp('own')
  const gone = Number(execFileSync(process.execPath, ['-p', 'process.pid'], { encoding: 'utf8' }))
  for (const d of [`.installing-${gone}-1`, `.installing-${process.pid}-1`]) mkdirSync(join(own, d))
  await dropOldStages(own)
  expect(readdirSync(own)).toEqual([`.installing-${process.pid}-1`])
})

test('what is in it, in one line', () => {
  expect(holdsLine(['style.md', 'motion.js', 'clip.mp4', 'still.jpg', 'examples/a.html', 'a.woff2', 'b.woff2', 'examples/1.jpg', 'examples/2.jpg', '3.png', '4.png', 'pop.wav', 'examples/talk.mp4'])).toBe(
    'In it: the written guide, the motion code, 1 example Scene, 2 fonts, 4 pictures (1.jpg, 2.jpg, 3.png and more), 1 video (talk.mp4) and 1 sound (pop.wav).',
  )
})
