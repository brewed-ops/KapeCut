import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { HomeFilm, StillJob, StillMade } from '../../renderer/home/film'
import { parseProject } from '../../renderer/viewer/project'
import { readHandEdits } from '../hand-edits'
import { OS_FILES } from '../new-project'
import { listFiles } from '../project-files'
import { keptFile, type recentProjects } from '../recent-projects'
import type { knownProjects } from '../trust'

/** What KapeCut notes of each film, by its folder: also what Home shows of one whose disk is away. print: what the still was made from. */
type Noted = { opened?: number; name?: string; print?: string; still?: string; seconds?: number }
type Notes = { version: 1; films: Record<string, Noted> }
const asNotes = (json: unknown): Notes => ({ version: 1, films: { ...(json as Notes | undefined)?.films } })

const LATE = 3000 // ms: a network disk that does not answer counts as away
const SOON = 400 // ms after Home asked for its films, which come first
const MAX_PROJECT = 2 ** 20
const STILL = /^\/stills\/([0-9a-f-]{36}\.jpg)$/

const within = <T>(work: Promise<T>, late: T) => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([work, new Promise<T>((r) => (timer = setTimeout(r, LATE, late)))]).finally(() => clearTimeout(timer))
}
const isThere = (dir: string) => within(stat(dir).then((s) => s.isDirectory(), () => false), false)
/** project.json as it is, null when it cannot be used. */
async function projectOf(dir: string): Promise<Record<string, unknown> | null> {
  try {
    const file = join(dir, 'project.json')
    const found = await stat(file)
    const json: unknown = found.isFile() && found.size < MAX_PROJECT ? JSON.parse(await readFile(file, 'utf8')) : null
    return typeof json === 'object' && json && !Array.isArray(json) ? (json as Record<string, unknown>) : null
  } catch {
    return null
  }
}
/** Another one once any file of the film was saved. version: a newer KapeCut may draw what this one could not. A new name is no other picture. */
async function printOf(dir: string, project: object | null, version: string) {
  const hash = createHash('sha256').update(JSON.stringify([version, { ...project, name: undefined }]))
  for (const file of ['edits.json', ...(await listFiles(dir))]) {
    const s = await stat(join(dir, file)).catch(() => null)
    if (s) hash.update(`${file}\n${s.size} ${s.mtimeMs}\n`)
  }
  return hash.digest('hex')
}

/**
 * The films of Home (ADR 0034): all KapeCut knows, newest first, each with what is noted of it in app data and a still, made once and again after a change.
 * data: the app data folder. draw: makes a still, null when it was stopped or broke down. tell: a film looks different now.
 */
export function homeFilms(o: {
  data: string
  version: string
  recent: ReturnType<typeof recentProjects>
  known: ReturnType<typeof knownProjects>
  draw: (dir: string, job: StillJob, stop: AbortSignal) => Promise<StillMade | null>
  tell: (film: HomeFilm) => void
}) {
  const file = join(o.data, 'films.json')
  const stills = join(o.data, 'stills')
  const notes = keptFile(file, asNotes)
  const change = (how: (films: Notes['films']) => void) =>
    notes.change((all) => (how(all.films), all)).catch((e) => console.error('[kapecut] could not note a film for Home:', e))
  const note = (dir: string, more: Noted) => change((films) => (films[dir] = { ...films[dir], ...more }))

  /** The first time: films that fell off the short list of an older KapeCut, but that it still knows. */
  const begun = (async () => {
    if (existsSync(file)) return
    const all = o.known.paths().filter((dir) => existsSync(join(dir, 'project.json')))
    await o.recent.change((list) => [...list, ...all.filter((dir) => !list.includes(dir))])
    await notes.change((all) => all)
  })().catch((e) => console.error('[kapecut] could not gather the films for Home:', e))

  /** null: a folder of a new video in which nothing was begun, which the next new video takes (new-project.ts). */
  async function filmAt(dir: string, noted: Noted = {}): Promise<HomeFilm | null> {
    const { opened, still, seconds } = noted
    const more = { ...(opened && { opened }), ...(still && { still: `/stills/${still}` }), ...(seconds && { seconds }) }
    if (!(await isThere(dir))) return { dir, name: noted.name ?? basename(dir), gone: true, ...more }
    const project = await projectOf(dir)
    if (!project && (await readdir(dir).catch(() => ['?'])).every((f) => OS_FILES.includes(f))) return null
    const name = typeof project?.name === 'string' && project.name.trim() ? project.name : basename(dir)
    return { dir, name, ...(Array.isArray(project?.scenes) && project.scenes.length && { begun: true as const }), ...more }
  }

  const broke = new Set<string>() // the window hung or broke down on these: tried again the next time KapeCut starts, as the computer may have slept
  async function drawOne(dir: string, stop: AbortSignal) {
    if (!(await isThere(dir)) || !o.known.has(dir)) return // a film nobody was asked about yet does not run (ADR 0024)
    const project = await projectOf(dir)
    const print = await printOf(dir, project, o.version)
    const was = notes.saved().films[dir]
    if (was?.print === print || broke.has(print)) return
    let job: StillJob | undefined
    try {
      const { size, fps, scenes } = parseProject(project)
      job = { size, fps, scenes, edits: await readHandEdits(dir).then((e) => e.edits.scenes, () => ({})) }
    } catch {} // not begun, or broken: a plain card
    const made = job && (await o.draw(dir, job, stop))
    if (stop.aborted) return
    if (made === null) return void broke.add(print)
    let still: string | undefined
    if (made?.picture) {
      still = `${randomUUID()}.jpg` // another name each time, so no page shows the one before
      await mkdir(stills, { recursive: true })
      await writeFile(join(stills, still), made.picture)
    }
    if (!o.recent.saved().includes(dir)) return // taken off meanwhile; the picture goes with the next sweep
    const name = typeof project?.name === 'string' ? project.name : undefined
    await note(dir, { print, still, seconds: made?.seconds, name })
    const film = await filmAt(dir, notes.saved().films[dir])
    if (film) o.tell(film)
  }
  let drawing: { stop: AbortController; over: Promise<void> } | undefined
  let again = false
  const drawAll = () => {
    if (drawing) return void (again = true)
    const stop = new AbortController()
    const over = (async () => {
      do {
        again = false
        await new Promise((r) => setTimeout(r, SOON))
        for (const dir of o.recent.saved()) {
          if (stop.signal.aborted) return
          await drawOne(dir, stop.signal).catch((e) => console.error('[kapecut] A still could not be made:', e))
        }
        const used = new Set(Object.values(notes.saved().films).map((f) => f.still))
        for (const f of await readdir(stills).catch(() => [])) if (!used.has(f)) await rm(join(stills, f), { force: true }).catch(() => {})
      } while (again && !stop.signal.aborted)
    })().finally(() => (drawing = undefined))
    drawing = { stop, over }
  }
  /** Before a film opens, or its folder goes. */
  const rest = async () => {
    drawing?.stop.abort()
    await drawing?.over
  }

  return {
    /** All of them, and begins to make the stills that are missing or old. */
    async list(): Promise<HomeFilm[]> {
      await begun
      const { films } = notes.saved()
      const all = await Promise.all(o.recent.saved().map((dir) => filmAt(dir, films[dir])))
      drawAll()
      return all.filter((f) => !!f)
    },
    opened: (dir: string) => note(dir, { opened: Date.now() }),
    forget: (dir: string) => change((films) => void delete films[dir]),
    rest,
    /** The file a still answers from, null for any other address. */
    fileOf: (path: string) => {
      const [, name] = STILL.exec(path) ?? []
      return name ? join(stills, name) : null
    },
  }
}
