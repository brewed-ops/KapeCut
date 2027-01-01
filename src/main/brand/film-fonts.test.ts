import { mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { beforeEach, expect, test } from 'vitest'
import { FAMILIES } from './film-fonts'
import { brandOf } from './files'
import { brandStore } from './store'

const FONT = readFileSync('skills/templates/red-thread/fonts/league-gothic.woff2')
let at: string, film: string
let brands: ReturnType<typeof brandStore>
beforeEach(() => {
  at = mkdtempSync(join(tmpdir(), 'kapecut-film-fonts-'))
  film = mkdtempSync(join(at, 'film-'))
  brands = brandStore(join(at, 'brands'), async (p) => renameSync(p, join(mkdtempSync(join(at, 'bin-')), basename(p))))
})
/** The fonts the film's own fonts.js gives a Scene: each family with the bytes of its file and its weights. */
async function loaded() {
  const given: { family: string; bytes: Buffer; weight?: string }[] = []
  class FontFace {
    constructor(public family: string, src: string, more: { weight?: string }) {
      given.push({ family, bytes: readFileSync(new URL(/url\("(.+)"\)/.exec(src)![1])), weight: more.weight })
    }
    load = async () => this
  }
  const window: { brandFonts?: Promise<unknown> } = {}
  runInNewContext(readFileSync(join(film, 'brand/fonts.js'), 'utf8'), { window, FontFace, URL, document: { fonts: { add() {} }, currentScript: { src: `file://${film}/brand/fonts.js?v=1` } } })
  await window.brandFonts
  return given
}

test('a film has the files of KapeCut’s own fonts and of the user’s, so it opens on another computer', async () => {
  const id = await brands.make()
  await brands.change(id, { headline: 'Archivo Black' })
  await brands.font(id, 'text', FONT, 'shop.woff2')
  await brands.giveTo(film, id)
  const fonts = await loaded()
  const own = (await brandOf(film))!.fonts
  expect(own.headline).toEqual({ family: 'Archivo Black' }) // still KapeCut's, for the lists that offer it
  expect([...new Set(fonts.map((f) => f.family))]).toEqual(['Archivo Black', own.text.family])
  expect(fonts.at(-1)!.bytes).toEqual(FONT)
  expect(fonts.map((f) => f.bytes)).toContainEqual(readFileSync('src/renderer/styles/fonts/archivo-black-latin.woff2'))
  expect(readdirSync(join(film, 'brand'))).toContain('OFL-archivo-black.txt')
})

test('each font KapeCut offers for a Brand comes along', async () => {
  const offered = [...new Set([...readFileSync('src/renderer/over/fonts.ts', 'utf8').matchAll(/family: '([^']+)', url/g)].map((m) => m[1]))]
  expect(FAMILIES.sort()).toEqual(offered.sort())
  const id = await brands.make()
  for (const family of offered) {
    await brands.change(id, { headline: family, text: family })
    await brands.giveTo(film, id) // in place of the one there
    expect((await loaded()).every((f) => f.family === family && f.bytes.length > 5000), family).toBe(true)
    expect(readdirSync(join(film, 'brand')).filter((f) => f.startsWith('OFL-'))).toHaveLength(1)
  }
})

test('a Brand is taken out of a film, but never a folder with the user’s own files', async () => {
  const id = await brands.make()
  await brands.giveTo(film, id)
  await brands.giveTo(film, null)
  expect(await brandOf(film)).toBeNull()
  expect(readdirSync(film)).not.toContain('brand')
  await brands.giveTo(film, null) // none there
  await brands.giveTo(film, id)
  writeFileSync(join(film, 'brand/notes.txt'), 'mine')
  await expect(brands.giveTo(film, null)).rejects.toThrow('files of yours')
  expect(readFileSync(join(film, 'brand/notes.txt'), 'utf8')).toBe('mine')
})
