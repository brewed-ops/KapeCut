import { lstat, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileKind } from '../renderer/files/kind'
import { cardName, plainLine, readTemplate, type Template } from '../renderer/style/template'
import { placeIn, withoutTraces } from './private-parts'
import { dropStage, placeTemplate, renameTemplate } from './save-template'
import { filesOf, openTemplate, readCard, type Trash } from './templates'
import { isItsKind, isPlainPath, LIMITS, readZip, shown, writeZip } from './zip'

// A Pack (ADR 0029): one of the user's own Templates as one file, to send to somebody, and the way back in. It comes from a stranger, so
// everything in it is checked before it is a Template here (zip.ts for the file, the one reader for the Template).

/** The ending of a pack's name. */
export const PACK = 'kapepack'
export const MAX_FROM = 40
/** What the user sees before a pack is written. out: files that stay behind. names: files with the user's name on this computer in them. */
export type Packing = { name: string; from: string; holds: string; out: string[]; names: string[] }
/** A pack that was opened and waits for the user's yes. from: what it says about itself, proven by nothing. */
export type Unpacked = { dir: string; template: Template; from: string; holds: string }

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const isText = (path: string) => /\.(html?|css|m?js|json|md|txt|svg)$/i.test(path)
// KapeCut's own notes on a film, and what an OS leaves in a folder: never part of a look, so nobody needs to hear of it.
const NEVER = /^((examples\/)?(notes|brief)\.(json|md)|(examples\/)?notes\/.*)$|(^|\/)(Thumbs\.db|desktop\.ini)$/i
const fromOf = (card: unknown) => plainLine((card as { from?: unknown } | null)?.from, MAX_FROM)

/** What is in a Template, in one plain line. */
export function holdsLine(files: string[]) {
  const of = (test: (f: string) => boolean) => files.filter((f) => !['clip.mp4', 'still.jpg'].includes(f) && test(f))
  const some = (found: string[], one: string, names = false) => {
    if (!found.length) return []
    const said = names ? ` (${found.slice(0, 3).map((f) => shown(basename(f))).join(', ')}${found.length > 3 ? ' and more' : ''})` : ''
    return [`${found.length} ${one}${found.length > 1 ? 's' : ''}${said}`]
  }
  const all = [
    'the written guide',
    'the motion code',
    ...some(of((f) => /^examples\/.+\.html?$/i.test(f)), 'example Scene'),
    ...some(of((f) => fileKind(f) === 'font'), 'font'),
    ...some(of((f) => fileKind(f) === 'image'), 'picture', true),
    ...some(of((f) => fileKind(f) === 'video'), 'video', true),
    ...some(of((f) => fileKind(f) === 'audio'), 'sound', true),
  ]
  return `In it: ${all.slice(0, -1).join(', ')} and ${all.at(-1)}.`
}

/** The files of a Template that go in its pack, without what they tell about the user. Throws when one names a place on this computer. */
async function gather(dir: string, user: string) {
  const sizes = await filesOf(dir).catch(() => Promise.reject(new Error('That Template is not there any more')))
  const mine = Object.keys(sizes).filter((f) => !NEVER.test(f)).sort()
  const files = mine.filter((f) => isItsKind(f) && isPlainPath(f))
  if (files.some((f) => sizes[f] > LIMITS.one) || files.reduce((sum, f) => sum + sizes[f], 0) > LIMITS.all) throw new Error(`This Template is too big for a pack: all of it may be ${LIMITS.all / 2 ** 20} MB`)
  const found = new Map<string, Buffer>()
  const names: string[] = []
  const word = user.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${user.replace(/[^\p{L}\p{N}]/gu, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')
  for (const f of files) {
    const data = await readFile(join(dir, f))
    if (isText(f)) {
      const text = data.toString('utf8')
      const place = placeIn(text)
      if (place) throw new Error(`${f} names a place on your computer (${plainLine(place, 60)}). Have your AI take that out of the file, then share again`)
      if (word && word.test(text)) names.push(f)
    }
    found.set(f, withoutTraces(f, data))
  }
  return { files: found, out: mine.filter((f) => !found.has(f)), names }
}

/** What sharing the Template in dir would put in the file. user: the name of the user on this computer. */
export async function lookAtPack(dir: string, user = userInfo().username): Promise<Packing> {
  const { files, out, names } = await gather(dir, user)
  const card = await readCard(dir)
  return { name: cardName(card), from: fromOf(card), holds: holdsLine([...files.keys()]), out: out.map(shown), names }
}

/** The Template in dir as the bytes of a pack. It is read back the way whoever gets it will, so none is sent that cannot be installed. */
export async function makePack(dir: string, from: unknown): Promise<Buffer> {
  const { files } = await gather(dir, '')
  const { from: _old, ...card } = (await readCard(dir)) as Record<string, unknown>
  const by = plainLine(from, MAX_FROM)
  files.set('template.json', Buffer.from(JSON.stringify({ ...card, ...(by && { from: by }) }, null, 2) + '\n'))
  const zip = await writeZip(files)
  const back = await readZip(zip)
  const { problems } = readTemplate({ ...card }, Object.fromEntries([...back].map(([f, data]) => [f, data.length])))
  if (problems.length) throw new Error(`This Template is not whole: ${problems.join('; ')}`)
  return zip
}

/** Opens the pack at path into a hidden folder of own, which no list shows. Any failure leaves nothing. */
export async function unpack(own: string, path: string): Promise<Unpacked> {
  const found = await stat(path).catch(() => null)
  if (!found?.isFile()) throw new Error('That file is not there any more')
  if (found.size > LIMITS.bytes) throw new Error(`This pack is over ${LIMITS.bytes / 2 ** 20} MB, which is more than KapeCut takes`)
  const files = await readZip(await readFile(path))
  const dir = join(own, `.installing-${process.pid}-${Date.now()}`)
  await mkdir(dir, { recursive: true })
  try {
    for (const [f, data] of files) {
      await mkdir(dirname(join(dir, f)), { recursive: true })
      await writeFile(join(dir, f), data, { flag: 'wx', mode: 0o644 }) // never over another, and never a program
    }
    const { template, files: there } = await openTemplate(dir).catch((e) => Promise.reject(new Error(`This pack holds no whole Template: ${errorText(e)}`)))
    return { dir, template, from: fromOf(await readCard(dir)), holds: holdsLine(there) }
  } catch (e) {
    await dropStage(dir)
    throw e
  }
}

/**
 * Makes an opened pack one of the user's own Templates, and returns its folder. name: another one than it came with. instead: the folder of the one it
 * takes the place of, which goes to the OS trash once the new one stands. Any failure leaves things as they were.
 */
export async function install(own: string, { dir, template }: Unpacked, { name = template.name, instead, trash }: { name?: string; instead?: string; trash: Trash }): Promise<string> {
  try {
    if (name !== template.name) await renameTemplate(own, basename(dir), name)
    const to = await placeTemplate(own, name, dir)
    if (instead) {
      const old = join(own, instead)
      try {
        await trash(old)
      } catch (e) {
        if (await lstat(old).catch(() => null)) {
          await dropStage(to)
          throw new Error(`The old Template could not be moved to the trash, so nothing was changed: ${errorText(e)}`)
        }
      }
    }
    return basename(to)
  } catch (e) {
    await dropStage(dir)
    throw e
  }
}
