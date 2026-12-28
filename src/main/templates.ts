import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { cardName, readTemplate, type ListedTemplate, type Style, type Template } from '../renderer/style/template'
import { forgetCopied, markCopied, moveInto } from './owned-writes'

/** Where a Project keeps its Style (ADR 0011). */
const STYLE = 'style'
const CARD = 'template.json'
const MAX_CARD = 64 * 1024
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const MAX_FILES = 500 // of one Template: a wrong folder dropped in must not be walked whole

/** Every file of a Template folder by its '/'-separated path, with its size. Hidden files and links are left out. */
async function filesOf(dir: string) {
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

async function readCard(dir: string): Promise<unknown> {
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
async function open(dir: string): Promise<{ template: Template; files: string[] }> {
  const [card, files] = [await readCard(dir), await filesOf(dir)]
  const { template, problems } = readTemplate(card, files)
  if (!template) throw new Error(problems.join('; '))
  return { template, files: Object.keys(files) }
}

/** The names of the folders in root, sorted. Hidden ones, links and loose files are not Templates. */
const folders = async (root: string) => (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort()

/** The good Templates in root, by name. say gets a line for each one skipped. */
export async function listTemplates(root: string, say: (line: string) => void): Promise<ListedTemplate[]> {
  const ids = await folders(root).catch((e) => (say(`No Templates could be read: ${errorText(e)}`), []))
  const read = await Promise.all(ids.map((id) => open(join(root, id)).then(({ template }) => ({ ...template, id }), (e) => `Template "${id}" skipped: ${errorText(e)}`)))
  for (const problem of read) if (typeof problem === 'string') say(problem)
  return read.filter((t) => typeof t !== 'string').sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

/**
 * Copies the Template folder `id` of root into the Project as its Style. A Project that has anything by that name keeps it:
 * the copy is refused. It is made beside its place and renamed in, so no Agent ever reads half a Style.
 */
export async function copyTemplate(root: string, id: unknown, project: string): Promise<void> {
  if (typeof id !== 'string' || !(await folders(root)).includes(id)) throw new Error('That Template is not there any more')
  const from = join(root, id)
  const { files } = await open(from).catch((e) => Promise.reject(new Error(`The Template cannot be used: ${errorText(e)}`)))
  const to = join(project, STYLE)
  const free = async () => {
    if (await lstat(to).catch(() => null)) throw new Error(`This Project already has something called ${STYLE}. Rename or move it, then pick again`)
  }
  await free()
  const tmp = join(project, `.kapecut-style-${process.pid}-${Date.now()}`) // main's watcher knows the name (index.ts)
  await mkdir(tmp)
  try {
    for (const file of files) {
      await mkdir(dirname(join(tmp, file)), { recursive: true })
      await copyFile(join(from, file), join(tmp, file), constants.COPYFILE_EXCL)
    }
    await free() // made meanwhile
    markCopied(to) // first: the watcher may report its files before the move is known to be done
    await moveInto(tmp, to).catch((e) => (forgetCopied(to, true), Promise.reject(e)))
    forgetCopied(to)
  } catch (e) {
    await rm(tmp, { recursive: true, force: true }).catch(() => {})
    throw e
  }
}

/** The Project's Style, null without one. Its guide is what makes it a Style: a folder of the user's own by that name is not. */
export async function readStyle(project: string): Promise<Style | null> {
  const dir = join(project, STYLE)
  if (!(await stat(join(dir, 'style.md')).catch(() => null))?.isFile()) return null
  return { name: cardName(await readCard(dir).catch(() => null)) || null }
}
