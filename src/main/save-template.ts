import { execFile } from 'node:child_process'
import { statSync } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { fileKind } from '../renderer/files/kind'
import { cardText, readCardOnly, type Template } from '../renderer/style/template'
import { parseProject, type Size } from '../renderer/viewer/project'
import { editKey, readEdits } from '../renderer/viewer/edits'
import { fileOf } from '../renderer/viewer/strips'
import { staysUnder } from './file-under'
import { remuxArgs } from './mix'
import { move, writeAtomic } from './owned-writes'
import { filesOf, MAX_FILES, openTemplate, readCard } from './templates'

// Saving a film's look as a Template of the user's own (#85, ADR 0011). The Style's files go to the Template's root and the
// rest of the Project keeps its shape under examples/, so only a path into style/ changes. The Project is only read.

/** What the user picked. take: the pictures and footage to take along. colors: the film's own, as hex. */
export type Pick = { name: string; line: string; scenes: string[]; take: string[]; colors: string[] }
/** The files each Scene's page has loaded, as it said itself: a path made while it runs is in no text. */
export type Loaded = Record<string, string[]>
/** A picture or a video the Template needs only if the user says so. scenes: the ones that draw it. style: it is part of the Style. */
export type Media = { file: string; size: number; scenes: string[]; style: boolean; video: boolean }
/** missing: what a Template needs and this film has not. along: by Scene, the other files that go with it. */
export type FilmLook = { missing: string[]; line: string; media: Media[]; along: Record<string, string[]> }

const NEEDED = ['style/style.md', 'style/motion.js']
const CODE = /\.(html?|css|m?js)$/i
const MAX_CODE = 5 * 2 ** 20
// Of the old Template inside the Style: the new one gets its own.
const OLD = /^style\/(template\.json|project\.json|edits\.json|clip\.mp4|still\.jpg|examples\/.*)$/
const APPS = /^(project\.json|notes\.json|edits\.json|notes\/.*)$|(^|\/)\./ // KapeCut's own files and hidden ones
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const isMedia = (file: string) => ['image', 'video'].includes(fileKind(file))
const inStyle = (file: string) => file.startsWith('style/')
const isFile = (path: string) => !!statSync(path, { throwIfNoEntry: false })?.isFile()
const readText = (file: string) => readFile(file, 'utf8')

const readFilm = async (project: string) => {
  const film = parseProject(JSON.parse(await readText(join(project, 'project.json'))))
  return { ...film, scenes: [...new Set(film.scenes.map(fileOf))] } // whole Scenes: how the film cuts them is not part of a look
}
const sizeOf = async (project: string, file: string) => {
  const found = await stat(join(project, file)).catch(() => null)
  return found?.isFile() && staysUnder(project, join(project, file)) ? found.size : undefined
}
const isMissing = async (project: string) => {
  const sizes = await Promise.all(NEEDED.map((f) => sizeOf(project, f)))
  return NEEDED.filter((_, i) => !sizes[i])
}

/** Every text in a file that may be the path of another. Cut at each quote first, so an apostrophe in a comment hides none. */
function paths(text: string) {
  const parts = text.split(/["'`\n<>]/)
  const all = new Set([...parts, ...parts.flatMap((p) => p.split(/[()\s=,]/))].map((p) => p.trim().replace(/[?#].*$/, '')))
  return [...all].filter((p) => p.length < 300 && /\.\w{1,8}$/.test(p) && !/^\/|^\w+:|\\/.test(p))
}

/** The Project files a Scene uses, itself left out: those named in its text and in the scripts and styles it uses, and those it loaded. */
async function filesOfScene(project: string, scene: string, scenes: string[], loaded: unknown) {
  const found = new Set([scene])
  const add = async (file: string) => {
    if (found.has(file) || file.startsWith('../') || APPS.test(file) || (scenes.includes(file) && file !== scene)) return
    if ((await sizeOf(project, file)) !== undefined) found.add(file)
  }
  if (Array.isArray(loaded)) for (const f of loaded) if (typeof f === 'string' && !/^\/|\\/.test(f)) await add(posix.normalize(f))
  for (const file of found) { // it grows meanwhile
    if (!CODE.test(file) || (await sizeOf(project, file))! > MAX_CODE) continue
    const bases = new Set([posix.dirname(file), posix.dirname(scene)]) // a style's paths start at itself, a script's mostly at the page
    for (const path of paths(await readText(join(project, file)))) {
      const names = new Set([path])
      try {
        names.add(decodeURIComponent(path))
      } catch {
        // a % of its own
      }
      for (const name of names) for (const base of bases) await add(posix.join(base, name))
    }
  }
  found.delete(scene)
  return [...found].sort()
}

/** The Style's own files that go into any Template made from it. No sound: a Template never holds one. */
const styleFiles = async (project: string) =>
  Object.keys(await filesOf(join(project, 'style')).catch(() => ({}))).map((f) => `style/${f}`).filter((f) => !OLD.test(f) && fileKind(f) !== 'audio')

const cardOf = async (project: string) => readCardOnly(await readCard(join(project, 'style')).catch(() => null))
/** The Style's card, for what it says about the look. A placeholder says nothing about one. */
const wordsOf = async (project: string) => cardOf(project).then((card) => (card?.standIn ? null : card))

/** What saving this film's look would take, for the user to choose from. */
export async function lookAtFilm(project: string, loaded: Loaded): Promise<FilmLook> {
  const film = await readFilm(project)
  const uses = await Promise.all(film.scenes.map(async (scene) => ({ scene, files: await filesOfScene(project, scene, film.scenes, loaded?.[scene]) })))
  const media = new Map<string, Media>()
  for (const { scene, files } of [{ scene: '', files: await styleFiles(project) }, ...uses])
    for (const file of files.filter(isMedia)) {
      const m = media.get(file) ?? { file, size: (await sizeOf(project, file)) ?? 0, scenes: [], style: inStyle(file), video: fileKind(file) === 'video' }
      if (scene) m.scenes.push(scene)
      media.set(file, m)
    }
  const card = await wordsOf(project)
  return {
    missing: await isMissing(project),
    line: card?.line ?? cardText(`The look of ${film.name ?? 'this film'}.`, 'line'),
    media: [...media.values()].sort((a, b) => (a.file < b.file ? -1 : 1)),
    along: Object.fromEntries(uses.map(({ scene, files }) => [scene, files.filter((f) => !inStyle(f) && !isMedia(f) && fileKind(f) !== 'audio')])),
  }
}

/** Where a Project file goes in the Template. */
const placeOf = (file: string) => (inStyle(file) ? file.slice('style/'.length) : `examples/${file}`)

/** A Scene, script or style with every path that starts in style/ pointed at the Template's root. pages: the folders of the Scenes. */
function repoint(file: string, text: string, pages: string[]) {
  const own = posix.dirname(file)
  const bases = /\.m?js$/i.test(file) ? [...pages, own] : [own]
  return text.replace(/(["'`]|url\(\s*|\b(?:src|href)\s*=\s*)((?:\.{1,2}\/)*)style\//gi, (whole, lead: string, up: string) => {
    const base = bases.find((b) => posix.join(b, up, 'style') === 'style')
    return base === undefined ? whole : `${lead}${posix.relative(posix.join('examples', base), '.')}/`
  })
}

/** The guide lists its examples by name (every KapeCut Template does): the old ones are not in this Template. */
function guideFor(text: string, scenes: string[]) {
  return text.replace(/^(#+[^\n]*\bexamples\b[^\n]*\n)([\s\S]*?)(?=^#|(?![\s\S]))/im, (whole, heading: string, body: string) => {
    const named = body.match(/examples\/[^\s`'")]+\.html/g) ?? []
    return named.some((f) => !scenes.includes(f)) ? `${heading}\n${scenes.map((s) => `- \`${s}\`\n`).join('')}\n` : whole
  })
}

const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi
const hexes = (all: unknown) => [...new Set((Array.isArray(all) ? all : []).filter((c) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)).map((c: string) => c.toLowerCase()))].slice(0, 8)

/** The format a film's shape is closest to: a wall has only these. */
const formatOf = ({ w, h }: Size) => {
  const far = (r: number) => Math.abs(Math.log(w / h / r))
  return ([['9:16', 9 / 16], ['16:9', 16 / 9], ['1:1', 1]] as const).reduce((a, b) => (far(b[1]) < far(a[1]) ? b : a))[0]
}

/** A Template being made: everything but its clip and still. */
export type Stage = {
  dir: string
  name: string
  /** The examples, in the film's order: the Scene of the film, and its page in the Template. */
  scenes: { file: string; page: string }[]
  /** By Scene, the pictures and footage it uses that the user left out. */
  left: Record<string, string[]>
  /** A page of the stage asked for this file of the stage. */
  asked(file: string): void
  /** The Project files asked for that are not in the stage, and that nobody left out on purpose: the Scenes would lose them. */
  lost(): string[]
}

/** Makes a hidden folder in own with the picked Scenes and the Style. check: throws to stop. Any failure removes it. */
export async function stageTemplate(own: string, project: string, given: Pick, loaded: Loaded, check: () => Promise<void>): Promise<Stage> {
  const film = await readFilm(project)
  const name = cardText(given?.name, 'name')
  if (!name) throw new Error('Give the Template a name')
  if (!Array.isArray(given.scenes) || !given.scenes.length) throw new Error('Pick at least one Scene')
  const strange = given.scenes.find((s) => !film.scenes.includes(s))
  if (strange !== undefined) throw new Error(`${strange} is not in this film any more. Close this, then try again`)
  const missing = await isMissing(project)
  if (missing.length) throw new Error(`This film has no ${missing.join(' and no ')} yet`)

  const picked = film.scenes.filter((s) => given.scenes.includes(s))
  const take = new Set(Array.isArray(given.take) ? given.take : [])
  const left: Stage['left'] = {}
  const declined = new Set<string>()
  const files = new Set(picked)
  const style = await styleFiles(project)
  for (const f of style) (!isMedia(f) || take.has(f) ? files : declined).add(f)
  for (const scene of picked)
    for (const f of await filesOfScene(project, scene, film.scenes, loaded?.[scene])) {
      if (fileKind(f) === 'audio') continue
      if (!isMedia(f) || take.has(f)) files.add(f)
      else (declined.add(f), (left[scene] ??= []).push(f))
    }
  if (files.size > MAX_FILES - 5) throw new Error(`These Scenes use over ${MAX_FILES} files: pick fewer`)

  const pages = [...new Set(picked.map((s) => posix.dirname(s)))]
  const examples = picked.map((file) => ({ file, page: placeOf(file) }))
  const dir = join(own, `.saving-${process.pid}-${Date.now()}`) // hidden: on no list, whatever happens to KapeCut now
  await mkdir(dir, { recursive: true })
  try {
    const placed = new Map<string, string>()
    for (const file of files) {
      await check()
      const to = placeOf(file)
      const other = placed.get(to.toLowerCase())
      if (other) throw new Error(`${file} and ${other} would be one file in the Template. Rename one of them`)
      placed.set(to.toLowerCase(), file)
      await mkdir(join(dir, posix.dirname(to)), { recursive: true })
      if (inStyle(file) || !CODE.test(file) || (await sizeOf(project, file))! > MAX_CODE) {
        await copyFile(join(project, file), join(dir, to))
        continue
      }
      const text = repoint(file, await readText(join(project, file)), pages)
      if (/["'`(=]\s*\/project\//.test(text)) throw new Error(`${file} names its files by /project/..., which is another film in the next Project. Have your AI write those paths from the Scene's own folder`)
      await writeFile(join(dir, to), text)
    }
    // The hand edits (ADR 0015) of the picked Scenes go along, or the clip would show the film without them.
    const edited = (await sizeOf(project, 'edits.json')) ? readEdits(await readText(join(project, 'edits.json'))).scenes : {}
    const kept = examples.filter((e) => Object.hasOwn(edited, editKey(e.file))).map((e) => [editKey(e.page), edited[editKey(e.file)]])
    if (kept.length) await writeFile(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: Object.fromEntries(kept) }, null, 2) + '\n')
    const guide = await readText(join(dir, 'style.md'))
    await writeFile(join(dir, 'style.md'), guideFor(guide, examples.map((e) => e.page)))
    const old = await wordsOf(project)
    // The first is the ground a tile shows, so the film's own come first.
    const colors = hexes([...hexes(given.colors), ...((await cardOf(project))?.colors ?? hexes(guide.match(HEX)))])
    const card: Omit<Template, 'standIn'> & { version: 1 } = {
      version: 1,
      name,
      line: cardText(given.line, 'line') || (old?.line ?? 'A look of my own.'),
      kinds: old?.kinds ?? ['yours'],
      goodFor: old?.goodFor ?? 'Videos that should look like this one',
      bring: old?.bring ?? 'Your words',
      ...(old?.credit && { credit: old.credit }),
      colors: colors.length ? colors : ['#000000'],
      formats: [formatOf(film.size)],
    }
    await writeFile(join(dir, 'template.json'), JSON.stringify(card, null, 2) + '\n')
    await writeFile(join(dir, 'project.json'), JSON.stringify({ name, size: film.size, fps: film.fps, scenes: examples.map((e) => e.page) }, null, 2) + '\n')
    await check()
  } catch (e) {
    await dropStage(dir)
    throw e
  }

  const here = new Set([...files].map(placeOf))
  const absent = new Set<string>()
  return {
    dir,
    name,
    scenes: examples,
    left,
    asked: (file) => void (!here.has(file) && absent.add(file.startsWith('examples/') ? file.slice('examples/'.length) : `style/${file}`)),
    // One the film has not either is as missing there. Seen here in step, as the last page may just have asked.
    lost: () => [...absent].filter((f) => !declined.has(f) && fileKind(f) !== 'audio' && !APPS.test(f) && !OLD.test(f) && isFile(join(project, f))).sort(),
  }
}

export const dropStage = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 5 })

/** Removes the stages of a KapeCut that is gone (a crash, a power cut), and the packs it had open (pack.ts). */
export async function dropOldStages(own: string) {
  for (const name of await readdir(own).catch(() => [])) {
    const pid = Number(/^\.(?:saving|installing)-(\d+)-/.exec(name)?.[1])
    if (!pid) continue
    try {
      process.kill(pid, 0) // only asks: that KapeCut still runs
    } catch {
      await dropStage(join(own, name)).catch(() => {})
    }
  }
}

/** Where the page streams the film to. Hidden, so it is no file of the Template. */
export const encodedIn = (stage: Stage) => join(stage.dir, '.encoded.mp4')

const ffmpeg = (args: string[], signal: AbortSignal) =>
  new Promise<void>((done, fail) =>
    execFile('ffmpeg', args, { windowsHide: true, timeout: 120_000, signal }, (e, _out, err) => (e ? fail(new Error(signal.aborted ? 'Stopped' : (console.error('[kapecut] ffmpeg could not make the clip:', err || e.message), 'The moving picture of the Template could not be made. Try again'))) : done())),
  )

/** The folder name for a Template's name: plain letters any OS takes. The name itself is on the card. */
export const slug = (name: string, none = 'template') => {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || none
  return /^(con|prn|aux|nul|com\d|lpt\d)$/.test(plain) ? `${plain}-template` : plain // Windows keeps these names for itself
}

/** Gives a whole and checked stage a folder of its own on the list, and returns it. */
export async function placeTemplate(own: string, name: string, stage: string) {
  let to = join(own, slug(name))
  for (let i = 2; await lstat(to).catch(() => null); i++) to = join(own, `${slug(name)}-${i}`)
  await move(stage, to)
  return to
}

/**
 * Makes the clip and the still (the Frame at stillAt seconds) from what the page encoded, reads the whole as the wall will,
 * and only then gives it its real name. A failure removes the stage.
 */
export async function finishTemplate(own: string, stage: Stage, stillAt: number, signal: AbortSignal): Promise<void> {
  try {
    const lost = stage.lost()
    if (lost.length) throw new Error(`These Scenes load ${lost.join(', ')} in a way KapeCut cannot follow. Have your AI write each path out whole in the Scene, then save again`)
    const clip = join(stage.dir, 'clip.mp4')
    await ffmpeg(remuxArgs(encodedIn(stage), [], clip), signal) // the picture only
    await ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.max(0, stillAt)), '-i', clip, '-frames:v', '1', '-q:v', '3', join(stage.dir, 'still.jpg')], signal)
    await rm(encodedIn(stage))
    await openTemplate(stage.dir) // the one reader: what it refuses would never show on the wall
    signal.throwIfAborted()
    await placeTemplate(own, stage.name, stage.dir)
  } catch (e) {
    await dropStage(stage.dir)
    throw signal.aborted ? new Error('Stopped') : new Error(errorText(e))
  }
}

/** Changes the name on the card of one of the user's own. Films made with it keep the Style they have, old name and all. */
export async function renameTemplate(own: string, folder: string, name: unknown): Promise<void> {
  const text = cardText(name, 'name')
  if (!text) throw new Error('Give the Template a name')
  const card = await readCard(join(own, folder)).catch(() => Promise.reject(new Error('That Template is not there any more')))
  await writeAtomic(join(own, folder, 'template.json'), JSON.stringify({ ...(card as object), name: text }, null, 2) + '\n')
}
