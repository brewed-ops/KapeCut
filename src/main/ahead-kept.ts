import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { appendFile, mkdir, open, readdir, readFile, rm, rmdir, stat, statfs, truncate, utimes, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'

// The pictures of the film drawn ahead (ADR 0025), kept on disk for when it is opened again. A record is one Scene as it once was: what each file it asked for
// held, what the page around it gave it, and its pictures. It is used only while every one of those files holds the same now, so a picture is never old,
// whoever changed what while KapeCut was closed. All of it can go at any time: that costs the time to draw it again.

const MOST = 500 * 2 ** 20 // bytes in all
const DAYS = 30 // not used for so long, it goes: also what is left of a film that is gone
const EACH = 3 // records of one Scene: it, and what an Undo or two comes back to
const FREE = 2 * 2 ** 30 // bytes the disk has to have left
const BIG = 64 * 2 ** 20 // from here a file is read again only when its stamp is another one, as long as KapeCut runs
const NAME = /^[0-9a-f]{16}-[0-9a-f]{8}$/

export type Drawn = { at: string; bytes: Uint8Array<ArrayBuffer> }
/** light: it needs no pictures. */
export type Found = { light: boolean; pictures: Drawn[] }
/** What each file held, by its path in the Project; NONE: it was not there. */
export type Needs = Map<string, string>
export const NONE = 'none'

type Head = { version: 1; set: string; given: string; needs: Record<string, string> }
type Entry = { at: string; n: number; sum: string } | { needs: Record<string, string> } | { light: true }

export const sumOf = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')

/** Another one each time the file is saved. NONE: it is not there. */
export async function stampOf(path: string): Promise<string> {
  try {
    const s = await stat(path, { bigint: true })
    return s.isFile() ? `${s.dev} ${s.ino} ${s.size} ${s.mtimeNs} ${s.ctimeNs}` : NONE
  } catch (e) {
    if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return NONE
    throw e
  }
}

const big = new Map<string, { stamp: string; sum: Promise<string> }>()
/** What a file holds now, piece by piece, as a clip can be some GB. Throws when it cannot be read or is saved meanwhile. */
export async function holds(path: string): Promise<string> {
  const stamp = await stampOf(path)
  if (stamp === NONE) return NONE
  const known = big.get(path)
  if (known?.stamp === stamp) return known.sum
  const read = async () => {
    const hash = createHash('sha256')
    for await (const piece of createReadStream(path, { highWaterMark: 2 ** 20 })) hash.update(piece as Buffer)
    if ((await stampOf(path)) !== stamp) throw new Error(`${path} was saved while it was read`)
    return hash.digest('hex')
  }
  const sum = read()
  if (Number(stamp.split(' ')[2]) >= BIG) {
    big.set(path, { stamp, sum })
    sum.catch(() => big.delete(path))
  }
  return sum
}

/** Of KapeCut itself, all that has a part in a picture: its pages with what a Scene can ask them for, and what else says how it is drawn. Any other version draws anew. */
export async function madeBy(folders: string[], ...more: (string | undefined)[]) {
  const sums: string[] = []
  for (const folder of folders)
    for (const f of (await readdir(folder, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()))
      sums.push(`${relative(folder, join(f.parentPath, f.name))} ${sumOf(await readFile(join(f.parentPath, f.name)))}`)
  return sumOf([...sums.sort(), ...more].join('\n'))
}

/** root: a folder of its own in app data. fileOf: where a file of the Project is served from, null when it is not. */
export function aheadKept({ root, most = MOST, free = FREE, now = Date.now }: { root: string; most?: number; free?: number; now?: () => number }) {
  const folderOf = (project: string) => join(root, sumOf(project).slice(0, 24))
  const sceneOf = (file: string) => sumOf(file).slice(0, 16)
  const same = async (needs: Record<string, string>, fileOf: (file: string) => string | null) => {
    for (const [file, sum] of Object.entries(needs)) {
      const path = fileOf(file)
      if ((path ? await holds(path) : NONE) !== sum) return false
    }
    return true
  }
  // Where the pictures that are still missing in what was found go on, by project, Scene, set and given.
  const last = new Map<string, { path: string; good: number; needs: Record<string, string> }>()
  const idOf = (...all: string[]) => all.join('\n')

  const headOf = async (path: string): Promise<Head | undefined> => {
    const file = await open(path)
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(2 ** 16), 0, 2 ** 16, 0)
      const end = buffer.subarray(0, bytesRead).indexOf(10)
      const all = end < 0 ? await readFile(path) : buffer // of very many files
      const text = all.toString('utf8', 0, end < 0 ? all.indexOf(10) : end)
      const head = JSON.parse(text) as Head
      return head?.version === 1 && typeof head.needs === 'object' ? head : undefined
    } finally {
      await file.close()
    }
  }
  /** Everything up to the first thing that is not whole: it was cut off while it was written, or the disk lost it. */
  const read = async (path: string) => {
    const all = await readFile(path)
    let at = all.indexOf(10) + 1
    const needs: Record<string, string> = {}
    const found: Found = { light: false, pictures: [] }
    for (;;) {
      const end = all.indexOf(10, at)
      if (end < 0) break
      let entry: Entry
      try {
        entry = JSON.parse(all.toString('utf8', at, end)) as Entry
      } catch {
        break
      }
      let next = end + 1
      if ('needs' in entry) Object.assign(needs, entry.needs)
      else if ('light' in entry) found.light = true
      else {
        const bytes = new Uint8Array(all.subarray(next, next + entry.n))
        if (bytes.length !== entry.n || sumOf(bytes) !== entry.sum) break
        next += entry.n
        found.pictures.push({ at: entry.at, bytes })
      }
      at = next
    }
    return { found, needs, good: at }
  }

  return {
    /** What is kept of this Scene as it is now. set: all else a picture depends on. null: nothing. */
    async find(project: string, file: string, set: string, given: string, fileOf: (file: string) => string | null): Promise<Found | null> {
      const folder = folderOf(project)
      const names = (await readdir(folder).catch(() => [])).filter((n) => NAME.test(n) && n.startsWith(sceneOf(file)))
      const id = idOf(project, file, set, given)
      last.delete(id)
      const all: Found = { light: false, pictures: [] }
      const have = new Set<string>()
      for (const name of names) {
        const path = join(folder, name)
        try {
          const head = await headOf(path).catch(() => undefined)
          if (!head) {
            await rm(path, { force: true })
            continue
          }
          if (head.set !== set || head.given !== given || !(await same(head.needs, fileOf))) continue
          const { found, needs, good } = await read(path)
          if (!(await same(needs, fileOf))) continue
          all.light ||= found.light
          for (const p of found.pictures) if (!have.has(p.at)) (have.add(p.at), all.pictures.push(p))
          last.set(id, { path, good, needs: { ...head.needs, ...needs } })
          await utimes(path, now() / 1000, now() / 1000)
        } catch {} // not to be read now: it is drawn again
      }
      return all.light || all.pictures.length ? all : null
    },

    /** Writes down what is drawn of one Scene, in the order it is given. Whatever goes wrong, only this is not kept. */
    record(project: string, file: string, set: string, given: string) {
      let path: string | undefined
      let broken = false
      let turn: Promise<unknown> = Promise.resolve()
      const known: Needs = new Map()
      const begin = async (needs: Needs) => {
        const before = last.get(idOf(project, file, set, given))
        // It goes on in what is there only when it was drawn from all the same files.
        if (before && Object.entries(before.needs).every(([f, sum]) => needs.get(f) === sum)) {
          await truncate(before.path, before.good)
          path = before.path
          const more = [...needs].filter(([f]) => !(f in before.needs))
          if (more.length) await appendFile(path, `${JSON.stringify({ needs: Object.fromEntries(more) })}\n`)
          return
        }
        await mkdir(folderOf(project), { recursive: true })
        const disk = await statfs(root)
        if (disk.bavail * disk.bsize < free) throw new Error('The disk is nearly full')
        const made = join(folderOf(project), `${sceneOf(file)}-${randomUUID().slice(0, 8)}`)
        await writeFile(made, `${JSON.stringify({ version: 1, set, given, needs: Object.fromEntries(needs) } satisfies Head)}\n`, { flag: 'wx' })
        path = made
      }
      return {
        /** needs: all it was drawn from; a throw means nobody can tell. */
        add(needs: Promise<Needs>, what: { light: true } | Drawn) {
          turn = turn.then(async () => {
            if (broken) return
            try {
              const more = [...(await needs)].filter(([f, sum]) => {
                if (known.has(f) && known.get(f) !== sum) throw new Error(`${f} was saved meanwhile`)
                return !known.has(f)
              })
              for (const [f, sum] of more) known.set(f, sum)
              if (!path) await begin(known)
              else if (more.length) await appendFile(path, `${JSON.stringify({ needs: Object.fromEntries(more) })}\n`)
              if ('light' in what) await appendFile(path!, `${JSON.stringify(what)}\n`)
              else await appendFile(path!, Buffer.concat([Buffer.from(`${JSON.stringify({ at: what.at, n: what.bytes.length, sum: sumOf(what.bytes) })}\n`), what.bytes]))
            } catch {
              broken = true
            }
          })
        },
        done: () => turn,
      }
    },

    /** Down to what may be kept: nothing that was long not used, the newest few of each Scene, the last used of all that. */
    async clean() {
      const all: { path: string; scene: string; size: number; used: number }[] = []
      const folders = (await readdir(root, { withFileTypes: true }).catch(() => [])).filter((f) => f.isDirectory())
      for (const { name: folder } of folders)
        for (const name of (await readdir(join(root, folder)).catch(() => [])).filter((n) => NAME.test(n))) {
          const path = join(root, folder, name)
          const s = await stat(path).catch(() => null)
          if (s) all.push({ path, scene: `${folder}/${name.slice(0, 16)}`, size: s.size, used: s.mtimeMs })
        }
      all.sort((a, b) => b.used - a.used)
      const count = new Map<string, number>()
      let bytes = 0
      for (const { path, scene, size, used } of all) {
        const n = (count.get(scene) ?? 0) + 1
        count.set(scene, n)
        if (now() - used <= DAYS * 86_400_000 && n <= EACH && bytes + size <= most) bytes += size
        else await rm(path, { force: true }).then(() => rmdir(dirname(path))).catch(() => {}) // a folder that still holds something stays
      }
    },
  }
}
