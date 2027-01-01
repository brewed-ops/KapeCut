import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import { LIMITS } from '../../renderer/brand/brand'
import { brandOf } from './files'
import { brandStore } from './store'

const PNG = readFileSync('resources/logo/kapecut-32.png')
const PNG2 = readFileSync('resources/logo/kapecut-48.png')
const FONT = readFileSync('src/renderer/styles/fonts/archivo-black-latin.woff2')
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><path fill="#ff5722" d="M0 0h40v20H0z"/></svg>')

let root: string
let bin: string
let brands: ReturnType<typeof brandStore>
beforeEach(() => {
  const at = mkdtempSync(join(tmpdir(), 'kapecut-brand-'))
  ;[root, bin] = [join(at, 'brands'), join(at, 'bin')]
  mkdirSync(bin)
  brands = brandStore(root, async (p) => renameSync(p, join(bin, basename(p))))
})
const one = async (id: string) => (await brands.list()).all.find((b) => b.id === id)!
const why = (job: Promise<unknown>) => job.then(() => 'taken', (e: Error) => e.message)
const files = (id: string) => readdirSync(join(root, id)).sort()

test('a Brand is made, changed and kept: another KapeCut reads the same', async () => {
  expect(await brands.list()).toEqual({ all: [], broken: [], used: null })
  const id = await brands.make()
  await brands.change(id, { name: '  Acme\nCoffee ', colours: [{ hex: '#FF5722', use: 'accent' }], captions: 'tile', headline: 'League Gothic' })
  const now = await brandStore(root, async () => {}).list()
  expect(now.all).toEqual([{ id, name: 'Acme Coffee', logos: {}, colours: [{ hex: '#ff5722', use: 'accent' }], fonts: { headline: { family: 'League Gothic' }, text: { family: 'Geist' } }, captions: 'tile' }])
  expect(now.used).toBe(id) // the first one there is
})

test('what a Brand cannot be is refused, and it stays as it was', async () => {
  const id = await brands.make()
  const was = await one(id)
  const other = await brands.make()
  expect((await one(other)).name).toBe('My brand 2')
  for (const bad of [{ name: ' ' }, { name: 'MY BRAND 2' }, { colours: Array(7).fill({ hex: '#000000', use: 'words' }) }, { colours: [{ hex: 'url(x)', use: 'words' }] }, { colours: [{ hex: '#000000', use: 'x' }] }, { colours: 'red' }, { captions: 'toString' }, { headline: '"; src: url(x)' }])
    expect(await why(brands.change(id, bad)), JSON.stringify(bad)).not.toBe('taken')
  expect(await one(id)).toEqual(was)
})

test('an id is one of the list, never a way to another folder', async () => {
  await brands.make()
  for (const id of ['../bin', '..', '.', '', 'none', 'my-brand/../../bin', null, 3]) {
    expect(await why(brands.change(id, { name: 'x' }))).toBe('That Brand is not there any more')
    expect(await why(brands.delete(id))).toBe('That Brand is not there any more')
  }
  expect(existsSync(bin)).toBe(true)
})

test('a copy has all of it and is its own; a deleted one goes to the trash', async () => {
  const id = await brands.make()
  await brands.logo(id, 'dark', PNG, true)
  const copy = await brands.copy(id)
  expect(await one(copy)).toEqual({ ...(await one(id)), id: copy, name: 'My brand copy' })
  await brands.change(copy, { name: 'Other' })
  expect((await one(id)).name).toBe('My brand')
  await brands.use(copy)
  await brands.delete(copy)
  expect(await brands.list()).toMatchObject({ all: [{ id }], used: null })
  expect(readdirSync(bin)).toEqual([copy])
})

test('one is used for new films, or none', async () => {
  const [a, b] = [await brands.make(), await brands.make()]
  expect((await brands.list()).used).toBe(a)
  await brands.use(b)
  expect((await brands.list()).used).toBe(b)
  await brands.use(null)
  expect((await brands.list()).used).toBeNull()
  expect(await why(brands.use('../x'))).toBe('That Brand is not there any more')
})

test('a logo is what its bytes say, under a name KapeCut gives; a new one takes the place of the old', async () => {
  const id = await brands.make()
  await brands.logo(id, 'dark', new Uint8Array(PNG), true)
  const { dark } = (await one(id)).logos
  expect(dark).toEqual({ file: expect.stringMatching(/^logo-[0-9a-f]{12}\.png$/), clear: true })
  expect(readFileSync(join(root, id, dark!.file))).toEqual(PNG)
  await brands.logo(id, 'light', PNG, true) // the same picture for both is one file
  await brands.logo(id, 'dark', PNG2, false)
  expect(files(id)).toEqual(['brand.json', dark!.file, (await one(id)).logos.dark!.file].sort())
  await brands.logo(id, 'light', null, false)
  expect((await one(id)).logos).toEqual({ dark: { file: expect.any(String), clear: false } })
  expect(files(id)).toHaveLength(2)
})

test('what is no logo is refused and leaves nothing', async () => {
  const id = await brands.make()
  const not = 'A logo is a PNG, SVG, WebP or JPG'
  for (const bad of [Buffer.from('<html><script>1</script></html>'), Buffer.from('MZ program'), Buffer.from('GIF89a'), FONT, Buffer.alloc(0), 'text', { length: 4 }]) expect(await why(brands.logo(id, 'dark', bad, true))).toBe(not)
  expect(await why(brands.logo(id, 'dark', Buffer.alloc(LIMITS.logo + 1, PNG), true))).toBe('That logo is over 10 MB. Save a smaller one')
  expect(await why(brands.logo(id, '__proto__', PNG, true))).not.toBe('taken')
  expect(files(id)).toEqual(['brand.json'])
})

test('an SVG is kept as a still picture: one with a program, a movement or a file from elsewhere is refused', async () => {
  const id = await brands.make()
  await brands.logo(id, 'dark', SVG, true)
  const { file } = (await one(id)).logos.dark!
  expect(readFileSync(join(root, id, file), 'utf8')).toContain('<svg width="40" height="20"')
  const svg = (inside: string, more = '') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"${more}>${inside}</svg>`)
  for (const bad of [svg('<script>alert(1)</script>'), svg('', ' onload="alert(1)"'), svg('<animate/>'), svg('<foreignObject/>'), svg('<image href="https://evil.test/a.png"/>'), svg('<a href="javascript:alert(1)"/>')])
    expect(await why(brands.logo(id, 'dark', bad, true))).toMatch(/Save it as a PNG/)
  expect((await one(id)).logos.dark!.file).toBe(file)
  expect(files(id)).toHaveLength(2)
})

test('a font is what its bytes say; its own name is shown and is no part of a path', async () => {
  const id = await brands.make()
  await brands.font(id, 'headline', new Uint8Array(FONT), '../../etc/My "Font"; x.exe.woff2')
  const { headline } = (await one(id)).fonts
  expect(headline).toEqual({ family: 'etc My Font x exe', file: expect.stringMatching(/^font-[0-9a-f]{12}\.woff2$/) })
  expect(files(id)).toEqual(['brand.json', headline.file])
  for (const bad of [PNG, SVG, Buffer.from('nothing')]) expect(await why(brands.font(id, 'text', bad, 'a.ttf'))).toBe('A font is a TTF, OTF, WOFF or WOFF2 file')
  expect(await why(brands.font(id, 'text', Buffer.alloc(LIMITS.font + 1, FONT), 'a.woff2'))).toBe('That font is over 20 MB. Use a smaller one')
  await brands.change(id, { headline: 'Geist' })
  expect(files(id)).toEqual(['brand.json'])
})

test('a damaged one is named, the others still work, and it can be deleted', async () => {
  const good = await brands.make()
  const ids = []
  for (const name of ['Half', 'Gone logo', 'Way out', 'Big', 'Link']) {
    const id = await brands.make()
    await brands.change(id, { name })
    await brands.logo(id, 'dark', PNG, true)
    ids.push(id)
  }
  const [half, gone, out, big, link] = ids
  const card = (id: string) => join(root, id, 'brand.json')
  writeFileSync(card(half), readFileSync(card(half), 'utf8').slice(0, 60))
  const logo = async (id: string) => join(root, id, (await one(id)).logos.dark!.file)
  rmSync(await logo(gone))
  writeFileSync(card(out), readFileSync(card(out), 'utf8').replace(/logo-[^"]+/, '../../secret.png'))
  truncateSync(card(big), 200_000)
  const linked = await logo(link)
  rmSync(linked)
  if (process.platform !== 'win32') symlinkSync('/etc/hosts', linked)
  const now = await brands.list()
  expect(now.all.map((b) => b.id)).toEqual([good])
  expect(now.broken.map((b) => [b.id, b.name, !!b.why]).sort()).toEqual([[half, 'Half', true], [gone, 'Gone logo', true], [out, 'Way out', true], [big, big, true], [link, 'Link', true]].sort())
  expect(await brands.make()).toBeTruthy()
  await brands.delete(half)
  expect((await brands.list()).broken).toHaveLength(4)
})

test('only a file a Brand names is given to the page', async () => {
  const id = await brands.make()
  await brands.logo(id, 'dark', PNG, true)
  const { file } = (await one(id)).logos.dark!
  expect(brands.fileAt(`/brands/${id}/${file}`)).toBe(join(root, id, file))
  for (const path of [`/brands/${id}/brand.json`, `/brands/${id}/..%2Fused.json`, `/brands/..%2Fbin/${file}`, `/brands/${id}/${file}/x`, '/brands/', `/x/${id}/${file}`]) expect(brands.fileAt(path), path).toBeNull()
})

test('a film gets a copy that stays when the Brand changes or goes, and another takes its place whole', async () => {
  const film = mkdtempSync(join(tmpdir(), 'kapecut-film-'))
  expect(await brandOf(film)).toBeNull()
  const id = await brands.make()
  await brands.logo(id, 'dark', PNG, true)
  await brands.font(id, 'text', FONT, 'Mine.woff2')
  const { id: _, ...was } = await one(id)
  expect(await brands.giveTo(film, id)).toEqual(was)
  expect(readdirSync(join(film, 'brand'))).toEqual(expect.arrayContaining(files(id)))
  await brands.logo(id, 'dark', PNG2, true)
  await brands.delete(id)
  expect(await brandOf(film)).toEqual(was)

  const other = await brands.make()
  await brands.change(other, { name: 'Other' })
  await brands.giveTo(film, other)
  expect(await brandOf(film)).toMatchObject({ name: 'Other', logos: {} })
  expect(readdirSync(join(film, 'brand')).filter((f) => f.startsWith('logo'))).toEqual([])
  expect(readdirSync(join(film, '.kapecut'))).toEqual([])
})

test('the film’s copy that goes, for another or for none, is in the Trash as it was; one that cannot go there stays', async () => {
  const film = mkdtempSync(join(tmpdir(), 'kapecut-film-'))
  const bin = mkdtempSync(join(tmpdir(), 'kapecut-bin-'))
  let full = false
  const its = brandStore(root, async (dir) => (full ? Promise.reject(new Error('no Trash here')) : renameSync(dir, join(bin, `${readdirSync(bin).length} ${basename(dir)}`))))
  const [one, two] = [await its.make(), await its.make()]
  await its.giveTo(film, one)
  writeFileSync(join(film, 'brand/brand.json'), readFileSync(join(film, 'brand/brand.json'), 'utf8').replace('My brand', 'By hand'))
  await its.giveTo(film, two)
  expect(readdirSync(bin)).toEqual(['0 brand'])
  expect(readFileSync(join(bin, '0 brand/brand.json'), 'utf8')).toContain('By hand')
  full = true
  for (const id of [one, null]) await expect(its.giveTo(film, id)).rejects.toThrow('could not go to the Trash')
  expect((await brandOf(film))!.name).toBe('My brand 2')
  full = false
  await its.giveTo(film, null)
  expect([await brandOf(film), readdirSync(bin), readdirSync(film), readdirSync(join(film, '.kapecut'))]).toEqual([null, ['0 brand', '1 brand'], ['.kapecut'], []])
})

test('a folder called brand that is the user’s own is never written over', async () => {
  const film = mkdtempSync(join(tmpdir(), 'kapecut-film-'))
  const id = await brands.make()
  mkdirSync(join(film, 'brand'))
  writeFileSync(join(film, 'brand/plan.txt'), 'mine')
  expect(await why(brands.giveTo(film, id))).toMatch(/has a folder called brand/)
  rmSync(join(film, 'brand/plan.txt'))
  await brands.giveTo(film, id)
  writeFileSync(join(film, 'brand/notes.txt'), 'mine') // beside a Brand too
  expect(await why(brands.giveTo(film, id))).toMatch(/has a folder called brand/)
  expect(readFileSync(join(film, 'brand/notes.txt'), 'utf8')).toBe('mine')
  if (process.platform === 'win32') return
  const away = mkdtempSync(join(tmpdir(), 'kapecut-away-'))
  rmSync(join(film, 'brand'), { recursive: true })
  symlinkSync(away, join(film, 'brand'))
  expect(await why(brands.giveTo(film, id))).toMatch(/has a folder called brand/)
  expect([readdirSync(away), statSync(away).isDirectory()]).toEqual([[], true])
})
