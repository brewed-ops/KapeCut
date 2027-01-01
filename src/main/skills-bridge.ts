import { BrowserWindow, dialog } from 'electron'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { handle } from './app-sender'
import { addSkill, isSkill, removeSkill, skillsHere, skillsOf, skillsReady } from './skills'

/** What the page may do with skills (ADR 0038). It names one by its id on a list, and never a path: that comes from a real drop or from the open dialog. */
export function handleSkills(project: () => string | null) {
  const film = () => project() ?? Promise.reject(new Error('Open a film first'))
  const path = (given: unknown) => (typeof given === 'string' && given ? given : Promise.reject(new Error('Drop a skill from a folder on your computer')))
  const offered = async () => [...(await skillsReady(join(__dirname, '../../resources/skills'))), ...(await skillsHere(homedir()))]
  handle('skills:list', () => (project() ? skillsOf(project()!) : []))
  handle('skills:here', async () => (await offered()).map(({ dir: _, ...skill }) => skill))
  handle('skills:add', async (_e, id: unknown) => {
    const found = (await offered()).find((s) => s.id === id)
    if (!found) throw new Error('That skill is not on this computer any more')
    return addSkill(await film(), found.dir, found.ready)
  })
  handle('skills:choose', async (e, what: unknown) => {
    const into = await film()
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) throw new Error('The KapeCut window is gone')
    const pick = await dialog.showOpenDialog(win, what === 'folder' ? { title: 'Add a skill', properties: ['openDirectory'] } : { title: 'Add a skill', properties: ['openFile'], filters: [{ name: 'Skill', extensions: ['md', 'markdown', 'zip', 'skill'] }] })
    return pick.canceled || !pick.filePaths[0] ? null : addSkill(into, pick.filePaths[0])
  })
  handle('skills:is', async (_e, given: unknown) => !!project() && isSkill(await path(given)))
  handle('skills:take', async (_e, given: unknown) => addSkill(await film(), await path(given)))
  handle('skills:remove', async (_e, id: unknown) => removeSkill(await film(), id))
}
