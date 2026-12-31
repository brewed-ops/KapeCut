import { createHash } from 'node:crypto'
import { copyFile, lstat, mkdir, readdir, readFile, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { captionsOf, FILM_BRAND, LIMITS, MOST_COLOURS, USES, type Brand, type BrandFont, type Logo } from '../../renderer/brand/brand'
import { hex, LOOKS } from '../../renderer/captions/captions'
import { plainLine } from '../../renderer/style/template'
import { hiddenHome } from '../brief'
import { fontName, kindOf, svgWhole } from '../footage-kinds'
import { stillSvg } from '../hands/save'
import { addFonts, LICENCE, LOADER } from './film-fonts'
import { forgetCopied, markCopied, move, moveInto } from '../owned-writes'

// The folder of one Brand (ADR 0041): brand.json and the files it names. The same in app data and in a film, and read by the same rules, as both can be changed by anyone.

const CARD = 'brand.json'
const MAX_CARD = 64 * 1024
/** The names KapeCut gives. The user's own name for a file is never part of a path. */
export const FILE = /^(logo-[0-9a-f]{12}\.(png|jpg|webp|svg)|font-[0-9a-f]{12}\.(ttf|otf|woff2?))$/

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Checks what brand.json says, or will say. Throws in words for the user. */
export function asBrand(json: unknown): Brand {
  if (!isObject(json)) throw new Error('A Brand could not be read')
  const name = plainLine(json.name, 60)
  if (!name) throw new Error('A Brand needs a name')
  const fileOf = (v: unknown, kind: string) => {
    if (typeof v !== 'string' || !FILE.test(v) || !v.startsWith(kind)) throw new Error(`It names a ${kind} that is not its own`)
    return v
  }
  const logo = (v: unknown): Logo => ({ file: fileOf(isObject(v) && v.file, 'logo'), clear: isObject(v) && v.clear === true })
  const font = (v: unknown): BrandFont => {
    if (!isObject(v) || typeof v.family !== 'string' || !/^[\p{L}\p{N} _-]{1,80}$/u.test(v.family)) throw new Error('A font has a name KapeCut cannot use')
    return { family: v.family, ...(v.file !== undefined && { file: fileOf(v.file, 'font') }) }
  }
  const [logos, fonts, colours] = [isObject(json.logos) ? json.logos : {}, isObject(json.fonts) ? json.fonts : {}, json.colours]
  if (!Array.isArray(colours)) throw new Error('Its colours could not be read')
  if (colours.length > MOST_COLOURS) throw new Error(`A Brand has ${MOST_COLOURS} colours at most`)
  const captions = json.captions
  if (captions !== '' && !(typeof captions === 'string' && Object.hasOwn(LOOKS, captions))) throw new Error('KapeCut has no such look for captions')
  return {
    name,
    logos: { ...(logos.dark !== undefined && { dark: logo(logos.dark) }), ...(logos.light !== undefined && { light: logo(logos.light) }) },
    colours: colours.map((c) => {
      const [value, use] = [hex(c?.hex), USES.find((u) => u === c?.use)]
      if (!value || !use) throw new Error('A colour is # and six numbers or letters from a to f, like #ff5722')
      return { hex: value, use }
    }),
    fonts: { headline: font(fonts.headline), text: font(fonts.text) },
    captions: captions as Brand['captions'],
  }
}

/** The files a Brand names. */
export const filesOf = ({ logos, fonts }: Brand) => [...new Set([logos.dark?.file, logos.light?.file, fonts.headline.file, fonts.text.file].filter((f) => f !== undefined))]
export const cardText = (brand: Brand) => JSON.stringify({ version: 1, ...brand }, null, 2) + '\n'

async function readCard(dir: string) {
  const found = await lstat(join(dir, CARD)).catch(() => null)
  if (!found?.isFile()) throw new Error(`Its ${CARD} is missing`)
  if (found.size > MAX_CARD) throw new Error(`Its ${CARD} is too big`)
  return readFile(join(dir, CARD), 'utf8')
}

/** The Brand in a folder, whole. Throws what is wrong with it. */
export async function readBrand(dir: string): Promise<Brand> {
  const text = await readCard(dir)
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {}
  if (!isObject(json)) throw new Error(`Its ${CARD} is damaged`)
  if (json.version !== 1) throw new Error('It was made by a newer KapeCut')
  const brand = asBrand(json)
  for (const file of filesOf(brand)) if (!(await lstat(join(dir, file)).catch(() => null))?.isFile()) throw new Error(`Its ${file.startsWith('logo') ? 'logo' : 'font'} is missing`)
  return brand
}

/** What a Brand that cannot be read is called: as its file still says it, or null. */
export async function nameIn(dir: string) {
  const said = /"name"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(await readCard(dir).catch(() => ''))?.[1]
  try {
    return plainLine(JSON.parse(said ?? ''), 60) || null
  } catch {
    return null
  }
}

/** Puts a file of the user's in the Brand's folder by what its bytes are, and gives its name there. given: what the user calls it, for a font's name only. */
export async function takeFile(dir: string, what: 'logo' | 'font', data: unknown, given = ''): Promise<{ file: string; family: string }> {
  const no = () => new Error(what === 'logo' ? 'A logo is a PNG, SVG, WebP or JPG' : 'A font is a TTF, OTF, WOFF or WOFF2 file')
  if (!(data instanceof Uint8Array) || !data.length) throw no()
  if (data.length > LIMITS[what]) throw new Error(what === 'logo' ? `That logo is over ${LIMITS.logo / 2 ** 20} MB. Save a smaller one` : `That font is over ${LIMITS.font / 2 ** 20} MB. Use a smaller one`)
  const tmp = join(dir, '.new')
  try {
    await writeFile(tmp, data)
    const kind = await kindOf(tmp)
    let whole = data
    if (what === 'logo') {
      if (kind?.what !== 'image' || !['png', 'jpg', 'webp', 'svg'].includes(kind.ext)) throw no()
      if (kind.ext === 'svg') {
        // As the web's (hands/save.ts): what is kept does nothing by itself, whoever puts it in a page later
        const still = (await svgWhole(tmp)) ? stillSvg(Buffer.from(data).toString('utf8')) : null
        if (!still) throw new Error('That SVG moves, has a program in it, needs other files or does not say how large it is. Save it as a PNG, then add that')
        await writeFile(tmp, (whole = Buffer.from(still.text)))
      }
    } else if (kind?.what !== 'font') throw no()
    const file = `${what}-${createHash('sha256').update(whole).digest('hex').slice(0, 12)}.${(kind as { ext: string }).ext}`
    const family = what === 'font' ? (await fontName(tmp, given)).replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim() || 'Your font' : ''
    await move(tmp, join(dir, file))
    return { file, family }
  } finally {
    await rm(tmp, { force: true, maxRetries: 5 })
  }
}

/** Writes a Brand and the files it names, out of the folder from, into a new folder. */
export async function writeCopy(from: string, brand: Brand, to: string) {
  await mkdir(to)
  for (const file of filesOf(brand)) await copyFile(join(from, file), join(to, file))
  await writeFile(join(to, CARD), cardText(brand))
}

/** The film's own Brand, null without one. Throws when it is damaged. */
export async function brandOf(project: string): Promise<Brand | null> {
  const dir = join(project, FILM_BRAND)
  const found = await lstat(dir).catch(() => null)
  if (!found?.isDirectory() || !(await stat(join(dir, CARD)).catch(() => null))) return null
  return readBrand(dir)
}

/** The look for captions that KapeCut turns on in this film: the Brand's, KapeCut's own without one. */
export const captionLook = async (project: string): Promise<object> => {
  const brand = await brandOf(project).catch(() => null)
  return brand ? captionsOf(brand) : {}
}

/** What each start of the AI is told of the film's Brand, with how to use it: '' without one. rules: the text of brand.md. */
export async function brandSay(project: string, rules: () => Promise<string>): Promise<string> {
  const brand = await brandOf(project).catch((e) => (console.error('[kapecut] The Brand of the film could not be read:', e), null))
  if (!brand) return ''
  const { name, logos, colours, fonts } = brand
  return `\n\n${await rules()}\nThe Brand: ${JSON.stringify({ name, logos, colours, fonts: { headline: fonts.headline.family, text: fonts.text.family }, captions: captionsOf(brand) })}`
}

const isOwn = (f: string) => f === CARD || f === LOADER || FILE.test(f) || LICENCE.test(f)
/** What the card of the film's Brand says as it is on disk, damaged or not. null: it has no Brand. */
export const filmCard = (project: string) => readFile(join(project, FILM_BRAND, CARD), 'utf8').catch((e: NodeJS.ErrnoException) => (['ENOENT', 'ENOTDIR'].includes(e.code ?? '') ? null : Promise.reject(e)))

/** For Undo and Redo: puts the film's Brand away in the hidden folder, or back from there. Only KapeCut's own files go. The card is there last and goes first, so a Brand is whole or none. */
export async function putAway(project: string, away: boolean) {
  const [here, aside] = [join(project, FILM_BRAND), join(hiddenHome(project), 'brand-undone')]
  const [from, to] = away ? [here, aside] : [aside, here]
  const files = (await readdir(from).catch(() => [])).filter(isOwn).sort((a, b) => (Number(a === CARD) - Number(b === CARD)) * (away ? -1 : 1))
  if (!files.includes(CARD)) throw new Error('The Brand of this film is not there any more')
  if (away) await rm(aside, { recursive: true, force: true, maxRetries: 5 }) // of an older step
  markCopied(here)
  try {
    await mkdir(to, { recursive: true })
    for (const f of files) await move(join(from, f), join(to, f))
    await rmdir(from).catch(() => {}) // something of the user's is in it
  } finally {
    forgetCopied(here)
  }
}

const known = (f: string) => isOwn(f) || /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(f)
/** Whether what is called brand in the film has anything of the user's in it: KapeCut never writes over that. */
export async function isTheirs(project: string): Promise<boolean> {
  const dir = join(project, FILM_BRAND)
  const has = await lstat(dir).catch(() => null)
  return !!has && (!has.isDirectory() || !(await readdir(dir)).every(known))
}

/**
 * Gives the film a copy of the Brand in the folder from, in place of the one it has, with the files of its fonts; null takes that one out. The one that goes, goes to the OS trash. A folder of
 * that name with anything of the user's in it stays, and it throws.
 */
export async function copyToFilm(from: string | null, project: string, trash: (dir: string) => Promise<void>): Promise<Brand | null> {
  const brand = from === null ? null : await readBrand(from)
  const to = join(project, FILM_BRAND)
  const has = await lstat(to).catch(() => null)
  if (await isTheirs(project)) throw new Error(`This film has a folder called ${FILM_BRAND} with files of yours in it. Give it another name, then try again`)
  if (!has && !brand) return null
  const home = hiddenHome(project)
  await mkdir(home, { recursive: true })
  const [stage, aside] = [join(home, 'brand-new'), join(home, 'brand-old')]
  const old = join(aside, FILM_BRAND) // by the name it has in the trash
  const drop = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 5 })
  if (await lstat(old).catch(() => null)) await trash(old) // what a crash left
  await Promise.all([stage, aside].map(drop))
  markCopied(to) // a change by the user's hand, not the AI's
  try {
    if (brand) await writeCopy(from!, brand, stage), await addFonts(stage, brand)
    if (has) await mkdir(aside), await move(to, old)
    try {
      if (brand) await moveInto(stage, to)
      if (has)
        await trash(old).catch((e) => {
          console.error('[kapecut] The Brand of the film could not go to the Trash:', e)
          throw new Error('The Brand this film has could not go to the Trash, so it stays')
        })
    } catch (e) {
      if (has) await drop(to), await move(old, to)
      throw e
    }
  } finally {
    forgetCopied(to)
    await drop(stage).catch(() => {}) // hidden, and dropped next time
    await rmdir(aside).catch(() => {}) // with the old one still in it, it stays
  }
  return brand
}
