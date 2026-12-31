import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { inside } from '../file-under'
import { writeAtomic } from '../owned-writes'
import { SKILLS } from '../skills'

// What an AI that works by an API key can do on this computer (ADR 0028): look for, read and write files of the Project. No commands.

export type Picture = { name: string; type: string; data: string }
export type Did = { text: string; picture?: Picture }
/** Said to the AI, which can do better. */
class Wrong extends Error {}

const MOST_READ = 200_000 // characters of one answer
const MOST_FOUND = 300
const MOST_FILE = 20 * 2 ** 20 // bytes
const MOST_WALK = 20_000 // files looked at
const PICTURES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }

const text = (description: string) => ({ type: 'string', description })
const tool = (name: string, description: string, properties: object, required: string[]) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })
/** The names are Claude's, as what they do is told to the user in the same words (agents.ts). study: it only reads and writes. */
export const toolsFor = (study: boolean) => [
  tool('Read', 'Reads a text file, or shows you a picture. A long file comes in parts: go on with offset.', { file_path: text('Path in the film folder, or a full path'), offset: { type: 'integer', description: 'First line to read, from 1' }, limit: { type: 'integer', description: 'How many lines' } }, ['file_path']),
  tool('Write', 'Writes a whole text file, in place of the one that is there. Folders are made.', { file_path: text('Path in the film folder'), content: text('All of the file') }, ['file_path', 'content']),
  ...(study
    ? []
    : [
        tool('Edit', 'Replaces a piece of a text file. old_string must be in it exactly once, as it stands there.', { file_path: text('Path in the film folder'), old_string: text('What is there now'), new_string: text('What takes its place'), replace_all: { type: 'boolean', description: 'Every place it is found' } }, ['file_path', 'old_string', 'new_string']),
        tool('Glob', 'Lists files by a pattern, such as *.html or assets/**.', { pattern: text('The pattern'), path: text('The folder to look in; the film folder when left out') }, ['pattern']),
        tool('Grep', 'Finds the lines that hold some words, letter by letter (no pattern), in all text files of a folder.', { pattern: text('The words'), path: text('The file or folder to look in; the film folder when left out') }, ['pattern']),
      ]),
]

/** Whether the AI may open this full path. Of hidden files in the Project only KapeCut's own folder. */
export function open(project: string, reads: string[], file: string, write: boolean, on: typeof path.posix = path) {
  if (on.sep === '\\' && file.slice(2).includes(':')) return false // a second stream of a file, on Windows
  if (file !== project && !inside(project, file, on)) return !write && reads.some((r) => r === file || inside(r, file, on))
  return !on.relative(project, file).split(on.sep).some((part, i) => part.startsWith('.') && !(i === 0 && part === '.kapecut'))
}

/** Where a path really is, through every link; what is not there yet, by the folder it would be in. */
function realOf(file: string): string {
  if (lstatSync(file, { throwIfNoEntry: false })) return realpathSync.native(file) // throws for a link to nothing
  const up = path.dirname(file)
  return up === file ? file : path.join(realOf(up), path.basename(file))
}

/** project and reads: real paths. shrink: a picture small enough to send, null when it cannot be read. */
export function fileTools(o: { project: string; reads: string[]; sees: () => boolean; shrink?: (data: Buffer, type: string) => Buffer | null }) {
  const at = (name: unknown, write = false) => {
    if (typeof name !== 'string' || !name.trim() || name.includes('\0')) throw new Wrong('Name the file in file_path.')
    if (/^~(\/|\\|$)/.test(name)) throw new Wrong('The home folder is closed to you.')
    if (path.sep === '/' && name.includes('\\')) throw new Wrong('Write the path with /.')
    const file = path.resolve(o.project, name)
    let real = file
    try {
      real = realOf(file)
    } catch {
      throw new Wrong(`${name} cannot be opened.`)
    }
    // Where it really is decides, as Windows has short names for the same folder (C:\Users\SOMEBO~1). In the Project the name it was asked by counts too: no hidden one.
    if ((inside(o.project, file) && !open(o.project, o.reads, file, write)) || !open(o.project, o.reads, real, write)) throw new Wrong(`${name} is closed to you: ${write ? 'you write' : 'you work'} in the film folder only, without its hidden files.`)
    return real
  }
  const shown = (file: string) => (inside(o.project, file) ? path.relative(o.project, file) : file).replaceAll('\\', '/')
  const there = (file: string, name: unknown) => {
    const s = statSync(file, { throwIfNoEntry: false })
    if (!s) throw new Wrong(`There is no ${name}.`)
    return s
  }
  const textOf = async (file: string, name: unknown) => {
    const s = there(file, name)
    if (!s.isFile()) throw new Wrong(`${name} is a folder. Use Glob.`)
    if (s.size > MOST_FILE) throw new Wrong(`${name} is too large to open.`)
    const data = await readFile(file)
    if (data.subarray(0, 8000).includes(0)) throw new Wrong(`${name} is not text.`)
    return String(data)
  }
  /** The files under a folder. Links are not followed. */
  const walk = (dir: string) => {
    const found: string[] = []
    const into = (at: string) => {
      for (const d of readdirSync(at, { withFileTypes: true })) {
        const file = path.join(at, d.name)
        if (found.length >= MOST_WALK || d.name === 'node_modules' || !open(o.project, o.reads, file, false)) continue
        if (d.isDirectory()) into(file)
        else if (d.isFile()) found.push(file)
      }
    }
    into(dir)
    const late = (file: string) => file.startsWith(path.join(o.project, SKILLS)) // there may be hundreds, and a list is cut: what the film is comes first
    return found.sort((a, b) => Number(late(a)) - Number(late(b)) || (a < b ? -1 : 1))
  }
  const some = (all: string[], none: string) => (all.length > MOST_FOUND ? [...all.slice(0, MOST_FOUND), `And ${all.length - MOST_FOUND} more.`] : all).join('\n') || none
  const words = (v: unknown, name: string) => {
    if (typeof v !== 'string') throw new Wrong(`${name} is missing.`)
    return v
  }

  const does: Record<string, (i: Record<string, unknown>) => Promise<Did>> = {
    Read: async (i) => {
      const file = at(i.file_path)
      const type = PICTURES[path.extname(file).toLowerCase()]
      if (type) {
        if (there(file, i.file_path).size > MOST_FILE) throw new Wrong(`${i.file_path} is too large to open.`)
        if (!o.sees()) return { text: 'You cannot look at pictures. Go on by what the text files say, and claim nothing about what is in this one.' }
        const data = readFileSync(file)
        const small = o.shrink?.(data, type) ?? data
        return { text: 'The picture follows.', picture: { name: shown(file), type, data: small.toString('base64') } }
      }
      const lines = (await textOf(file, i.file_path)).split('\n')
      const from = Math.max(1, Math.floor(Number(i.offset)) || 1)
      const asked = lines.slice(from - 1, Number(i.limit) > 0 ? from - 1 + Math.floor(Number(i.limit)) : undefined)
      let [n, size] = [0, 0]
      while (n < asked.length && (size += asked[n].length + 1) <= MOST_READ) n++
      if (asked.length && !n) return { text: `${asked[0].slice(0, MOST_READ)}\n[This line is longer than you can read.]` }
      const next = from + n
      return { text: asked.slice(0, n).join('\n') + (n < asked.length ? `\n[There is more: Read on with offset ${next}.]` : '') || '[Empty]' }
    },
    Write: async (i) => {
      const file = at(i.file_path, true)
      const content = words(i.content, 'content')
      if (statSync(file, { throwIfNoEntry: false })?.isDirectory()) throw new Wrong(`${i.file_path} is a folder.`)
      await mkdir(path.dirname(file), { recursive: true })
      await writeAtomic(file, content)
      return { text: 'Written.' }
    },
    Edit: async (i) => {
      const file = at(i.file_path, true)
      const [was, to] = [words(i.old_string, 'old_string'), words(i.new_string, 'new_string')]
      const now = await textOf(file, i.file_path)
      const times = was ? now.split(was).length - 1 : 0
      if (!times) throw new Wrong('old_string is not in the file as you wrote it. Read the file again.')
      if (times > 1 && i.replace_all !== true) throw new Wrong(`old_string is there ${times} times. Give more of what is around it, or set replace_all.`)
      await writeAtomic(file, now.split(was).join(to), now)
      return { text: 'Changed.' }
    },
    Glob: async (i) => {
      const [dir, pattern] = [at(i.path ?? '.'), words(i.pattern, 'pattern')]
      if (!there(dir, i.path).isDirectory()) throw new Wrong(`${i.path} is not a folder.`)
      const fits = (f: string) => path.posix.matchesGlob(pattern.includes('/') ? path.relative(dir, f).replaceAll('\\', '/') : path.basename(f), pattern.replace(/^\.\//, ''))
      return { text: some(walk(dir).filter(fits).map(shown), 'No file fits.') }
    },
    Grep: async (i) => {
      const [dir, pattern] = [at(i.path ?? '.'), words(i.pattern, 'pattern').toLowerCase()]
      if (!pattern) throw new Wrong('pattern is missing.')
      const found: string[] = []
      for (const file of there(dir, i.path).isDirectory() ? walk(dir) : [dir]) {
        if (found.length > MOST_FOUND) break
        const all = await textOf(file, shown(file)).catch(() => '')
        if (all.toLowerCase().includes(pattern)) all.split('\n').forEach((l, n) => l.toLowerCase().includes(pattern) && found.push(`${shown(file)}:${n + 1}: ${l.trim().slice(0, 300)}`))
      }
      return { text: some(found, 'Nothing found.') }
    },
  }
  /** Never rejects: what went wrong is for the AI to read. ok: whether it was done. */
  return async (name: string, input: Record<string, unknown>): Promise<Did & { ok: boolean }> => {
    try {
      if (!Object.hasOwn(does, name)) throw new Wrong(`There is no tool ${name}.`)
      return { ...(await does[name](input)), ok: true }
    } catch (e) {
      return { text: e instanceof Wrong ? e.message : `That did not work (${(e as NodeJS.ErrnoException).code ?? 'unknown'}).`, ok: false }
    }
  }
}
