import { app, shell, type BrowserWindow } from 'electron'
import { homedir } from 'node:os'
import { handle, tell } from '../app-sender'
import { filmsFolder, spareFolder } from '../films-folder'
import { saveEdit } from '../project-files'
import { removeRecent, type recentProjects } from '../recent-projects'
import type { knownProjects } from '../trust'
import { lookToDelete } from './delete-film'
import { homeFilms } from './films'
import { stillWindow } from './still-window'

/** The folders of the user's and the system's that no film is, whatever is in them. */
const kept = () => [
  homedir(),
  app.getPath('userData'),
  app.getAppPath(),
  filmsFolder(app), // where new videos are made
  spareFolder(),
  ...(['home', 'desktop', 'documents', 'downloads', 'music', 'pictures', 'videos'] as const).flatMap((name) => {
    try {
      return [app.getPath(name)]
    } catch {
      return [] // this computer has none
    }
  }),
]

/**
 * Main's side of Home (ADR 0034). serve: a request of the window that makes the stills, where /project/ is the film dir.
 * open: the open Project. left: settles once nothing more is written into the one that was open before.
 */
export function handleHome(o: {
  win: BrowserWindow
  recent: ReturnType<typeof recentProjects>
  known: ReturnType<typeof knownProjects>
  serve: (req: Request, dir: string | null) => Promise<Response>
  open: () => string | null
  left: () => Promise<unknown>
}) {
  const page = o.win.webContents
  const films = homeFilms({ data: app.getPath('userData'), version: app.getVersion(), recent: o.recent, known: o.known, draw: stillWindow(o.serve), tell: (film) => tell(page, 'home:film', film) })
  const onList = (dir: unknown) => {
    if (typeof dir !== 'string' || !o.recent.saved().includes(dir)) throw new Error('That film is not on the list any more')
    return dir
  }
  /** Files of a film change only while none is open: an open one may be played, made or exported. */
  const atHome = (dir: unknown) => {
    const film = onList(dir)
    if (o.open()) throw new Error(o.open() === film ? 'This film is open. Go back to Home first' : 'A film is open. Go back to Home first')
    return film
  }
  const look = (dir: string) => lookToDelete(dir, { knows: o.known.has, keep: kept(), films: o.recent.saved() })

  handle('home:films', films.list)
  handle('home:show', (_e, dir: unknown) => shell.showItemInFolder(onList(dir)))
  handle('home:rename', async (_e, dir: unknown, name: unknown) => {
    const film = atHome(dir)
    if (!o.known.has(film)) throw new Error('KapeCut does not know this folder yet. Open the film first')
    if (typeof name !== 'string' || !name.trim() || name.length > 60) throw new Error('Give it a name of 60 letters at most')
    await saveEdit(film, { name: 'Rename Project', to: { name: name.trim() } })
  })
  handle('home:look', async (_e, dir: unknown) => look(atHome(dir)))
  handle('home:delete', async (_e, dir: unknown) => {
    const film = atHome(dir)
    await Promise.all([o.left(), films.rest()])
    await look(film) // as it is now, not as it was when the user was asked
    atHome(film)
    await shell.trashItem(film).catch((e) => {
      console.error('[kapecut] A film could not go to the trash:', e)
      throw new Error('This computer did not move it to the trash, so it is still there. Another program may have one of its files open, or its disk has no trash')
    })
    await o.recent.change((list) => removeRecent(list, film))
    await films.forget(film)
  })
  app.on('before-quit', () => void films.rest()) // no window nobody sees keeps KapeCut open
  page.on('destroyed', () => void films.rest())
  return { opened: films.opened, forget: films.forget, rest: films.rest, stillFile: films.fileOf }
}
