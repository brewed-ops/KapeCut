import { net, shell, type WebContents } from 'electron'
import { existsSync } from 'node:fs'
import { open, stat, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { handle } from './app-sender'
import { exporting } from './export'
import { ranged } from './ranged'
import { fileUnder } from './file-under'
import { writeWhole } from './owned-writes'
import { dropPack, handlePacks } from './pack-bridge'
import { addFixed } from './project-files'
import { dropOldStages, dropStage, encodedIn, finishTemplate, lookAtFilm, renameTemplate, stageTemplate, type Loaded, type Pick, type Stage } from './save-template'
import { changeStyle, dropStyle, listAllTemplates, ownId, readStyle, templateAt, type Roots } from './templates'

// What the page may do with Templates (ADR 0011): the wall, the Style, and the user's own (#85). The page names a Template by
// its id on the list, and a file of the open film by its place in the Project; never a path.

/** The Template being saved. One at a time; stop ends whatever it is at. */
type Job = { stop: AbortController; stage?: Stage; file?: FileHandle }
let job: Job | null = null

const missing = () => new Response('Not found', { status: 404 })
const send = (file: string) => net.fetch(pathToFileURL(file).href)

/** Answers /templates/<id>/ and /saving/, null for any other path. */
export function serveTemplates(roots: Roots, pathname: string, range: string | null = null): Response | Promise<Response> | null {
  // The page may read only a Template's preview clip and still image. Its other files are served only once they are copied into a Project.
  const tile = /^\/templates\/([^/]+)\/(clip\.mp4|still\.jpg)$/.exec(pathname)
  if (tile) {
    const at = templateAt(roots, decode(tile[1]))
    const media = at && fileUnder(at[0], `/${encodeURIComponent(at[1])}/${tile[2]}`)
    return media ? send(media).catch(missing) : missing()
  }
  if (!pathname.startsWith('/saving/')) return null
  // The Scenes of a Template being saved are served from its own folder, not the Project's: a file that was not copied in is missing here too, and is listed.
  const stage = job?.stage
  const file = stage && fileUnder(stage.dir, pathname.slice('/saving'.length))
  if (!file) return missing()
  return ranged(file, range).then((part) => part ?? send(file)).catch(() => (stage.asked(decode(pathname.slice('/saving/'.length))), missing()))
}
const decode = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return ''
  }
}

/** The Style is a folder in the trash now: Undo says so, and does not take back the edit before it. Not over a folder still in Set-up: no edit was made there yet. */
export function styleChanged(dir: string, name: 'Change Style' | 'Remove Style') {
  if (existsSync(join(dir, 'project.json'))) addFixed(dir, name, 'To go back, pick the Style you had in the Templates tab, or take it out of the trash')
}

/** ready: resolves once the video tools can be used. */
export function handleTemplates(roots: Roots, projectDir: () => string | null, ready: (signal: AbortSignal) => Promise<void>) {
  const { own, shipped } = roots
  const log = (line: string) => console.error(`[kapecut] ${line}`)
  void dropOldStages(own)
  const list = () => listAllTemplates(roots, log)
  const project = () => {
    const dir = projectDir()
    if (!dir) throw new Error('No Project open')
    return dir
  }
  const mine = (id: unknown) => {
    const at = templateAt(roots, id)
    if (!at || at[0] !== own) throw new Error('Only a Template you saved can be changed')
    return at[1]
  }
  // The tab knows the Style in use by its name, so no two may share one.
  const free = async (name: unknown, but?: unknown) => {
    const same = (await list()).find((t) => t.id !== but && t.name.toLowerCase() === String(name).trim().toLowerCase())
    if (same) throw new Error(`There is a Template called ${same.name} already. Pick another name`)
  }

  handle('templates:list', list)
  handle('templates:use', async (_e, id: unknown, sure: unknown) => {
    const dir = project()
    if (exporting()) throw new Error('Change the Style once the Export is done')
    const [root, folder] = templateAt(roots, id) ?? [shipped, '']
    const done = await changeStyle(root, folder, dir, (p) => shell.trashItem(p), sure === true, [shipped, own])
    if (done === 'done') styleChanged(dir, 'Change Style')
    return done
  })
  handle('templates:none', async () => {
    const dir = project()
    if (exporting()) throw new Error('Change the Style once the Export is done')
    const had = await readStyle(dir)
    await dropStyle(dir, (p) => shell.trashItem(p))
    if (had) styleChanged(dir, 'Remove Style')
  })
  handle('templates:rename', async (_e, id: unknown, name: unknown) => {
    const folder = mine(id)
    await free(name, id)
    await renameTemplate(own, folder, name)
  })
  handle('templates:delete', async (_e, id: unknown) => {
    const dir = join(own, mine(id))
    if ((await stat(dir).catch(() => null))?.isDirectory()) await shell.trashItem(dir) // gone already: the list says so next
  })
  handle('templates:style', () => (projectDir() ? readStyle(project()) : null))

  const stop = async () => {
    const was = job
    job = null
    was?.stop.abort()
    await was?.file?.close().catch(() => {})
    if (was?.stage) await dropStage(was.stage.dir)
    return was?.stage?.lost() ?? []
  }
  // A page that reloads or crashes never ends its save, nor answers for the pack it opened.
  const watched = new WeakSet<WebContents>()
  const watch = (page: WebContents) => {
    if (watched.has(page)) return
    watched.add(page)
    const drop = () => void Promise.all([stop(), dropPack()]).catch((e) => log(`Could not remove a half-saved Template: ${e}`))
    page.on('did-navigate', drop).on('render-process-gone', drop).on('destroyed', drop)
  }
  handlePacks({ own, list, mine, idOf: ownId, watch })
  const running = () => {
    if (!job?.stage || !job.file) throw new Error('No Template is being saved')
    return { ...job, stage: job.stage, file: job.file }
  }
  handle('saveTemplate:look', (_e, loaded: Loaded) => lookAtFilm(project(), loaded))
  handle('saveTemplate:begin', async (e, pick: Pick, loaded: Loaded) => {
    const dir = project()
    if (exporting()) throw new Error('Save the Template once the Export is done')
    await stop()
    const me: Job = (job = { stop: new AbortController() })
    watch(e.sender)
    const stopped = (): never => {
      throw new Error('Stopped')
    }
    const check = async () => void (job !== me && stopped())
    try {
      await free(pick?.name)
      const stage = await stageTemplate(own, dir, pick, loaded, check)
      if (job !== me) return await dropStage(stage.dir).then(stopped)
      me.stage = stage
      me.file = await open(encodedIn(stage), 'w')
      if (job !== me) return await me.file.close().then(() => dropStage(stage.dir)).then(stopped)
      return { scenes: stage.scenes, left: stage.left }
    } catch (err) {
      if (job === me) await stop()
      throw err
    }
  })
  handle('saveTemplate:write', async (_e, data: Uint8Array, position: number) => writeWhole(running().file, data, position))
  handle('saveTemplate:finish', async (_e, stillAt: unknown) => {
    const { file, stage, stop: ctl } = running()
    const me = job
    try {
      await file.close()
      await ready(ctl.signal) // the video tools
      await finishTemplate(own, stage, Number(stillAt) || 0, ctl.signal)
    } finally {
      if (job === me) job = null
    }
  })
  // Resolves to the Project files its Scenes asked for and did not get, so the page can say what broke one.
  handle('saveTemplate:abort', stop)
}
