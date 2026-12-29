import { app, BrowserWindow, dialog, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { handle } from './app-sender'
import { changeBrief, readBrief } from './brief'
import { readReference, removeReference, takeReference, useReference } from './reference'
import type { Trash } from './templates'
import type { VideoTools } from './video-tools'

/**
 * The user's own reference (#84): the page's side of reference.ts, one job at a time. A path comes from the preload, which
 * takes it from a real OS drop only (ADR 0004), or from the open dialog. busy: an Export runs. known: where Templates are.
 */
export function handleReference(o: { project: () => string | null; known: string[]; trash: Trash; busy: () => boolean; tools: VideoTools }) {
  let job: AbortController | undefined
  const project = () => {
    const dir = o.project()
    if (!dir) throw new Error('No Project open')
    if (o.busy()) throw new Error('Wait until the Export is done')
    if (job) throw new Error('KapeCut is still making stills')
    return dir
  }
  const take = async (e: IpcMainInvokeEvent, file: unknown) => {
    const dir = project()
    if (typeof file !== 'string' || !file) throw new Error('Drop a video or picture from disk')
    const mine = (job = new AbortController())
    const stop = () => mine.abort()
    // The page is gone (another Project, a new project.json): nobody waits for the stills.
    e.sender.once('did-navigate', stop)
    app.once('before-quit', stop)
    try {
      await o.tools.ready(mine.signal).catch(() => Promise.reject(new Error('Cancelled')))
      const isFollowed = async () => ((f) => !!f && join(dir, f.file) === file)((await readBrief(dir))?.follow)
      await takeReference(dir, file, { signal: mine.signal, trash: o.trash, progress: (done) => !e.sender.isDestroyed() && e.sender.send('reference:progress', done) })
      if (await readBrief(dir)) await changeBrief(dir, { studied: (await isFollowed()) || undefined })
    } finally {
      job = undefined
      app.off('before-quit', stop)
      if (!e.sender.isDestroyed()) e.sender.off('did-navigate', stop)
    }
  }
  handle('reference:get', () => {
    const dir = o.project()
    return dir && readReference(dir)
  })
  handle('reference:take', take)
  // The video to follow (#115), from the Project's own copy.
  handle('reference:study', async (e) => {
    const dir = project()
    const follow = (await readBrief(dir))?.follow
    if (!follow) throw new Error('Add the video to follow first')
    return take(e, join(dir, follow.file))
  })
  handle('reference:choose', async (e) => {
    project()
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return false
    const filters = [
      { name: 'Videos and pictures', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'gif', 'jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp'] },
      { name: 'All files', extensions: ['*'] }, // what a file is comes from what is in it
    ]
    const pick = await dialog.showOpenDialog(win, { title: 'Pick a video or picture whose look you like', properties: ['openFile'], filters })
    if (pick.canceled || !pick.filePaths[0]) return false
    await take(e, pick.filePaths[0])
    return true
  })
  handle('reference:cancel', () => job?.abort())
  handle('reference:use', (_e, sure: unknown) => useReference(project(), o.known, o.trash, sure === true))
  handle('reference:remove', async () => {
    const dir = project()
    await removeReference(dir, o.trash)
    if (await readBrief(dir)) await changeBrief(dir, { studied: undefined })
  })
}
