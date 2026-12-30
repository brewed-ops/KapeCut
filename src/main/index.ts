import { app, BrowserWindow, clipboard, dialog, Menu, nativeTheme, net, powerMonitor, protocol, shell, type WebContents } from 'electron'
import { existsSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { handleAgent } from './agent-bridge'
import { FILM, waitingAsk } from './film/files'
import { askPage } from './film/page'
import { handleConnect } from './connect-bridge'
import { APP_URL, handle, isAppPage, on } from './app-sender'
import { handleAhead } from './ahead-window'
import { fileUnder } from './file-under'
import { holdsFilm, knownProjects, trustQuestion } from './trust'
import { ownSession, refusePermissions, shutIn, withPolicy } from './outside'
import { watchProject } from './watch-project'
import { askClose, closeQuestion } from './ask-close'
import { endExport, exporting, handleExport } from './export'
import { EDIT_ROLES, menuTemplate, type EditRole, type MenuModel } from './menu'
import { addRecent, removeRecent } from './recent-projects'
import { readActivity } from './activity-file'
import { ACTIVITY } from '../renderer/crew/activity'
import { ownNotesWrite, writeNoteImage, writeNotes } from './notes-files'
import { ownCopy, ownLanded, ownTemp, ownWrite } from './owned-writes'
import { copyIn, deleteScene, keepOutside, listFiles, lookOutside, lostEdits, moveScene, openUndoList, putBack, readDrop, saveEdit, saveHandEdit, takeStep, trashPage, undoNames } from './project-files'
import { newFolder, startProject } from './new-project'
import { changeBrief, readBrief, saved } from './brief'
import { isOwn, SMALL } from './footage'
import { handleFootage } from './footage-ipc'
import { flacPart } from './flac-part'
import { ranged } from './ranged'
import { WAVES } from './voice-wave'
import { readHistory, writeHistory } from './build-history'
import { captionWords } from './captions'
import { earsProcess } from './ears-process'
import { ENGINE, MODEL, speechFor, speechTools, VOICE } from './speech-tools'
import type { Fixed } from './fetched'
import { handleReference } from './reference-ipc'
import { handleStudy } from './study-ipc'
import { takenSays } from '../renderer/footage/footage'
import type { Brief } from '../renderer/new-project/brief'
import { writeSession } from './session-file'
import { handleTemplates, serveTemplates } from './template-bridge'
import { handleUpdates } from './updates'
import { blurs, ground, readSettings, withIdleMinutes, withCrewSounds, withLiveBuild, withLiveCursors, withSafeZone, withSnapping, withTheme, writeSettings, type Settings } from './settings'
import { runInstall } from './terminal'
import { ABOUT, sourceFor, videoTools, type Source } from './video-tools'
import { allPass, installSkill, makersFirst, mediaChecks, refreshPath, runChecks, skillState, withInstallDirs, withWindowsInstallDirs, type Checks } from './setup-checks'

process.env.PATH = process.platform === 'win32' ? withWindowsInstallDirs(process.env.PATH ?? '', process.env) : withInstallDirs(process.env.PATH ?? '', homedir())
// Windows: ffmpeg and the rest are looked for on PATH only, never first in the folder they are to work in.
process.env.NoDefaultCurrentDirectoryInExePath = '1'

// One KapeCut for each user data folder: two on one Project would start two AIs in it. A second start brings the first window forward. A dev build shares
// that folder with an installed KapeCut and is there to run beside it, so it takes no part, unless it was given a folder of its own (the tests, the shots).
if ((app.isPackaged || app.commandLine.hasSwitch('user-data-dir')) && !app.requestSingleInstanceLock()) app.exit() // at once: quitting would take the first one's Session file away
let editor: BrowserWindow | undefined // the one window the user sees; a check of the film has a hidden one beside it (film/look-window.ts)
app.on('second-instance', () => {
  const win = editor
  if (!win || win.isDestroyed()) return app.relaunch() // it is closing: a new one opens once it is gone
  if (win.isMinimized()) win.restore()
  if (process.env.KAPECUT_HIDDEN !== '1') win.show(), win.focus()
})

// The app page and the Project's Scenes share one origin so the viewer can call renderAt() inside the Scene frame.
protocol.registerSchemesAsPrivileged([
  { scheme: 'kapecut', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

// The open Project folder, or null. Every /project/ URL is served from it, so switching re-points the path guard too.
let projectDir: string | null = null
// Every /project/ file a page has asked for, there or not: saving any other changes no Scene. Never emptied, as a page opened again may take a file from its cache.
const asked = new Set<string>()
const sameName = (file: string) => file.normalize().toLowerCase() // as a Mac and Windows find them
let opens = 0 // which open of a Project this is: the page's own reloads keep it, opening a Project again does not
let stopWatch = () => {}
const rendererDir = join(__dirname, '../renderer')
const recentFile = () => join(app.getPath('userData'), 'recent-projects.json')
const sessionFile = () => join(app.getPath('userData'), 'session.json')
const settingsFile = () => join(app.getPath('userData'), 'settings.json')
const MAX_CLIPBOARD = 64 * 1024 // a prompt, never a file's worth
const isFolder = (dir: unknown) => {
  try {
    return typeof dir === 'string' && !!statSync(dir, { throwIfNoEntry: false })?.isDirectory()
  } catch {
    return false // EACCES / EPERM: not a folder we can open
  }
}

// The list as saved, folders that are gone included: a drive plugged back in brings them back.
function savedRecent(): string[] {
  try {
    const list: unknown = JSON.parse(readFileSync(recentFile(), 'utf8'))
    return Array.isArray(list) ? list.filter((d) => typeof d === 'string') : []
  } catch {
    return [] // first launch, or an unreadable list: start without recents
  }
}
const readRecent = () => savedRecent().filter(isFolder)

// File-based hand-off: an agent saves a Scene, the viewer reloads it. The old Project's watch stops first.
function useProject(win: BrowserWindow, dir: string) {
  stopWatch()
  const watched = resolve(dir)
  projectDir = watched
  opens++
  void tools.begin() // fetched while the user answers the first questions, so nobody has to wait
  const tell = (channel: string) => (news: unknown) => win.isDestroyed() || win.webContents.send(channel, news)
  openUndoList(watched, tell('project:undo-names'), tell('project:lost-edits'))
  void lookOutside(watched)
  void words.look()
  // Claude checks this file names the folder it works in before any job (ADR 0005). The Project still opens without it.
  writeSession(sessionFile(), watched).catch((e) => console.error('[kapecut] could not write the Session file:', e))
  stopWatch = watchProject(watched, (file) => {
    if (file === 'project.json' || file === '.kapecut/footage.json' || /^footage\/[^/]+$/.test(file)) void words.look() // captions turned on, another clip or sound, or another file under its name (#120)
    // The app's own notes.json writes never reach the page, so they reload nothing (no loop with Claude's writes).
    if (file === 'notes.json' && ownNotesWrite(watched)) return
    if (file === 'project.json' || file === 'edits.json') {
      if (ownWrite(join(watched, file))) return // the Timeline's own edits
      void lookOutside(watched)
    }
    // The activity log (ADR 0010) is no file of the film: only the Crew hears of it, and reads what was added.
    if (file === ACTIVITY) return void (win.isDestroyed() || win.webContents.send('activity-added'))
    if (file.startsWith(`${FILM}/`) || file.startsWith(`${WAVES}/`) || file.startsWith(`${SMALL}/`)) return // what KapeCut keeps of a film in the making (#118), of voices and of pictures
    // The rest of the app's own writes: temp files, Note pictures, an Export's or a Style copy's scratch. Not Claude activity (ADR 0005).
    if (ownTemp(file) || /^notes\/note-\d+\.png$/.test(file) || /(^|\/)\.kapecut-(export|style)-/.test(file)) return
    // An Export's MP4 saved in the Project: Files lists it, but it is the app's own (own = true, not Claude activity).
    if (!win.isDestroyed()) win.webContents.send('file-saved', file, ownLanded(join(watched, file)), ownCopy(join(watched, file)), asked.has(sameName(file)))
  })
}

// The Agent KapeCut started, if any (ADR 0016). It works on the open Project only.
let agent: ReturnType<typeof handleAgent> | undefined
// The study of the video to follow (#117), which measures it and has the Agent describe it.
let studying: ReturnType<typeof handleStudy> | undefined
// Connect your AI (#112), while it installs or signs in.
let connecting: ReturnType<typeof handleConnect> | undefined

// KAPECUT_TRUST=1 (the e2e tests and shots, never the installed app): no folder is asked about.
const known = knownProjects(join(app.getPath('userData'), 'known-projects.json'), savedRecent)
const asksNobody = !app.isPackaged && process.env.KAPECUT_TRUST === '1'
/** Whether this folder may be opened (ADR 0024). A film KapeCut does not know is asked about first, once: until then nothing of it is read by the page or the AI. */
async function mayOpen(win: BrowserWindow, dir: string) {
  if (known.has(dir)) return true
  if (holdsFilm(dir) && !asksNobody && (await dialog.showMessageBox(win, trustQuestion(dir, await waitingAsk(dir)))).response !== 1) return false
  known.add(dir)
  return true
}

// A fresh page per Project, so nothing of the old one (Scene frame, transport, listeners) survives.
async function openProject(win: BrowserWindow, dir: string) {
  if (!passed) return 'Install what the Setup window lists first'
  if (!isFolder(dir)) return `${dir} is not a folder KapeCut can open`
  if (!(await mayOpen(win, dir))) return
  if (agent && !(await agent.leave())) return 'Your AI is still working on this film'
  await studying?.stop()
  useProject(win, dir)
  try {
    writeFileSync(recentFile(), JSON.stringify(addRecent(savedRecent(), projectDir!)))
  } catch (e) {
    console.error('[kapecut] could not save recent Projects:', e) // the Project still opens
  }
  win.webContents.reload()
}

// The Templates the app ships, one folder each, beside the Agent's instructions and unpacked like them (ADR 0011).
// KAPECUT_TEMPLATES (set by the e2e tests and shots) names another folder of them.
// The user's own (#85) are in app data: outside every Project, and no update touches them.
const templates = {
  shipped: resolve(process.env.KAPECUT_TEMPLATES || join(__dirname, '../../skills/templates')),
  own: join(app.getPath('userData'), 'templates'),
}

// ffmpeg and ffprobe (#121). KAPECUT_TOOLS_SOURCE (the tests and shots, never the installed app): where to fetch them instead, so no test
// loads the real ones; none: as if there were none for this computer; ignoreOwn: as if the user had none.
const test = !app.isPackaged && process.env.KAPECUT_TOOLS_SOURCE ? (JSON.parse(process.env.KAPECUT_TOOLS_SOURCE) as Source & { none?: boolean; ignoreOwn?: boolean }) : undefined
const toolsSource = test ? (test.none ? undefined : test) : sourceFor()
const tools = videoTools({
  dir: join(app.getPath('userData'), 'video-tools'),
  source: toolsSource,
  licences: join(__dirname, '../../resources/licences'),
  fetch: (url, init) => ownSession().fetch(String(url), init),
  online: () => net.isOnline(),
  tell: (state) => BrowserWindow.getAllWindows().forEach((w) => w.isDestroyed() || w.webContents.send('video-tools:news', state)),
  ignoreOwn: test?.ignoreOwn,
})
// What hears speech, for captions (#120). KAPECUT_SPEECH_SOURCE (the tests and shots, never the installed app): the files to fetch instead.
const toPage = (channel: string, ...news: unknown[]) => BrowserWindow.getAllWindows().forEach((w) => w.isDestroyed() || w.webContents.send(channel, ...news))
const speechFiles = !app.isPackaged && process.env.KAPECUT_SPEECH_SOURCE ? (JSON.parse(process.env.KAPECUT_SPEECH_SOURCE) as Fixed[]) : speechFor()
const speechDir = join(app.getPath('userData'), 'speech')
const speech = speechTools({
  dir: speechDir,
  files: speechFiles,
  licences: join(__dirname, '../../resources/licences/speech'),
  fetch: (url, init) => ownSession().fetch(String(url), init),
  online: () => net.isOnline(),
  tell: () => words.tell(),
})
const ears = earsProcess(() => ({ engine: join(speechDir, speechFiles?.[0].name ?? ENGINE[0]), model: join(speechDir, MODEL), voice: join(speechDir, VOICE) }))
const words = captionWords({
  project: () => projectDir,
  tools: speech,
  bytes: (speechFiles ?? []).reduce((sum, f) => sum + f.bytes, 0),
  video: tools.ready,
  ...ears,
  tell: (news) => toPage('captions:news', news),
  heard: () => toPage('captions:heard'),
  turned: () => toPage('file-saved', 'project.json', false, false),
})
function handleCaptions() {
  handle('captions:state', () => words.state())
  handle('captions:begin', () => words.answer(true))
  handle('captions:stop', () => words.answer(false, true))
  handle('captions:seen', () => words.seen())
}

function handleVideoTools() {
  handle('video-tools:state', () => tools.state())
  handle('video-tools:begin', () => tools.begin())
  handle('video-tools:stop', () => tools.stop())
  handle('video-tools:about', (_e, what: unknown) => {
    if (what === 'licence' || what === 'source') void shell.openExternal(ABOUT[what])
  })
  handle('tools:media', async () => {
    const found = await mediaChecks()
    if (found.ffmpeg && found.ffprobe) return found
    await tools.look() // taken off the computer since KapeCut opened
    await tools.begin() // the page hears of it and waits
    return mediaChecks()
  })
}

const decoded = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
/** Where a file of the open Project is served from, by its path in a URL. A Scene's own kc-parts.js is there for when it is opened alone; here it always gets this KapeCut's (ADR 0015). */
const projectFile = (path: string) => (path.endsWith('/kc-parts.js') ? join(SKILL_FROM, 'kc-parts.js') : projectDir && fileUnder(projectDir, path))
async function serve(req: Request) {
  const { pathname, search, searchParams } = new URL(req.url)
  const template = serveTemplates(templates, pathname, req.headers.get('range'))
  if (template) return template
  const devUrl = process.env.ELECTRON_RENDERER_URL
  const inProject = pathname.startsWith('/project/')
  if (inProject) asked.add(sameName(decoded(pathname.slice('/project/'.length))))
  // Vite answers a stylesheet with CSS only when Accept says text/css, else with a JS module. Forwarding every header breaks the page load.
  if (!inProject && devUrl)
    return net.fetch(devUrl + pathname + search, { headers: { accept: req.headers.get('accept') ?? '*/*' } })
  const file = inProject ? projectFile(pathname.slice('/project'.length)) : fileUnder(rendererDir, pathname)
  const notFound = () => new Response('Not found', { status: 404 })
  // net.fetch rejects on a missing file; turn that into a 404 the page can read. One that is there but cannot be read (a
  // folder, locked mid-write) is a 500, so a Project with a project.json never looks like Set-up state.
  const failed = () => (existsSync(file!) ? new Response('Cannot read', { status: 500 }) : notFound())
  if (!file) return notFound()
  // Some seconds of a clip's voice (voices.ts).
  if (inProject && /\.voice\.flac$/.test(pathname) && searchParams.has('from')) {
    const cut = await flacPart(file, Number(searchParams.get('from')), Number(searchParams.get('to')))
    return cut ? new Response(new Uint8Array(cut.data), { headers: { 'x-from': String(cut.at), 'cache-control': 'no-store' } }) : failed()
  }
  // Part of a long Video file (kc-video.ts).
  const part = inProject && (await ranged(file, req.headers.get('range')))
  if (part) return part
  const res = net.fetch(pathToFileURL(file).href)
  if (!inProject) return res.catch(failed)
  // Claude edits Project files under the open page: a reloaded Scene must refetch its shared kc.js, never reuse it (#115).
  // Audio is refetched too, as loadAudio already asks with cache: 'no-store'.
  return res.then((r) => {
    const headers = new Headers(r.headers)
    headers.set('cache-control', 'no-store')
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers })
  }, failed)
}

// The Setup window's skill check (#89): the repo's copy against Claude Code's, both fixed here, never from the page.
// The prompts point every Agent at this copy: the repo's in dev, the install folder's when packaged (ADR 0008).
// shortcut: a quarantined Mac app run outside Applications is translocated to a temp path that goes when it quits;
// install-mac.sh puts it in /Applications unquarantined. Warn in Setup if users hit it.
// out/main/ -> repo root: the installer keeps that layout, unpacked (package-files.test.ts), like the icon.
const SKILL_FROM = join(__dirname, '../../skills/kapecut')
const skillTo = () => join(homedir(), '.claude', 'skills', 'kapecut') // per call: USERPROFILE / HOME decide it
// Until every check passes no Project opens, here as well as in the page (the launch one waits in onPass).
let passed = false
let onPass = () => {} // runs once, on the first pass
async function checks() {
  await tools.look() // first: it decides which ffmpeg the checks find
  const found = await runChecks(SKILL_FROM, skillTo(), !!toolsSource)
  if (!passed && allPass(found)) (passed = true), onPass() // once in, in: Export's own ffmpeg check never shuts Projects
  return found
}

// No path from the page: notes.json, notes/note-<n>.png, project.json's audio, platforms, markers and Scene lists and edits.json (and their undo) in the open Project, and its file list.
function handleProjectFiles() {
  const dir = () => projectDir ?? Promise.reject(new Error('No Project open'))
  handle('notes:write', async (_e, json: unknown) => writeNotes(await dir(), json))
  handle('notes:image', async (_e, n: unknown, png: unknown) => writeNoteImage(await dir(), n, png))
  handle('files:list', async () => listFiles(await dir()))
  handle('activity:read', (_e, from: unknown) => (projectDir ? readActivity(projectDir, from) : { lines: [], next: 0 }))
  // How the film was made (ADR 0026). dir: the Project the page has open, so that none is written into the next one.
  handle('history:read', () => (projectDir ? readHistory(projectDir) : null))
  handle('history:write', async (_e, of: unknown, json: unknown) => {
    if (of === (await dir())) await writeHistory(await dir(), json)
  })
  handle('project:start', async (_e, choice: unknown) => startProject(await dir(), choice))
  handle('brief:get', () => (projectDir ? readBrief(projectDir) : null))
  // Only what the user tells: which video is followed and whether it was studied is main's to say.
  handle('brief:set', async (_e, told: unknown) => {
    const { way, notes, captions } = (told ?? {}) as Partial<Brief>
    await changeBrief(await dir(), { ...(way !== undefined && { way }), ...(notes !== undefined && { notes }) })
    if (typeof captions === 'boolean') await words.answer(captions)
  })
  handle('project:edit', async (_e, edit: unknown) => {
    if (exporting() && (edit as { to?: { scenes?: unknown } } | null)?.to?.scenes) throw new Error('Change the Scenes once the Export is done')
    return saveEdit(await dir(), edit)
  })
  handle('project:edit-parts', async (_e, edit: unknown) => {
    if (exporting()) throw new Error('Change the Parts once the Export is done')
    return saveHandEdit(await dir(), edit)
  })
  handle('project:lost-edits', () => (projectDir ? lostEdits(projectDir) : []))
  handle('project:keep-outside', async () => keepOutside(await dir()))
  handle('project:put-back', async () => {
    if (exporting()) throw new Error('Put it back once the Export is done')
    return putBack(await dir())
  })
  handle('project:undo-names', () => (projectDir ? undoNames(projectDir) : {}))
  handle('project:take-step', async (_e, way: unknown) => {
    if (way !== 'undo' && way !== 'redo') throw new Error('Only undo or redo')
    if (exporting()) throw new Error(`${way === 'undo' ? 'Undo' : 'Redo'} once the Export is done`)
    return takeStep(await dir(), way)
  })
  // Not while an Export writes its file. The page turns the trash off for the whole Export, from the click on.
  handle('project:delete-scene', async (_e, index: unknown, file: unknown, cut: unknown) => {
    if (exporting()) throw new Error('Delete Scenes once the Export is done')
    return deleteScene(await dir(), index, file, (p) => shell.trashItem(p), cut)
  })
  handle('project:trash-page', async (_e, file: unknown) => {
    if (exporting()) throw new Error('Delete Scenes once the Export is done')
    return trashPage(await dir(), file, (p) => shell.trashItem(p))
  })
  handle('project:move-scene', async (_e, from: unknown, to: unknown) => {
    if (exporting()) throw new Error('Move Scenes once the Export is done')
    return moveScene(await dir(), from, to)
  })
}

let clips: ReturnType<typeof handleFootage>
/** Copies files into the open Project; says what was added and what was refused. */
async function copyAll(all: string[], page: WebContents) {
  const dir = projectDir
  if (!dir) return 'Open a Project folder first, then drop files on it'
  const added: string[] = []
  const refused: string[] = []
  const there: string[] = []
  // The user's clips, pictures, sounds and fonts, or a folder of them, come in as on the new Project's screen (#114); one that is in the Project already is only named, any other kind of file is copied.
  const root = realpathSync(dir) + sep
  const own: string[] = []
  const paths: string[] = []
  for (const path of all) ((await isOwn(path)) && !realpathSync(path).startsWith(root) ? own : paths).push(path)
  const said = own.length ? await clips.take(page, own).then(takenSays, (e: Error) => e.message) : ''
  for (const path of paths) await copyIn(dir, path).then(({ name, copied }) => (copied ? added : there).push(name), (e) => refused.push(e.message))
  return [
    ...(said ? [said] : []),
    ...(added.length ? [`Added ${added.join(', ')}`] : []),
    ...(there.length ? [`Already in the Project: ${there.join(', ')}`] : []),
    ...refused,
  ].join('. ')
}

refusePermissions()
app.whenReady().then(async () => {
  protocol.handle('kapecut', async (req) => withPolicy(await serve(req), process.env.ELECTRON_RENDERER_URL))
  handleProjectFiles()
  handleVideoTools()
  void speech.look().then(words.look)
  handleCaptions()
  handleTemplates(templates, () => projectDir, tools.ready)
  handleReference({ project: () => projectDir, known: [templates.shipped, templates.own], trash: (p) => shell.trashItem(p), busy: exporting, tools })
  clips = handleFootage({ project: () => projectDir, trash: (p) => shell.trashItem(p), busy: exporting, tools })
  // Text only, size capped: the page copies the prompts it builds. Scenes cannot reach the bridge (ADR 0003).
  handle('clipboard:write', (_e, text: unknown) => {
    if (typeof text !== 'string' || text.length > MAX_CLIPBOARD) throw new Error('Nothing to copy, or too much')
    clipboard.writeText(text)
  })
  // The page's first ask gets checks begun now, while the window and page load, so a launch waits on them less.
  let early: Promise<Checks> | null = checks()
  handle('tools', () => {
    const found = early ?? checks()
    early = null
    return found
  })
  handle('tools:passed', () => passed)
  handle('tools:recheck', async () => (await refreshPath(), checks()))
  handle('tools:run', (_e, id: unknown) => runInstall(id))
  handleExport(() => projectDir, () => setMenu(shown)) // Reload is off while one runs
  let settings = readSettings(settingsFile())
  makersFirst(settings.renewed)
  // e2e and shots set KAPECUT_GUIDE_SEEN=1 (scripts/ready-env.mjs): every launch has a fresh profile, so the Guide
  // would open over the editor in each; guide.e2e.ts clears it to test the first launch.
  handle('settings:get', () => ({ ...settings, guideSeen: settings.guideSeen || process.env.KAPECUT_GUIDE_SEEN === '1', ...(process.env.KAPECUT_HIDDEN === '1' && process.env.KAPECUT_CREW_SOUNDS !== '1' && { hushed: true as const }) })) // hushed: a hidden run is never heard
  // The window's ground before CSS paints: kept on the theme's --bg, also when System follows an OS change. Glass (#20)
  // blurs the desktop behind a clear ground, switched live: Windows acrylic, Mac vibrancy, none on Linux.
  // Off where the OS cannot blur or the user asked for less transparency: there Glass is solid ink. Set on a change only.
  let blurring = false
  const paintGround = () => {
    if (win.isDestroyed()) return
    const blur = settings.theme === 'glass' && blurs() && !nativeTheme.prefersReducedTransparency
    if (blur !== blurring) {
      blurring = blur
      if (process.platform === 'win32') win.setBackgroundMaterial(blur ? 'acrylic' : 'none')
      if (process.platform === 'darwin') win.setVibrancy(blur ? 'under-window' : null)
    }
    win.setBackgroundColor(ground(settings.theme, nativeTheme.shouldUseDarkColors, blur)) // after the material, which sets its own
  }
  nativeTheme.on('updated', paintGround)
  // In memory first, so a second change made while the first is still writing builds on it (idle minutes then theme).
  // A failed write puts the old value back, unless a later change has already replaced it.
  const save = (next: Settings) => {
    const before = settings
    settings = next
    return writeSettings(settingsFile(), next).catch((e) => {
      if (settings === next) settings = before
      throw e
    })
  }
  handle('settings:idle-minutes', async (_e, n: unknown) => (await save(withIdleMinutes(settings, n))).idleMinutes) // refuses all but 1 to 120
  handle('settings:theme', async (_e, t: unknown) => {
    const { theme } = await save(withTheme(settings, t)) // refuses a theme not in Theme
    paintGround()
    return theme
  })
  handle('settings:live-cursors', async (_e, on: unknown) => !(await save(withLiveCursors(settings, on))).cursorsOff) // the Crew menu (#76)
  handle('settings:live-build', async (_e, on: unknown) => !(await save(withLiveBuild(settings, on))).liveBuildOff) // Settings > General (ADR 0022)
  handle('settings:crew-sounds', async (_e, on: unknown) => !(await save(withCrewSounds(settings, on))).crewSoundsOff) // the Crew menu (ADR 0026)
  handle('settings:snapping', async (_e, on: unknown) => !(await save(withSnapping(settings, on))).snappingOff) // the Timeline's Snap button (#95)
  handle('settings:safe-zone', async (_e, on: unknown) => (await save(withSafeZone(settings, on))).safeZone === true) // the toggle by the Stage (#88)
  // The Guide opened by itself once (#27): never again.
  handle('settings:guide-seen', async () => (await save({ ...settings, guideSeen: true })).guideSeen)
  // Read in step by the preload, so the page has its theme before it first paints (#114).
  on('settings:theme-now', (e) => (e.returnValue = settings.theme))

  // e2e and shots set KAPECUT_HIDDEN=1: see-through, click-through, shown without focus, so a run never covers or steals
  // from the user's work. Shown, as one left hidden stalls screenshots; on screen, as off it a resize gets a wrong inset.
  const hidden = process.env.KAPECUT_HIDDEN === '1'
  // The Mac Dock ignores the window icon and shows the running bundle's: Electron.app in dev and e2e.
  if (process.platform === 'darwin') app.dock?.setIcon(join(__dirname, '../../resources/logo/kapecut-512.png'))
  const win = new BrowserWindow({
    ...(hidden && { show: false, opacity: 0, type: 'toolbar' }), // toolbar: no taskbar or Alt+Tab entry
    width: 1280,
    height: 900,
    // The smallest window the layout is tested at (layout and files e2e): narrower, the viewer's transport clips.
    // 600 high fits a 1920x1080 laptop at 150% (1280x672 under the taskbar, #52).
    minWidth: 1000,
    minHeight: 600,
    backgroundColor: ground(settings.theme, nativeTheme.shouldUseDarkColors),
    // The header is the title bar (drag region) with the app's own window buttons. The application menu (menu.ts)
    // is hidden with the frame but on a Mac, and its undo / copy / paste / reload / devtools shortcuts work everywhere.
    titleBarStyle: 'hidden',
    // macOS keeps its traffic lights on a hidden title bar: at the header's inset (14 px, --header-pad in
    // tokens.css) and centred in its 40 px, while the app hides its own buttons (app.css, data-platform from the preload).
    // active: Glass's vibrancy stays blurred while another app has focus.
    ...(process.platform === 'darwin' && { trafficLightPosition: { x: 14, y: 13 }, visualEffectState: 'active' }),
    title: 'KapeCut',
    // Window and taskbar icon (docs/design/logo.md). The .ico carries the hand-checked 16-48 px sizes, a PNG would be
    // shrunk from 256. out/main/ -> repo root, in dev and in the build.
    icon: join(__dirname, '../../resources/logo', process.platform === 'win32' ? 'kapecut.ico' : 'kapecut-256.png'),
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  })
  editor = win
  paintGround() // Glass blurs from the first frame
  // The page's menus as the native menu (#67), again on every change; until the page is up, only what main has itself.
  let shown: MenuModel = []
  let sheet = false // a Mac's open or save panel is over the window: Undo is for the text typed there
  const setMenu = (model: MenuModel) => {
    shown = model
    Menu.setApplicationMenu(
      Menu.buildFromTemplate(
        menuTemplate(model, process.platform === 'darwin', (id, arg, byKey) => !win.isDestroyed() && win.webContents.send('menu:run', id, arg, byKey), sheet, exporting()),
      ),
    )
  }
  setMenu([])
  win.on('sheet-begin', () => ((sheet = true), setMenu(shown)))
  win.on('sheet-end', () => ((sheet = false), setMenu(shown)))
  handle('menu:set', (_e, model: MenuModel) => setMenu(model))
  handle('menu:edit', (_e, role: EditRole) => {
    if (EDIT_ROLES.includes(role)) win.webContents[role]()
  })
  // Page zoom stays 1 (#52): zoomed, the panels left the picture no room, and Chromium kept the zoom in the profile.
  // The menu has no zoom items; Electron leaves Ctrl+wheel and pinch to the page, whose Timeline zooms itself.
  win.webContents.on('did-navigate', () => win.webContents.setZoomFactor(1)) // before the page lays out at a saved zoom
  win.on('focus', paintGround) // nativeTheme sends no event when the OS's reduce transparency setting changes
  // Scenes share the app page's origin: none may send the window off it or open another one with a fresh bridge (#126).
  win.webContents.on('will-navigate', (e) => !isAppPage(e.url) && e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // A top URL changed some other way (a Scene's history.replaceState, then a reload) goes back to the app page.
  const back = (url: string) => !isAppPage(url) && void win.loadURL(APP_URL)
  win.webContents.on('did-navigate', (_e, url) => back(url))
  win.webContents.on('did-navigate-in-page', (_e, url, isMainFrame) => isMainFrame && back(url))
  if (hidden) {
    win.setIgnoreMouseEvents(true)
    // On a Mac the user's own mouse passing over still reaches the page: as a leave, or, as it comes in, as a move with no
    // button. Either takes the pointer from a test's drag, which then does nothing. The tests' own mouse never leaves, and
    // its moves name the button it holds.
    let held = false
    win.webContents.on('before-mouse-event', (e, { type, button }) => {
      if (type === 'mouseDown' || type === 'mouseUp') held = type === 'mouseDown'
      else if (type === 'mouseLeave' || (type === 'mouseMove' && held && (button as string) === 'none')) e.preventDefault()
    })
    win.showInactive()
  }
  handle('window:minimize', () => win.minimize())
  handle('window:toggle-maximize', () => (win.isMaximized() ? win.unmaximize() : win.maximize()))
  handle('window:close', () => win.close())
  // An Export would be lost: one question for the window and for the whole app, whichever way it goes.
  const gate = askClose({ exporting, ask: async () => (await dialog.showMessageBox(win, closeQuestion(agent?.working()))).response === 0 })
  win.on('close', (e) => gate.leaving(e, () => win.close()))
  app.on('before-quit', (e) => gate.leaving(e, () => app.quit()))
  powerMonitor.on('shutdown', gate.shutdown) // a Mac and Linux, before they ask the app to quit
  win.on('session-end', gate.shutdown) // Windows
  handle('window:is-maximized', () => win.isMaximized())
  // Also on a double-click of the header or a drag to the screen edge, so the button's icon always matches.
  const sendMaximized = (maximized: boolean) => !win.isDestroyed() && win.webContents.send('window:maximized', maximized)
  win.on('maximize', () => sendMaximized(true))
  win.on('unmaximize', () => sendMaximized(false))
  // macOS full screen hides the traffic lights, so the header drops the room it keeps for them (app.css). Read in step
  // at first paint too, as a Project switch reloads the page.
  const sendFullScreen = (on: boolean) => !win.isDestroyed() && win.webContents.send('window:full-screen', on)
  win.on('enter-full-screen', () => sendFullScreen(true))
  win.on('leave-full-screen', () => sendFullScreen(false))
  on('window:full-screen-now', (e) => (e.returnValue = win.isFullScreen()))
  handleUpdates(win.webContents)
  handleAhead(win.webContents, {
    project: () => projectDir,
    serve: async (req) => withPolicy(await serve(req), process.env.ELECTRON_RENDERER_URL),
    fileOf: (file) => projectFile(`/${file.split('/').map(encodeURIComponent).join('/')}`),
  })
  const page = askPage(win.webContents, () => agent?.stopping(), exporting)
  agent = handleAgent({
    project: () => projectDir,
    data: app.getPath('userData'),
    reads: [SKILL_FROM],
    tell: (news) => win.isDestroyed() || win.webContents.send('agent:news', news),
    ask: async (name) => {
      const ask: Electron.MessageBoxOptions = { type: 'question', buttons: ['Stop and close', 'Keep working'], defaultId: 1, cancelId: 1, message: `${name} is still working on this film. Stop it and close the film?`, detail: 'What it finished is kept.' }
      return (await dialog.showMessageBox(win, ask)).response === 0
    },
    studying: () => !!studying?.busy(),
    skill: SKILL_FROM,
    page,
    // The words of the clips are the AI's to read: they get a minute, and come by themselves when they need longer.
    heard: async (stop) => (await words.want(), words.soon(60_000, stop)),
    refused: () => words.refuse(),
    told: (asks) => win.isDestroyed() || win.webContents.send('agent:asks', asks),
    edited: () => win.isDestroyed() || win.webContents.send('file-saved', 'edits.json', false, false),
  })
  studying = handleStudy({ project: () => projectDir, agents: agent, tell: (study) => win.isDestroyed() || win.webContents.send('study:news', study), tools: (signal) => (void words.want(), tools.ready(signal)) })
  connecting = handleConnect({
    picked: () => settings.agent,
    pick: (agent) => save({ ...settings, agent }).catch((e) => console.error('[kapecut] could not save which AI is used:', e)),
    renewed: (renewed) => save({ ...settings, renewed }).catch((e) => console.error('[kapecut] could not save which AI was renewed:', e)),
    online: () => net.isOnline(),
    tell: (p) => win.isDestroyed() || win.webContents.send('connect:progress', p),
    done: () => hidden || win.isDestroyed() || (win.show(), app.focus({ steal: true })),
  })
  win.webContents.on('did-navigate', () => void connecting?.stop()) // its dialog went with the page
  // KAPECUT_PROJECT (set by the e2e tests) wins over the last opened Project.
  const start = [process.env.KAPECUT_PROJECT, readRecent()[0]].find(isFolder)
  if (start && start === process.env.KAPECUT_PROJECT) known.add(start) // whoever starts KapeCut with it said so
  // One that is not known any more (another folder has its name now) waits for the answer, with no Project open.
  if (start) onPass = () => (known.has(start) ? useProject(win, start) : void openProject(win, start))
  // Update replaces the folder whole and the user may have edited their copy, so main asks, whatever the page did.
  handle('tools:install-skill', async () => {
    const ask: Electron.MessageBoxOptions = { type: 'question', buttons: ['Update', 'Cancel'], defaultId: 1, cancelId: 1, message: "Replace your ~/.claude/skills/kapecut with this KapeCut's copy?", detail: 'Your changes to it are lost.' }
    const state = skillState(SKILL_FROM, skillTo())
    if (state === 'missing' || (state === 'outdated' && (await dialog.showMessageBox(win, ask)).response === 0)) installSkill(SKILL_FROM, skillTo())
    return checks()
  })
  win.on('closed', () => (stopWatch(), nativeTheme.off('updated', paintGround)))
  handle('project:state', () => ({ current: projectDir, recent: readRecent(), session: sessionFile(), skill: join(SKILL_FROM, 'SKILL.md'), opened: opens }))
  // A drop on the window: one folder opens as a Project (unless an Export runs), files are copied into the open one. The
  // paths come from the preload, which takes them from a real OS drop only (ADR 0004).
  handle('project:drop', (_e, paths: unknown, mayOpen: unknown) => {
    let drop: ReturnType<typeof readDrop>
    try {
      drop = readDrop(paths)
    } catch (e) {
      return (e as Error).message
    }
    if ('copy' in drop) return copyAll(drop.copy, win.webContents)
    return mayOpen === true ? openProject(win, drop.open) : 'Cancel the Export before opening another Project'
  })
  handle('project:open-recent', (_e, dir: string) =>
    readRecent().includes(dir) ? openProject(win, dir) : `${dir} is not a recent Project`,
  )
  // Off the list only: the folder is never touched, and an open Project stays open (#18). Resolves to the new list.
  handle('project:remove-recent', (_e, dir: unknown) => {
    const recent = removeRecent(savedRecent(), dir) // the saved list, so no other entry goes with it
    writeFileSync(recentFile(), JSON.stringify(recent))
    return recent.filter(isFolder)
  })
  handle('project:choose', async () => {
    const pick = await dialog.showOpenDialog(win, { title: 'Open a Project folder', properties: ['openDirectory'] })
    if (!pick.canceled && pick.filePaths[0]) return openProject(win, pick.filePaths[0])
  })
  // A new Project needs no folder of the user's choosing: one in Videos (Movies on a Mac). Its page then asks the rest (#113).
  handle('project:new', () => openProject(win, newFolder(join(app.getPath('videos'), 'KapeCut'))))
  // The keyboard's way to add Files: the same copy as a drop.
  handle('files:choose', async () => {
    const pick = await dialog.showOpenDialog(win, { title: 'Add files to the Project', properties: ['openFile', 'multiSelections', ...(process.platform === 'darwin' ? (['openDirectory'] as const) : [])] })
    return pick.canceled || !pick.filePaths.length ? '' : copyAll(pick.filePaths, win.webContents)
  })
  await shutIn(win.webContents)
  win.loadURL(APP_URL)
})

app.on('window-all-closed', () => app.quit())
let kept = false
// With KapeCut closed no Project is open: Claude finds no Session file and stops, instead of trusting the last one.
app.on('will-quit', (e) => {
  // The Agent and all it started end first: they would go on writing with nobody watching. Then this runs again.
  if (agent?.busy() || studying?.busy() || connecting?.busy() || tools.busy() || words.busy() || speech.busy()) {
    e.preventDefault()
    return void Promise.all([studying?.stop(), agent?.stop(), connecting?.stop(), tools.stop(), words.stop()]).finally(() => setTimeout(() => app.quit())) // not at once, as below
  }
  // The last words of the notes, a clip on its way and an Export: stopped, and what they left half gone.
  if (!kept) {
    e.preventDefault()
    return void Promise.race([Promise.all([saved(), clips?.ended(), endExport()]), new Promise((r) => setTimeout(r, 3000))]).finally(() => ((kept = true), setTimeout(() => app.quit()))) // not at once: Electron passes over a quit asked for inside this one
  }
  try {
    rmSync(sessionFile(), { force: true })
  } catch (e) {
    console.error('[kapecut] could not remove the Session file:', e)
  }
})
