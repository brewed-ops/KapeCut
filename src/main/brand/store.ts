import { lstatSync } from 'node:fs'
import { lstat, mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { NEW_BRAND, type Brand, type BrandChange, type Brands, type FontRole, type Ground } from '../../renderer/brand/brand'
import { inLine } from '../brief'
import { orGone, writeAtomic } from '../owned-writes'
import { keptFile } from '../recent-projects'
import { slug } from '../save-template'
import { asBrand, cardText, copyToFilm, FILE, filesOf, nameIn, readBrand, takeFile, writeCopy } from './files'

const ID = /^[a-z0-9][a-z0-9-]{0,99}$/
const isFolder = (path: string) => !!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()

/**
 * The user's Brands (ADR 0041), in root: a folder each, and used.json, which names the one for new films. All it is given may come from the page, so all of it is checked;
 * what it throws is for the user to read. trash: moves a folder to the OS trash.
 */
export function brandStore(root: string, trash: (dir: string) => Promise<void>) {
  const used = keptFile(join(root, 'used.json'), (json) => (typeof json === 'string' ? json : null))
  /** The folder of one on the list. */
  const at = (id: unknown) => {
    if (typeof id !== 'string' || !ID.test(id) || !isFolder(join(root, id))) throw new Error('That Brand is not there any more')
    return join(root, id)
  }

  async function list(): Promise<Brands> {
    const ids = (await readdir(root).catch(() => [])).filter((id) => ID.test(id) && isFolder(join(root, id)))
    const [all, broken]: [Brands['all'], Brands['broken']] = [[], []]
    for (const id of ids) {
      const dir = join(root, id)
      await readBrand(dir).then((brand) => all.push({ id, ...brand }), async (e: Error) => broken.push({ id, name: (await nameIn(dir)) ?? id, why: e.message }))
    }
    const one = used.saved()
    return { all: all.sort((a, b) => a.name.localeCompare(b.name)), broken, used: all.some((b) => b.id === one) ? one : null }
  }
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  const freeName = async (name: string) => {
    const { all } = await list()
    for (let i = 1; ; i++) {
      const next = i === 1 ? name : `${name} ${i}`
      if (!all.some((b) => same(b.name, next))) return next
    }
  }
  /** Writes the changed Brand, then removes the files it no longer names. */
  async function save(dir: string, next: Brand) {
    const brand = asBrand(next)
    await writeAtomic(join(dir, 'brand.json'), cardText(brand))
    const named = filesOf(brand)
    for (const f of await readdir(dir)) if (FILE.test(f) && !named.includes(f)) await rm(join(dir, f), { force: true, maxRetries: 5 }).catch(() => {}) // one that is open goes next time
  }
  const change = (id: unknown, how: (brand: Brand, dir: string) => Promise<Brand>) =>
    inLine(async () => {
      const dir = at(id)
      await save(dir, await how(await readBrand(dir), dir))
    })
  /** A folder of its own for a Brand, with the files of it that are in from. */
  async function place(brand: Brand, from: string) {
    await mkdir(root, { recursive: true })
    const plain = slug(brand.name, 'brand')
    let id = plain
    for (let i = 2; await lstat(join(root, id)).catch(() => null); i++) id = `${plain}-${i}`
    await orGone(join(root, id), writeCopy(from, brand, join(root, id)))
    return id
  }

  return {
    list,
    /** The first one there is, is for new films until the user says otherwise. */
    make: () =>
      inLine(async () => {
        const first = !(await list()).all.length
        const id = await place({ ...NEW_BRAND, name: await freeName(NEW_BRAND.name) }, root)
        if (first) await used.change(() => id)
        return id
      }),
    copy: (id: unknown) =>
      inLine(async () => {
        const dir = at(id)
        const brand = await readBrand(dir)
        return place({ ...brand, name: await freeName(`${brand.name.slice(0, 50)} copy`) }, dir)
      }),
    change: (id: unknown, to: unknown) =>
      change(id, async (brand) => {
        const { name, colours, captions, headline, text } = (to ?? {}) as BrandChange
        const next = asBrand({
          ...brand,
          ...(name !== undefined && { name }),
          ...(colours !== undefined && { colours }),
          ...(captions !== undefined && { captions }),
          fonts: { headline: headline === undefined ? brand.fonts.headline : { family: headline }, text: text === undefined ? brand.fonts.text : { family: text } },
        })
        const other = (await list()).all.find((b) => b.id !== id && same(b.name, next.name))
        if (other) throw new Error(`There is a Brand called ${other.name} already. Pick another name`)
        return next
      }),
    /** data: the bytes of the file, null takes the logo out. clear: what the page saw. */
    logo: (id: unknown, ground: unknown, data: unknown, clear: unknown) =>
      change(id, async (brand, dir) => {
        if (ground !== 'dark' && ground !== 'light') throw new Error('A logo is for dark or for light grounds')
        const { [ground]: _was, ...rest } = brand.logos as Record<Ground, Brand['logos']['dark']>
        return { ...brand, logos: data === null ? rest : { ...rest, [ground]: { file: (await takeFile(dir, 'logo', data)).file, clear: clear === true } } }
      }),
    /** name: what the user's file is called. */
    font: (id: unknown, role: unknown, data: unknown, name: unknown) =>
      change(id, async (brand, dir) => {
        if (role !== 'headline' && role !== 'text') throw new Error('A font is for headlines or for text')
        return { ...brand, fonts: { ...brand.fonts, [role satisfies FontRole]: await takeFile(dir, 'font', data, typeof name === 'string' ? name : '') } }
      }),
    /** null: new films have none. */
    use: (id: unknown) => inLine(async () => void (id !== null && at(id), await mkdir(root, { recursive: true }), await used.change(() => id as string | null))),
    delete: (id: unknown) => inLine(() => trash(at(id))),
    dir: at,
    /** The file a page's address /brands/<id>/<file> stands for: a logo or a font only. */
    fileAt(pathname: string) {
      const [, id, file] = /^\/brands\/([^/]+)\/([^/]+)$/.exec(pathname) ?? []
      return id && ID.test(id) && FILE.test(file) && lstatSync(join(root, id, file), { throwIfNoEntry: false })?.isFile() ? join(root, id, file) : null
    },
    /** Copies it into the film, in place of the one there. null: the film has none from then on. That one goes to the trash. The film's own is read with brandOf (files.ts). */
    giveTo: (project: string, id: unknown) => inLine(async () => copyToFilm(id === null ? null : at(id), project, trash)),
  }
}
