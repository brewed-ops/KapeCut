import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, sep } from 'node:path'
import { cardName, readTemplate, type ListedTemplate, type Style, type Template } from '../renderer/style/template'
import { dropOldStyles } from './left-over'
import { forgetCopied, markCopied, move, moveInto } from './owned-writes'

/** Where a Project keeps its Style (ADR 0011). */
const STYLE = 'style'
const CARD = 'template.json'
const MAX_CARD = 64 * 1024
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const MAX_FILES = 500 // of one Template: a wrong folder dropped in must not be walked whole

/** Every file of a Template folder by its '/'-separated path, with its size. Hidden files and links are left out. */
export async function filesOf(dir: string) {
  const files: Record<string, number> = {}
  let count = 0
  const walk = async (at: string) => {
    for (const d of await readdir(join(dir, at), { withFileTypes: true })) {
      const path = at + d.name
      if (d.name.startsWith('.')) continue
      if (d.isDirectory()) await walk(`${path}/`)
      else if (d.isFile()) {
        if (++count > MAX_FILES) throw new Error(`it holds over ${MAX_FILES} files`)
        files[path] = (await stat(join(dir, path))).size
      }
    }
  }
  await walk('')
  return files
}

export async function readCard(dir: string): Promise<unknown> {
  const size = (await lstat(join(dir, CARD)).catch(() => null))?.size
  if (size === undefined) throw new Error(`${CARD} is missing`)
  if (size > MAX_CARD) throw new Error(`${CARD} is over 64 KB`)
  const text = await readFile(join(dir, CARD), 'utf8')
  try {
    return JSON.parse(text)
  } catch (e) {
    throw new Error(`${CARD} is not valid JSON (${errorText(e)})`)
  }
}

/** One Template folder: its checked card and its files. Throws what is wrong with it. */
export async function openTemplate(dir: string): Promise<{ template: Template; files: string[] }> {
  const [card, files] = [await readCard(dir), await filesOf(dir)]
  const { template, problems } = readTemplate(card, files)
  if (!template) throw new Error(problems.join('; '))
  return { template, files: Object.keys(files) }
}

/** The names of the folders in root, sorted. Hidden ones, links and loose files are not Templates. */
const folders = async (root: string) => (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort()

/** The good Templates in root, by name. say gets a line for each one skipped. */
export async function listTemplates(root: string, say: (line: string) => void): Promise<Omit<ListedTemplate, 'own'>[]> {
  const ids = await folders(root).catch((e) => (say(`No Templates could be read: ${errorText(e)}`), []))
  const read = await Promise.all(ids.map((id) => openTemplate(join(root, id)).then(({ template }) => ({ ...template, id }), (e) => `Template "${id}" skipped: ${errorText(e)}`)))
  for (const problem of read) if (typeof problem === 'string') say(problem)
  return read.filter((t) => typeof t !== 'string').sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

/** Where Templates are: KapeCut's own, which an update replaces, and the user's, in app data (#85). */
export type Roots = { shipped: string; own: string }
const OWN = 'own:' // before the folder's name in the id of one of the user's: a folder of the same name may be in both
export const ownId = (folder: string) => OWN + folder

/** The folder an id of the list stands for, as its root and its name there. Null for anything that is not one plain name. */
export function templateAt(roots: Roots, id: unknown): [root: string, folder: string] | null {
  if (typeof id !== 'string') return null
  const own = id.startsWith(OWN)
  const folder = own ? id.slice(OWN.length) : id
  return !folder || folder.startsWith('.') || /[\\/:]/.test(folder) ? null : [own ? roots.own : roots.shipped, folder]
}

/** Every good Template, the user's own first. Theirs are of the kind "yours" too, so the wall can show them alone. */
export async function listAllTemplates({ shipped, own }: Roots, say: (line: string) => void): Promise<ListedTemplate[]> {
  const mine = (await there(own)) ? await listTemplates(own, say) : [] // none saved yet
  return [
    ...mine.map((t) => ({ ...t, id: ownId(t.id), own: true, kinds: [...new Set([...t.kinds, 'yours'])] })),
    ...(await listTemplates(shipped, say)).map((t) => ({ ...t, own: false })),
  ]
}

/** Copies the Template folder `id` of root whole into a new hidden folder of the Project, and returns its path. */
async function stage(root: string, id: unknown, project: string) {
  if (typeof id !== 'string' || !(await folders(root)).includes(id)) throw new Error('That Template is not there any more')
  const from = join(root, id)
  const { files } = await openTemplate(from).catch((e) => Promise.reject(new Error(`The Template cannot be used: ${errorText(e)}`)))
  return stageFrom(from, files, project)
}

/** Copies these files of a folder into a new hidden folder of the Project, and returns its path. */
export async function stageFrom(from: string, files: string[], project: string) {
  await dropOldStyles(project)
  const tmp = join(project, `.kapecut-style-${process.pid}-${Date.now()}`) // main's watcher knows the name (index.ts)
  await mkdir(tmp)
  try {
    for (const file of files) {
      await mkdir(dirname(join(tmp, file)), { recursive: true })
      await copyFile(join(from, file), join(tmp, file), constants.COPYFILE_EXCL)
    }
  } catch (e) {
    await drop(tmp)
    throw e
  }
  return tmp
}
const drop = (tmp: string) => rm(tmp, { recursive: true, force: true }).catch(() => {})
const there = async (path: string) => !!(await lstat(path).catch(() => null))

/**
 * Copies the Template folder `id` of root into the Project as its Style. A Project that has anything by that name keeps it:
 * the copy is refused. It is made beside its place and renamed in, so no Agent ever reads half a Style.
 */
export const copyTemplate = (root: string, id: unknown, project: string): Promise<void> => putNew(() => stage(root, id, project), project)

async function putNew(make: () => Promise<string>, project: string) {
  const to = join(project, STYLE)
  const free = async () => {
    if (await there(to)) throw new Error(`This Project already has something called ${STYLE}. Rename or move it, then pick again`)
  }
  await free()
  const tmp = await make()
  try {
    await free() // made meanwhile
    markCopied(to) // first: the watcher may report its files before the move is known to be done
    await moveInto(tmp, to).catch((e) => (forgetCopied(to, true), Promise.reject(e)))
    forgetCopied(to)
  } catch (e) {
    await drop(tmp)
    throw e
  }
}

const LOOKED_AT = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i // written by the OS when a folder is opened: no edit

/** Every file of a Style, '/'-separated, hidden ones too. Null when it holds what no Template brings: a link, or far too much. */
async function styleFiles(dir: string) {
  if (!(await lstat(dir)).isDirectory()) return null // a link to a folder
  const files: string[] = []
  const all = await readdir(dir, { withFileTypes: true, recursive: true })
  for (const d of all) {
    if (d.isDirectory() || LOOKED_AT.test(d.name)) continue
    if (!d.isFile() || files.length >= MAX_FILES) return null
    files.push(relative(dir, join(d.parentPath, d.name)).split(sep).join('/'))
  }
  return files.sort()
}

/** Whether the Style is, byte for byte, a Template of root as it is now. Anything that cannot be compared is not. */
async function untouched(root: string, style: string) {
  const files = await styleFiles(style)
  if (!files) return false
  const same = async (id: string) => {
    const from = join(root, id)
    const sizes = await filesOf(from)
    if (Object.keys(sizes).sort().join('\n') !== files.join('\n')) return false
    for (const f of files) if ((await stat(join(style, f))).size !== sizes[f]) return false // cheap first: few get past it
    for (const f of files) if (!(await readFile(join(from, f))).equals(await readFile(join(style, f)))) return false
    return true
  }
  for (const id of await folders(root)) if (await same(id).catch(() => false)) return true
  return false
}

let changing: Promise<unknown> = Promise.resolve()

/**
 * Makes the Template `id` the Project's Style, whatever Style it has now. The old one goes to the OS trash with `trash`
 * (shell.trashItem), never erased; one that is not exactly a Template of root may hold the user's work, so without `sure`
 * nothing changes and 'edited' comes back, to ask first. A `style` folder that is no Style is refused, as in copyTemplate.
 * known: every root an untouched Style may have come from.
 *
 * The new Style is whole on the disk before the old one moves, and the old one is trashed only once the new one stands: a
 * failure at any step puts the old one back. Meanwhile it is called style-old, so that is its name in the trash and
 * putting it back from there never meets the new one. One change at a time.
 */
export const changeStyle = (root: string, id: unknown, project: string, trash: Trash, sure: boolean, known = [root]) => putStyle(() => stage(root, id, project), known, project, trash, sure)

export type Trash = (path: string) => Promise<void>

/** changeStyle for a Style from anywhere: make puts it whole in a hidden folder of the Project (stageFrom) and returns its path. */
export function putStyle(make: () => Promise<string>, known: string[], project: string, trash: Trash, sure: boolean): Promise<'done' | 'edited'> {
  const run = changing.then(async () => {
    const to = join(project, STYLE)
    if (!(await readStyle(project))) return putNew(make, project).then(() => 'done' as const)
    if (!sure && !(await Promise.all(known.map((r) => untouched(r, to).catch(() => false)))).some(Boolean)) return 'edited' as const
    const tmp = await make()
    let old = join(project, `${STYLE}-old`)
    for (let i = 2; await there(old); i++) old = join(project, `${STYLE}-old-${i}`)
    // Both are the app's own change, not the Agent's: before the moves, as the watcher may report them first.
    for (const own of [to, old]) markCopied(own)
    try {
      await move(to, old)
      try {
        await move(tmp, to)
        await trash(old).catch(async (e) => {
          if (await there(old)) throw e
        })
      } catch (e) {
        const back = async () => {
          if (!(await there(tmp))) await move(to, tmp) // the new one was in already
          await move(old, to)
        }
        await back().catch(() => Promise.reject(new Error(`${errorText(e)}. The old Style is in ${basename(old)}, in the Project`)))
        throw e
      }
    } catch (e) {
      await drop(tmp)
      throw e
    } finally {
      for (const own of [to, old]) forgetCopied(own)
    }
    return 'done' as const
  })
  changing = run.catch(() => {})
  return run
}

/** Takes the Style out of the Project, to the OS trash as style-old, so nothing is lost and putting it back meets no newer one. */
export function dropStyle(project: string, trash: Trash): Promise<void> {
  const run = changing.then(async () => {
    if (!(await readStyle(project))) return
    const from = join(project, STYLE)
    let old = join(project, `${STYLE}-old`)
    for (let i = 2; await there(old); i++) old = join(project, `${STYLE}-old-${i}`)
    for (const own of [from, old]) markCopied(own) // the app's own change, not the Agent's
    try {
      await move(from, old)
      await trash(old).catch(async (e) => {
        if (!(await there(old))) return // it went all the same
        await move(old, from)
        throw e
      })
    } finally {
      for (const own of [from, old]) forgetCopied(own)
    }
  })
  changing = run.catch(() => {})
  return run
}

/** The Project's Style, null without one. Its guide is what makes it a Style: a folder of the user's own by that name is not. */
export async function readStyle(project: string): Promise<Style | null> {
  const dir = join(project, STYLE)
  if (!(await stat(join(dir, 'style.md')).catch(() => null))?.isFile()) return null
  return { name: cardName(await readCard(dir).catch(() => null)) || null }
}
