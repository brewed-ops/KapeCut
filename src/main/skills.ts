import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { fileKind } from '../renderer/files/kind'
import { plainLine } from '../renderer/style/template'
import { counted, MOST_SKILLS, type Added, type Skill } from '../renderer/skills/skills'
import { hiddenHome, inLine } from './brief'
import { staysUnder } from './file-under'
import { listFiles } from './project-files'
import { slug } from './save-template'
import { isPlainPath, LIMITS as ZIP, readZip, shown } from './zip'

// Skills (ADR 0038): directions for the user's AI, in a folder with a SKILL.md. One is copied into the Project, so the AI reads it where it may read already
// (ADR 0024). It may come from a stranger: nothing of it is run, no link in it is followed, and what an AI has no use for stays out.

export const SKILLS = '.kapecut/skills'
const CARD = 'SKILL.md'
/** The folders of those that come with KapeCut, in resources/skills and in a film alike. Nobody has one until they pick it. */
const READY = ['hyperframes-motion']
const MB = 2 ** 20
/** files, one, all: of what is taken. seen: of what is looked at, so that a wrong folder is not walked whole. */
export const LIMITS = { files: 300, one: 20 * MB, all: 50 * MB, seen: 5000 }
/** Where programs keep the skills of this user, the first one wins. */
const HOMES = ['.claude/skills', '.codex/skills', '.agents/skills']

const TEXT = /\.(md|mdx|txt|csv|tsv|json|jsonc|ya?ml|toml|xml|ini|html?|css|scss|less|[mc]?[jt]s|[jt]sx|vue|svelte|py|rb|php|lua|sh|bash|zsh|ps1|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|sql|r|glsl|wgsl|frag|vert)$/i
/** Whether an AI has a use for this kind of file: text and code, pictures, sounds and fonts. */
const isItsKind = (path: string) => TEXT.test(path) || ['image', 'audio', 'font'].includes(fileKind(path)) || /^(licen[cs]e|notice|readme|copying)$/i.test(basename(path))
/** What a system or a program leaves in a folder: nobody needs to hear of it. */
const isLeftOver = (path: string) => path.split('/').some((part) => (part.startsWith('.') && part !== '..') || part === '__MACOSX' || part === 'node_modules') || /(^|\/)(Thumbs\.db|desktop\.ini)$/i.test(path)

type Files = Map<string, Buffer>
type Whole = { files: Files; left: string[]; /** for one that does not say its name */ name: string }

/** The name and the one line of a SKILL.md: what stands between its two lines `---`, else what the text begins with. */
export function cardOf(text: string, name: string): Omit<Skill, 'id'> {
  const [all, head = ''] = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text) ?? ['']
  const field = (key: string, max: number) => {
    const said = new RegExp(`^${key}:(.*(?:\\r?\\n[ \\t]+.*)*)`, 'im').exec(head)?.[1] ?? ''
    return plainLine(said.replace(/^\s*[|>][-+\d]*[ \t]*\r?\n/, '').trim().replace(/^(["'])([\s\S]*)\1$/, '$2'), max)
  }
  const first = text.slice(all.length).split(/\r?\n/).find((l) => /^\s*[\p{L}\p{N}]/u.test(l))
  return { name: field('name', 60) || plainLine(name, 60) || 'Skill', about: field('description', 300) || plainLine(first, 300) }
}

/** The first of a text file: enough for its card. Not a link, and not a pipe that never ends. */
async function topOf(file: string) {
  const f = await open(file, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0))
  try {
    if (!(await f.stat()).isFile()) throw new Error('no file')
    const { buffer, bytesRead } = await f.read(Buffer.alloc(64 * 1024), 0, 64 * 1024, 0)
    return buffer.toString('utf8', 0, bytesRead)
  } finally {
    await f.close()
  }
}

/** The skills in a folder of them, each with its folder. links: a folder may be a link to where it is kept, as programs do in the user's own. */
async function skillsIn(root: string, links: boolean): Promise<(Skill & { dir: string })[]> {
  const all = await readdir(root, { withFileTypes: true }).catch(() => [])
  const read = await Promise.all(
    all
      .filter((d) => !d.name.startsWith('.') && (d.isDirectory() || (links && d.isSymbolicLink())))
      .map(async (d) => {
        const dir = join(root, d.name)
        if (!links && !staysUnder(dir, join(dir, CARD))) return []
        return topOf(join(dir, CARD)).then((text) => [{ id: d.name, dir, ...cardOf(text, d.name) }], () => [])
      }),
  )
  return read.flat().sort((a, b) => a.name.localeCompare(b.name))
}

/** Those of the film, in the order of their names. Anyone can write there, so no more than a film may have. */
export async function skillsOf(project: string): Promise<Skill[]> {
  if (!staysUnder(project, join(project, SKILLS))) return []
  let more = MOST_SKILLS
  return (await skillsIn(join(project, SKILLS), false)).flatMap(({ id, name, about }) => (READY.includes(id) ? [{ id, name, about, ready: true as const }] : more-- > 0 ? [{ id, name, about }] : []))
}

/** Those that come with KapeCut. root: where they are in the app. */
export const skillsReady = async (root: string): Promise<(Skill & { dir: string })[]> => (await skillsIn(root, false)).filter((s) => READY.includes(s.id)).map((s) => ({ ...s, id: `ready/${s.id}`, ready: true }))

/** Those on this computer. KapeCut's own is no choice: the AI has it anyway. */
export async function skillsHere(home: string): Promise<(Skill & { dir: string })[]> {
  const found = new Map<string, Skill & { dir: string }>()
  for (const root of HOMES)
    for (const skill of await skillsIn(join(home, root), true)) {
      const same = skill.name.toLowerCase()
      if (same !== 'kapecut' && !found.has(same)) found.set(same, { ...skill, id: `${root}/${skill.id}` })
    }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

const NONE = 'There is no SKILL.md in it, so it is no skill'
const several = (names: string[]) => new Error(`That holds more than one skill: ${names.slice(0, 4).map(shown).join(', ')}${names.length > 4 ? ' and more' : ''}. Add one of them at a time`)
const tooBig = () => new Error(`That skill is too big: a file may be ${LIMITS.one / MB} MB, all of it ${LIMITS.all / MB} MB`)
const tooMany = () => new Error(`That skill holds over ${LIMITS.files} files, which is more than KapeCut takes`)

/** The one folder in dir that has a SKILL.md: dir itself, or one right in it. */
async function skillFolder(dir: string): Promise<string> {
  const has = (d: string) => lstat(join(d, CARD)).then((s) => s.isFile(), () => false)
  if (await has(dir)) return dir
  const within = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory() && !isLeftOver(d.name)).slice(0, LIMITS.seen)
  const found: string[] = []
  for (const d of within) if (await has(join(dir, d.name))) found.push(d.name)
  if (found.length > 1) throw several(found)
  if (!found.length) throw new Error(NONE)
  return join(dir, found[0])
}

async function fromFolder(given: string): Promise<Whole> {
  const dir = await skillFolder(await realpath(given))
  const files: Files = new Map()
  const left: string[] = []
  let [seen, all] = [0, 0]
  const walk = async (at: string) => {
    for (const d of await readdir(join(dir, at), { withFileTypes: true })) {
      const path = at + d.name
      if (++seen > LIMITS.seen) throw tooMany()
      if (isLeftOver(path)) continue
      if (d.isDirectory() && isPlainPath(path)) await walk(`${path}/`)
      else if (!d.isFile() || !isPlainPath(path) || !isItsKind(path)) left.push(path) // a link too, wherever it leads
      else {
        const { size } = await lstat(join(dir, path))
        if (size > LIMITS.one || (all += size) > LIMITS.all) throw tooBig()
        if (files.size >= LIMITS.files) throw tooMany()
        files.set(path, await readFile(join(dir, path)))
      }
    }
  }
  await walk('')
  return { files, left, name: basename(dir) }
}

async function fromZip(file: string): Promise<Whole> {
  if ((await stat(file)).size > ZIP.bytes) throw tooBig()
  let left: string[] = []
  const all = await readZip(await readFile(file), { called: 'skill', out: (path) => isLeftOver(path) || (!path.endsWith('/') && !isItsKind(path) && !!left.push(path)) })
  const cards = [...all.keys()].filter((f) => basename(f).toLowerCase() === CARD.toLowerCase()).map((f) => f.slice(0, -CARD.length))
  const depth = (at: string) => at.split('/').length
  const top = cards.filter((at) => depth(at) === Math.min(...cards.map(depth)))
  if (!top.length) throw new Error(NONE)
  if (top.length > 1) throw several(top.map((at) => at.slice(0, -1)))
  const files = new Map([...all].filter(([f]) => f.startsWith(top[0])).map(([f, data]) => [f.slice(top[0].length), data]))
  left = left.filter((f) => f.startsWith(top[0])).map((f) => f.slice(top[0].length))
  if (files.size > LIMITS.files) throw tooMany()
  const sizes = [...files.values()].map((d) => d.length)
  if (sizes.some((s) => s > LIMITS.one) || sizes.reduce((sum, s) => sum + s, 0) > LIMITS.all) throw tooBig()
  return { files, left, name: basename(top[0]) || basename(file, extname(file)) }
}

async function fromText(file: string): Promise<Whole> {
  if ((await stat(file)).size > LIMITS.one) throw tooBig()
  const data = await readFile(file)
  const isCard = basename(file).toLowerCase() === CARD.toLowerCase()
  const folder = basename(dirname(file))
  // One in the folder of its name stands for all of that folder, as skills are kept so. Any other folder may be full of what is nobody's business.
  if (isCard && slug(cardOf(data.toString('utf8'), '').name) === slug(folder)) return fromFolder(dirname(file))
  return { files: new Map([[CARD, data]]), left: [], name: isCard ? folder : basename(file, extname(file)) }
}

/** Whether a file or folder is a skill by itself, wherever it is dropped. */
export async function isSkill(path: string): Promise<boolean> {
  try {
    const s = await stat(path)
    if (s.isDirectory()) return await skillFolder(await realpath(path)).then(() => true, (e: Error) => e.message !== NONE)
    if (basename(path).toLowerCase() === CARD.toLowerCase() || /\.skill$/i.test(path)) return true
    return /\.zip$/i.test(path) && s.size <= ZIP.bytes && (await readFile(path)).includes(CARD) // names stand in a zip as they are
  } catch {
    return false
  }
}

/** Copies the skill at path into the film: a folder, a zip or a text. Any failure leaves nothing of it. ready: it comes with KapeCut. */
export const addSkill = (project: string, path: string, ready = false): Promise<Added> =>
  inLine(async () => {
    const has = await skillsOf(project)
    if (!ready && counted(has) >= MOST_SKILLS) throw new Error(`A film can have ${MOST_SKILLS} skills at most. Take one off first`)
    const s = await stat(path).catch(() => null)
    if (!s) throw new Error('That is not there any more')
    const from = s.isDirectory() ? fromFolder : /\.(zip|skill)$/i.test(path) ? fromZip : /\.(md|markdown)$/i.test(path) ? fromText : null
    if (!from) throw new Error('A skill is a SKILL.md, a folder with one, or a .zip or .skill of that folder')
    const { files, left, name } = await from(path)
    const at = [...files.keys()].find((f) => f.toLowerCase() === CARD.toLowerCase())
    const text = at && files.get(at)!
    if (!text) throw new Error(NONE)
    if (!text.length || text.subarray(0, 8000).includes(0)) throw new Error('There is no text in its SKILL.md')
    files.delete(at)
    files.set(CARD, text)
    const card = cardOf(text.toString('utf8'), name)
    if (has.some((h) => h.name.toLowerCase() === card.name.toLowerCase())) throw new Error(`This film has a skill called ${card.name} already. Take that one off first`)

    hiddenHome(project) // throws when it leads out
    const home = join(project, SKILLS)
    if (!staysUnder(project, home)) throw new Error(`${SKILLS} links outside the Project`)
    await mkdir(home, { recursive: true })
    const stage = join(home, '.adding') // one at a time, so this is what a crash left
    await rm(stage, { recursive: true, force: true, maxRetries: 5 })
    try {
      for (const [f, data] of files) {
        await mkdir(dirname(join(stage, f)), { recursive: true })
        await writeFile(join(stage, f), data, { flag: 'wx', mode: 0o644 }) // never a program
      }
      const plain = slug(card.name, 'skill').slice(0, 60).replace(/-$/, '')
      let id = plain
      if (!ready && READY.includes(id)) id += '-own' // that place is kept
      for (let i = 2; await lstat(join(home, id)).catch(() => null); i++) id = `${plain}-${i}`
      await rename(stage, join(home, id))
      return { name: card.name, left: left.slice(0, 20).map(shown) }
    } catch (e) {
      await rm(stage, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
      throw e
    }
  })

/** Takes one off. A picture or a font of it that the film draws stays where it is, without the directions. */
export const removeSkill = (project: string, id: unknown): Promise<void> =>
  inLine(async () => {
    const skill = (await skillsOf(project)).find((s) => s.id === id)
    if (!skill) return
    const pages = [...(await listFiles(project)).filter((f) => /\.(html?|css|m?js)$/i.test(f)), 'project.json']
    let used = false
    for (const f of pages) used ||= (await readFile(join(project, f), 'utf8').catch(() => '')).includes(`skills/${skill.id}/`)
    const dir = join(project, SKILLS, skill.id)
    await rm(used ? join(dir, CARD) : dir, { recursive: true, maxRetries: 5 })
  })

/** What each start of the AI is told of the film's skills, with how to use them: '' without one. rules: the text of skills.md. */
export async function skillsSay(project: string, rules: () => Promise<string>): Promise<string> {
  const all = await skillsOf(project)
  return all.length ? `\n\n${await rules()}\nThe skills of this film: ${JSON.stringify(all.map(({ id, name }) => ({ name, read: `${SKILLS}/${id}/${CARD}` })))}` : ''
}
