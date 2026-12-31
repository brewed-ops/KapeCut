import { BrowserWindow, dialog, net, shell, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MAX_NAME, type ListedTemplate } from '../renderer/style/template'
import { handle } from './app-sender'
import { markLanded, writeAtomic } from './owned-writes'
import { install, lookAtPack, makePack, PACK, unpack, type Unpacked } from './pack'
import { dropStage, slug } from './save-template'

// What the page may do with Packs (ADR 0029). It names a Template by its id on the list, and never a path: a pack comes from a real drop or from the open
// dialog, and is written where the save dialog says.

/** A pack that was opened, as the page shows it. taken: whose Template has its name already. other: a name that is free. n: its number, for the addresses of its clip and still. */
export type FoundPack = Pick<Unpacked, 'template' | 'from' | 'holds'> & { taken: 'own' | 'shipped' | null; other: string; n: number }
export type InstallAs = 'new' | 'both' | 'replace'

let waiting: Unpacked | null = null // for the user's yes: one at a time
let opened = 0

/** Answers /packs/<n>/: the clip and the still of the pack that waits, and nothing else of it. No page of a pack runs before it is a Scene of a film. */
export function servePack(pathname: string): Promise<Response> | null {
  if (!pathname.startsWith('/packs/')) return null
  const file = /^\/packs\/\d+\/(clip\.mp4|still\.jpg)$/.exec(pathname)?.[1]
  const missing = () => new Response('Not found', { status: 404 })
  return file && waiting ? net.fetch(pathToFileURL(join(waiting.dir, file)).href).catch(missing) : Promise.resolve(missing())
}

type Options = {
  own: string
  list(): Promise<ListedTemplate[]>
  /** The folder of one of the user's own. Throws for any other id. */
  mine(id: unknown): string
  /** The id on the list of a folder of the user's own. */
  idOf(folder: string): string
  /** Calls back when a page reloads, crashes or closes. */
  watch(page: WebContents): void
}

export const dropPack = async () => {
  const was = waiting
  waiting = null
  opened++
  if (was) await dropStage(was.dir)
}

export function handlePacks({ own, list, mine, idOf, watch }: Options) {
  const windowOf = (e: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender) ?? Promise.reject(new Error('The KapeCut window is gone'))
  const named = (all: ListedTemplate[], name: string) => all.find((t) => t.name.toLowerCase() === name.toLowerCase())
  /** The first of "Name 2", "Name 3"... that no Template has. */
  const freeName = (all: ListedTemplate[], name: string) => {
    for (let i = 2; ; i++) {
      const next = `${[...name].slice(0, MAX_NAME - String(i).length - 1).join('').trim()} ${i}`
      if (!named(all, next)) return next
    }
  }
  const open = async (e: IpcMainInvokeEvent, path: unknown): Promise<FoundPack> => {
    if (typeof path !== 'string' || !path) throw new Error('Drop a pack from a folder on your computer')
    const dropping = dropPack()
    const n = opened // before the wait, in which another may come
    await dropping
    watch(e.sender)
    const pack = await unpack(own, path)
    if (n !== opened) return dropStage(pack.dir).then(() => Promise.reject(new Error('Stopped'))) // another one was opened meanwhile, or the page went
    waiting = pack
    const all = await list()
    const same = named(all, pack.template.name)
    return { template: pack.template, from: pack.from, holds: pack.holds, taken: same ? (same.own ? 'own' : 'shipped') : null, other: freeName(all, pack.template.name), n }
  }

  handle('packs:look', (_e, id: unknown) => lookAtPack(join(own, mine(id))))
  handle('packs:share', async (e, id: unknown, from: unknown) => {
    const dir = join(own, mine(id))
    const { name } = await lookAtPack(dir)
    const pick = await dialog.showSaveDialog(await windowOf(e), { title: 'Save the pack', defaultPath: `${slug(name)}.${PACK}`, filters: [{ name: 'KapeCut pack', extensions: [PACK] }] })
    if (pick.canceled || !pick.filePath) return null
    const to = extname(pick.filePath).toLowerCase() === `.${PACK}` ? pick.filePath : `${pick.filePath}.${PACK}`
    const pack = await makePack(dir, from)
    markLanded(to) // should it be in the open Project: no work of the AI
    await writeAtomic(to, pack).catch((err) => {
      console.error('[kapecut] A pack could not be written:', err)
      throw new Error('The pack could not be saved there. Pick another folder, or make some room on the disk')
    })
    return basename(to)
  })
  handle('packs:open', open)
  handle('packs:choose', async (e) => {
    const pick = await dialog.showOpenDialog(await windowOf(e), { title: 'Install a pack', properties: ['openFile'], filters: [{ name: 'KapeCut pack', extensions: [PACK] }] })
    return pick.canceled || !pick.filePaths[0] ? null : open(e, pick.filePaths[0])
  })
  handle('packs:install', async (_e, how: unknown) => {
    if (!waiting) throw new Error('That pack is not open any more. Drop it again')
    const pack = waiting
    const all = await list()
    const same = named(all, pack.template.name)
    if (same && how !== 'both' && !(how === 'replace' && same.own)) throw new Error(`There is a Template called ${same.name} already. Close this, then open the pack again`)
    waiting = null // install takes it, whatever comes of it
    const name = same && how === 'both' ? freeName(all, pack.template.name) : pack.template.name
    return idOf(await install(own, pack, { name, instead: same && how === 'replace' ? mine(same.id) : undefined, trash: (p) => shell.trashItem(p) }))
  })
  handle('packs:drop', dropPack)
}
