import { app, BrowserWindow, clipboard, dialog, Menu, nativeImage, nativeTheme, net, powerMonitor, protocol, safeStorage, shell, type WebContents } from 'electron'
import { existsSync, realpathSync, rmSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { handleAgent } from './agent-bridge'
import { accountsNow, agyLives } from './agents'
import { noScenes, sizeOf, waitingAsk } from './film/files'
import { askPage } from './film/page'
import { accounts } from './accounts'
import { handleConnect } from './connect-bridge'
import { Refused, tryKey, type Fetch } from './key/chat'
import { toolsFor } from './key/files'
import { keyStore, type Box, type Service } from './key/store'
import { keyModels } from './key/take'
import { keyWindow } from './key/window'
import { elevenLabs, NoVoice } from './voice/elevenlabs'
import { musicDown } from './music-down/film-music'
import { filmSounds } from './soft-sounds/film-sounds'
import { filmVoice } from './voice/film-voice'
import { handleVoice, type VoiceKey } from './voice-bridge'
import { answerInStep, APP_URL, handle, isAppPage, tell } from './app-sender'
import { handleAhead } from './ahead-window'
import { fileUnder } from './file-under'
import { holdsFilm, knownProjects, trustQuestion } from './trust'
import { ownSession, refusePermissions, shutIn, withPolicy } from './outside'
import { openWeb } from './hands/web-window'
import { watchProject } from './watch-project'
import { savedNews } from './saved-news'
import { askClose, closeQuestion } from './ask-close'
import { endExport, exporting, handleExport } from './export'
import { modelChoices } from './models'
import { EDIT_ROLES, menuTemplate, type EditRole, type MenuModel } from './menu'
import { addRecent, RECENT, recentProjects, removeRecent } from './recent-projects'
import { handleHome } from './home/home-ipc'
import { handleBrands } from './brand/brand-ipc'
import { brandOf } from './brand/files'
import { readActivity } from './activity-file'
import { ACTIVITY } from '../renderer/crew/activity'
import { ownNotesWrite, writeNoteImage, writeNotes } from './notes-files'
import { ownCopy, ownLanded, ownWrite } from './owned-writes'
import { withAddress } from './own-page'
import { closeUndoList, copyIn, deleteScene, giveBrand, keepOutside, listFiles, lookOutside, lostEdits, moveScene, openUndoList, putBack, putIn, swapClip, readDrop, saveEdit, saveHandEdit, takeStep, trashPage, undoNames } from './project-files'
import { filmsFolder } from './films-folder'
import { newFolder, startProject } from './new-project'
import { changeBrief, readBrief, saved } from './brief'
import { isOwn, keepCutOut, readCutOuts, readFootage } from './footage'
import { handleFootage } from './footage-ipc'
import { flacPart } from './flac-part'
import { ranged } from './ranged'
import { readHistory, writeHistory } from './build-history'
import { captionWords } from './captions'
import { MB } from '../renderer/captions/says'
import { earsProcess } from './ears-process'
import { pauseFinder } from './pauses'
import { detectorOf, ENGINE, MODEL, speechFor, speechTools, VOICE } from './speech-tools'
import type { Fixed } from './fetched'
import { handleReference } from './reference-ipc'
import { handleStudy } from './study-ipc'
import { takenSays } from '../renderer/footage/footage'
import type { News } from '../renderer/bridge'
import type { Brief } from '../renderer/new-project/brief'
import type { SpeechNow } from '../renderer/viewer/loud'
import type { Voice } from '../renderer/voice/voice'
import { cutOuts } from './cut-out'
import { CUT_OUT, cutOutTools } from './cut-out-tools'
import { cutOutWindow } from './cut-out-window'
import { clearSession, writeSession } from './session-file'
import { servePack } from './pack-bridge'
import { handleSkills } from './skills-bridge'
import { handleTemplates, serveTemplates } from './template-bridge'
import { updateMemory } from './update-memory'
import { handleUpdates } from './updates'
import { orderOf, withNext, type NextAis } from './next-ai'
import { blurs, ground, readSettings, withIdleMinutes, withSwitch, withTheme, writeSettings, type Settings } from './settings'
import { switches } from './switches'
import { runInstall } from './terminal'
import { ABOUT, sourceFor, videoTools, type Source } from './video-tools'
import { gettingReady, readSample } from './getting-ready'
import { allPass, installSkill, makersFirst, mediaChecks, refreshPath, runChecks, skillState, withInstallDirs, withWindowsInstallDirs, type Checks } from './setup-checks'

process.env.PATH = process.platform === 'win32' ? withWindowsInstallDirs(process.env.PATH ?? '', process.env) : withInstallDirs(process.env.PATH ?? '', homedir())
// Windows looks for a program in the working folder before PATH. Off, so that a Project holding its own ffmpeg.exe never gets it run.
process.env.NoDefaultCurrentDirectoryInExePath = '1'
// Chromium lets one window hold 16 drawings on the graphics card and quietly takes the oldest away. An Export opens every Scene a second time, so a film of 12 such Scenes lost its Stage.
app.commandLine.appendSwitch('max-active-webgl-contexts', '64')

// One KapeCut for each user data folder: two on one Project would start two AIs in it. A second start brings the first window forward. A dev build shares
// that folder with an installed KapeCut and is there to run beside it, so it takes no part, unless it was given a folder of its own (the tests, the shots).
if ((app.isPackaged || app.commandLine.hasSwitch('user-data-dir')) && !app.requestSingleInstanceLock()) app.exit() // at once: quitting would take the first one's Session file away
let editor: BrowserWindow | undefined // the one window the user sees; a check of the film has a hidden one beside it (film/look-window.ts)
app.on('second-instance', () => {
  const win = editor
  if (!win || win.isDestroyed()) return app.relaunch() // it is closing: a new one opens once it is gone
  if (win.isMinimized()) win.restore()
  if (switches.KAPECUT_HIDDEN !== '1') win.show(), win.focus()
})

// The app page and the Project's Scenes share one origin so the viewer can call renderAt() inside the Scene frame.
protocol.registerSchemesAsPrivileged([
  { scheme: 'kapecut', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

// The open Project folder, or null. Every /project/ URL is served from it, so switching re-points the path guard too.
let projectDir: string | null = null
// Every /project/ file a page has asked for, there or not: saving any other changes no Scene. ?only-read: the editor looks into it, and no Scene is made of it. Never emptied, as a page opened again may take a file from its cache.
const asked = new Set<string>()
const sameName = (file: string) => file.normalize().toLowerCase() // as a Mac and Windows find them
let opens = 0 // which open of a Project this is: the page's own reloads keep it, opening a Project again does not
let stopWatch = () => {}
const rendererDir = join(__dirname, '../renderer')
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

const recent = recentProjects(join(app.getPath('userData'), 'recent-projects.json'))
const readRecent = () => recent.saved().filter(isFolder)
const recentNow = () => readRecent().slice(0, RECENT)

// File-based hand-off: an agent saves a Scene, the viewer reloads it. The old Project's watch stops first.
function useProject(win: BrowserWindow, dir: string) {
  stopWatch()
  void home?.rest() // no still of another film is made meanwhile
  const watched = resolve(dir)
  projectDir = watched
  opens++
  void tools.begin() // fetched while the user answers the first questions, so nobody has to wait
  const page = win.webContents // main may have news once the window is gone, and with it win.webContents
  openUndoList(watched, (names) => tell(page, 'project:undoNames', names), (lost) => tell(page, 'project:lostEdits', lost), () => tell(page, 'fileSaved', savedNews('edits.json', 'user')!))
  void lookOutside(watched)
  void words.look()
  void cutting?.opened(watched)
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
    if (file === ACTIVITY) return tell(page, 'activity:added')
    const path = join(watched, file)
    const news = savedNews(file, ownLanded(path) ? 'kapecut' : ownCopy(path) ? 'user' : 'ai', asked.has(sameName(file)))
    if (news) tell(page, 'fileSaved', news)
  })
}

// Home (ADR 0034): the films, while none is open.
let home: ReturnType<typeof handleHome> | undefined
// The Agent KapeCut started, if any (ADR 0016). It works on the open Project only.
let agent: ReturnType<typeof handleAgent> | undefined
// The study of the video to follow (#117), which measures it and has the Agent describe it.
let studying: ReturnType<typeof handleStudy> | undefined
// Connect your AI (#112), while it installs or signs in.
let connecting: ReturnType<typeof handleConnect> | undefined
// The newer version a Mac gets for itself (ADR 0006).
let updating: ReturnType<typeof handleUpdates> | undefined

// KAPECUT_TRUST=1 (the e2e tests and shots): no folder is asked about.
const known = knownProjects(join(app.getPath('userData'), 'known-projects.json'), recent.saved)
const asksNobody = switches.KAPECUT_TRUST === '1'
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
  await cutting?.leave()
  await recent.change((list) => addRecent(list, resolve(dir))).catch((e) => console.error('[kapecut] could not save recent Projects:', e)) // the Project still opens
  void home?.opened(resolve(dir))
  useProject(win, dir)
  win.webContents.reload()
}

let left: Promise<unknown> = Promise.resolve() // settles once nothing more is written into the film that was open
/** Closes the open Project and shows Home. Resolves to why not. */
async function closeProject(win: BrowserWindow) {
  if (exporting()) return 'Cancel the Export before you leave the film'
  if (agent && !(await agent.leave())) return 'Your AI is still working on this film'
  await studying?.stop()
  await cutting?.leave()
  stopWatch()
  stopWatch = () => {}
  projectDir = null
  opens++
  left = Promise.allSettled([left, closeUndoList(), saved(), clips.ended(), words.look(), clearSession(sessionFile())])
  win.webContents.reload()
}

// The Templates the app ships, one folder each, beside the Agent's instructions and unpacked like them (ADR 0011).
// KAPECUT_TEMPLATES (set by the e2e tests and shots) names another folder of them.
// The user's own (#85) are in app data: outside every Project, and no update touches them.
const templates = {
  shipped: resolve(switches.KAPECUT_TEMPLATES || join(__dirname, '../../skills/templates')),
  own: join(app.getPath('userData'), 'templates'),
}

// The user's Brands (ADR 0041), beside them.
const brands = handleBrands(join(app.getPath('userData'), 'brands'), async () => projectDir ?? Promise.reject(new Error('No Project open')))

/** For news that may come before there is a window. */
const toPage = <C extends keyof News>(channel: C, ...news: News[C]) => {
  if (editor && !editor.isDestroyed()) tell(editor.webContents, channel, ...news)
}

// ffmpeg and ffprobe (#121). KAPECUT_TOOLS_SOURCE (the tests and shots): where to fetch them instead, so no test
// loads the real ones; none: as if there were none for this computer; ignoreOwn: as if the user had none.
const test = switches.KAPECUT_TOOLS_SOURCE ? (JSON.parse(switches.KAPECUT_TOOLS_SOURCE) as Source & { none?: boolean; ignoreOwn?: boolean }) : undefined
const toolsSource = test ? (test.none ? undefined : test) : sourceFor()
const tools = videoTools({
  dir: join(app.getPath('userData'), 'video-tools'),
  source: toolsSource,
  licences: join(__dirname, '../../resources/licences'),
  fetch: (url, init) => ownSession().fetch(String(url), init),
  online: () => net.isOnline(),
  tell: (state) => (toPage('videoTools:news', state), ready?.heard()),
  ignoreOwn: test?.ignoreOwn,
})
// What must work before a film is begun (ADR 0044). KAPECUT_READY=1 (the tests and shots): all of it does.
const isReady = switches.KAPECUT_READY === '1' || !toolsSource
const ready: ReturnType<typeof gettingReady> | undefined = isReady ? undefined : gettingReady({
  dir: app.getPath('userData'),
  known: () => recent.saved().length > 0,
  computer: `${process.platform === 'darwin' ? 'macOS' : 'Windows'} ${process.getSystemVersion().replace(/^(\d+\.\d+)\.0$/, '$1')}, ${process.arch}`,
  tools,
  version: async () => (await mediaChecks()).ffmpegVersion,
  test: () => readSample(join(__dirname, '../../resources/check/sample.mp4')),
  tell: (state) => toPage('ready:news', state),
})
function handleReady() {
  handle('ready:state', () => ready?.state() ?? null)
  handle('ready:again', () => ready?.again())
  handle('ready:pass', () => ready?.pass())
  handle('ready:copy', async () => void (ready && clipboard.writeText(await ready.details(app.getVersion()))))
}
// What hears speech, for captions (#120). KAPECUT_SPEECH_SOURCE (the tests and shots): the files to fetch instead.
const speechFiles = switches.KAPECUT_SPEECH_SOURCE ? (JSON.parse(switches.KAPECUT_SPEECH_SOURCE) as Fixed[]) : speechFor()
const speechDir = join(app.getPath('userData'), 'speech')
const speechNet = {
  licences: join(__dirname, '../../resources/licences/speech'),
  fetch: ((url, init) => ownSession().fetch(String(url), init)) as typeof fetch,
  online: () => net.isOnline(),
}
const bytesOf = (files: Fixed[] = []) => files.reduce((sum, f) => sum + f.bytes, 0)
const earsIn = (dir: string, files?: Fixed[]) => earsProcess(() => ({ engine: join(dir, files?.[0].name ?? ENGINE[0]), model: join(dir, MODEL), voice: join(dir, VOICE) }))
const speech = speechTools({ ...speechNet, dir: speechDir, files: speechFiles, tell: () => (words.tell(), pauses.tell()) })
const ears = earsIn(speechDir, speechFiles)
// What cuts out the speaker (ADR 0033). KAPECUT_CUT_OUT_SOURCE (the tests and shots): the files to fetch instead.
const cutOutFiles = switches.KAPECUT_CUT_OUT_SOURCE ? (JSON.parse(switches.KAPECUT_CUT_OUT_SOURCE) as Fixed[]) : CUT_OUT
const cutOutDir = join(app.getPath('userData'), 'cut-out')
const cutter = cutOutTools({
  dir: cutOutDir,
  files: cutOutFiles,
  licences: join(__dirname, '../../resources/licences/cut-out'),
  fetch: (url, init) => ownSession().fetch(String(url), init),
  online: () => net.isOnline(),
  tell: () => cutting?.fetching(),
})
let cutting: ReturnType<typeof cutOuts> | undefined
function handleCutOut() {
  const it = (cutting = cutOuts({
    project: () => projectDir,
    busy: exporting,
    tools: cutter,
    size: MB(cutOutFiles.reduce((sum, f) => sum + f.bytes, 0)),
    page: cutOutWindow({ serve, dev: switches.ELECTRON_RENDERER_URL, project: () => projectDir, engine: cutOutDir, names: cutOutFiles.map((f) => f.name) }),
    list: readCutOuts,
    keep: keepCutOut,
    tell: (state) => toPage('cutOut:news', state),
  }))
  handle('cutOut:state', () => it.state())
  handle('cutOut:start', (_e, ask: unknown) => it.start(ask))
  handle('cutOut:go', () => it.go())
  handle('cutOut:stop', () => it.stop())
  handle('cutOut:placed', () => it.placed())
}
const words = captionWords({
  project: () => projectDir,
  tools: speech,
  bytes: bytesOf(speechFiles),
  video: tools.ready,
  ...ears,
  tell: (news) => toPage('captions:news', news),
  heard: () => toPage('captions:heard'),
  turned: () => toPage('fileSaved', savedNews('project.json', 'kapecut')!),
})
// The pauses in a clip's voice (#134, ADR 0040): what finds speech without the rest, in a folder of its own.
const detectorFiles = speechFiles && detectorOf(speechFiles)
const detectorDir = join(app.getPath('userData'), 'speech-detector')
const detector = speechTools({ ...speechNet, dir: detectorDir, files: detectorFiles, tell: () => pauses.tell() })
const finds = { captions: earsIn(speechDir, speechFiles), detector: earsIn(detectorDir, detectorFiles) }
const pauses = pauseFinder({
  project: () => projectDir,
  captions: speech,
  tools: detector,
  bytes: bytesOf(detectorFiles),
  video: tools.ready,
  find: (which, sound, stop) => finds[which].find(sound, stop),
  over: () => (finds.captions.over(), finds.detector.over()),
  tell: (news) => toPage('pauses:news', news),
})
function handlePauses() {
  handle('pauses:state', () => pauses.state())
  handle('pauses:find', (_e, file: unknown, agreed: unknown) => pauses.find(file, agreed))
  handle('pauses:stop', () => pauses.stop())
}
function handleCaptions() {
  handle('captions:state', () => words.state())
  handle('captions:begin', () => words.answer(true))
  handle('captions:stop', () => words.answer(false, true))
  handle('captions:seen', () => words.seen())
}

function handleVideoTools() {
  handle('videoTools:state', () => tools.state())
  handle('videoTools:begin', () => tools.begin())
  handle('videoTools:stop', () => tools.stop())
  handle('videoTools:about', (_e, what: unknown) => {
    if (what === 'licence' || what === 'source') void shell.openExternal(ABOUT[what])
  })
  handle('media', async () => {
    const found = await mediaChecks()
    if (found.ffmpeg && found.ffprobe) return found
    await tools.look() // taken off the computer since KapeCut opened
    await tools.begin() // the page hears of it and waits
    return mediaChecks()
  })
}

/** A picture as an AI by API key gets it: no larger than it can make use of, as each is paid for by its size. */
function shrink(data: Buffer, type: string) {
  const image = nativeImage.createFromBuffer(data) // PNG and JPEG only
  const { width, height } = image.getSize()
  const by = 1568 / Math.max(width, height)
  if (image.isEmpty() || (by >= 1 && data.length < 2 ** 20)) return null
  const small = by < 1 ? image.resize({ width: Math.round(width * by), height: Math.round(height * by) }) : image
  return type === 'image/png' ? small.toPNG() : small.toJPEG(85)
}

const decoded = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
/** Where a file of the open Project is served from, by its path in a URL. A Scene's own kc-parts.js is there for when it is opened alone; here it always gets this KapeCut's (ADR 0015). */
const projectFile = (path: string, dir = projectDir) => (path.endsWith('/kc-parts.js') ? join(SKILL_FROM, 'kc-parts.js') : dir && fileUnder(dir, path))
/** dir: the film /project/ is, for the window that makes the stills of Home; else the open one. */
async function serve(req: Request, dir = projectDir) {
  const { pathname, search, searchParams } = new URL(req.url)
  const template = serveTemplates(templates, pathname, req.headers.get('range')) ?? servePack(pathname)
  if (template) return template
  const ofBrand = brands.serve(pathname)
  if (ofBrand) return ofBrand
  const still = home?.stillFile(pathname)
  if (still) return net.fetch(pathToFileURL(still).href).catch(() => new Response('Not found', { status: 404 }))
  const devUrl = switches.ELECTRON_RENDERER_URL
  const inProject = pathname.startsWith('/project/')
  if (inProject && dir === projectDir && !searchParams.has('only-read')) asked.add(sameName(decoded(pathname.slice('/project/'.length))))
  // Vite answers a stylesheet with CSS only when Accept says text/css, else with a JS module. Forwarding every header breaks the page load.
  if (!inProject && devUrl)
    return net.fetch(devUrl + pathname + search, { headers: { accept: req.headers.get('accept') ?? '*/*' } })
  const file = inProject ? projectFile(pathname.slice('/project'.length), dir) : fileUnder(rendererDir, pathname)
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
  if (inProject && /\.html$/i.test(file)) return readFile(file).then((page) => new Response(new Uint8Array(Buffer.from(withAddress(page))), { headers: { 'content-type': 'text/html', 'cache-control': 'no-store' } }), failed)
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

let lastVoice: () => Voice | undefined = () => undefined // the one picked last, in Settings
// No path from the page: notes.json, notes/note-<n>.png, project.json's audio, platforms, markers and Scene lists and edits.json (and their undo) in the open Project, and its file list.
function handleProjectFiles() {
  const dir = () => projectDir ?? Promise.reject(new Error('No Project open'))
  handle('notes:write', async (_e, json: unknown) => writeNotes(await dir(), json))
  handle('notes:image', async (_e, n: unknown, png: unknown) => writeNoteImage(await dir(), n, png))
  handle('files:list', async () => listFiles(await dir()))
  handle('activity:read', (_e, from: unknown) => (projectDir ? readActivity(projectDir, from) : { lines: [], next: 0 }))
  // How the film was made (ADR 0026). of: the Project the page had open when it sent this. Another one may be open by now, and must not get this history.
  handle('project:history', () => (projectDir ? readHistory(projectDir) : null))
  handle('project:keepHistory', async (_e, of: unknown, json: unknown) => {
    if (of === (await dir())) await writeHistory(await dir(), json)
  })
  handle('project:start', async (_e, choice: unknown) => startProject(await dir(), choice))
  handle('brief:get', () => (projectDir ? readBrief(projectDir) : null))
  // Only these four fields are taken from the page. Main sets the others itself: which video is followed, whether it was studied, and in a film that has nothing yet that music goes down under a voice.
  handle('brief:set', async (_e, told: unknown) => {
    const { way, notes, captions, sounds } = (told ?? {}) as Partial<Brief>
    // The voice picked last speaks a new film too (ADR 0030), until the user picks another
    const voice = way === 'follow' || way === 'scratch' ? lastVoice() : undefined
    const speaks = voice && !(await readBrief(await dir()))?.voice
    await changeBrief(await dir(), { ...(speaks && { voice }), ...(way !== undefined && { way }), ...(notes !== undefined && { notes }), ...(sounds !== undefined && { sounds }), ...((await noScenes(await dir())) && { music: true }) })
    if (typeof captions === 'boolean') await words.answer(captions)
  })
  handle('project:edit', async (_e, edit: unknown) => {
    if (exporting() && (edit as { to?: { scenes?: unknown } } | null)?.to?.scenes) throw new Error('Change the clips once the Export is done')
    return saveEdit(await dir(), edit)
  })
  handle('project:musicDown', async (_e, now: SpeechNow) => musicDown(await dir(), now))
  handle('project:putIn', async (_e, given: unknown) => {
    if (exporting()) throw new Error('Put it in once the Export is done')
    const project = await dir()
    const voices = new Map((await readFootage(project)).flatMap((c) => (c.voice ? [[c.file, c.voice] as const] : [])))
    return putIn(project, given, voices, join(__dirname, '../../skills/kapecut/kc-parts.js'))
  })
  handle('project:swap', async (_e, given: unknown) => {
    if (exporting()) throw new Error('Change the clip once the Export is done')
    const project = await dir()
    return swapClip(project, given, new Map((await readFootage(project)).flatMap((c) => (c.voice ? [[c.file, c.voice] as const] : []))))
  })
  handle('project:editParts', async (_e, edit: unknown) => {
    if (exporting()) throw new Error('Change the Parts once the Export is done')
    return saveHandEdit(await dir(), edit)
  })
  handle('project:brand', () => (projectDir ? brandOf(projectDir) : null))
  handle('project:giveBrand', async (_e, id: unknown, name: unknown, hold: unknown) => {
    if (exporting()) throw new Error('Change the film once the Export is done')
    if (typeof name !== 'string' || !name || name.length > 60 || typeof hold !== 'string') throw new Error('That is not an edit KapeCut can make')
    const project = await dir()
    return giveBrand(project, name, () => brands.giveTo(project, id), hold)
  })
  handle('project:lostEdits', () => (projectDir ? lostEdits(projectDir) : []))
  handle('project:keepOutside', async () => keepOutside(await dir()))
  handle('project:putBack', async () => {
    if (exporting()) throw new Error('Put it back once the Export is done')
    return putBack(await dir())
  })
  handle('project:undoNames', () => (projectDir ? undoNames(projectDir) : {}))
  handle('project:takeStep', async (_e, way: unknown) => {
    if (way !== 'undo' && way !== 'redo') throw new Error('Only undo or redo')
    if (exporting()) throw new Error(`${way === 'undo' ? 'Undo' : 'Redo'} once the Export is done`)
    return takeStep(await dir(), way)
  })
  // Not while an Export writes its file. The page turns the trash off for the whole Export, from the click on.
  handle('project:deleteScene', async (_e, index: unknown, file: unknown, cut: unknown) => {
    if (exporting()) throw new Error('Delete clips once the Export is done')
    return deleteScene(await dir(), index, file, (p) => shell.trashItem(p), cut)
  })
  handle('project:trashPage', async (_e, file: unknown) => {
    if (exporting()) throw new Error('Delete clips once the Export is done')
    return trashPage(await dir(), file, (p) => shell.trashItem(p))
  })
  handle('project:moveScene', async (_e, from: unknown, to: unknown) => {
    if (exporting()) throw new Error('Move clips once the Export is done')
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
  protocol.handle('kapecut', async (req) => withPolicy(await serve(req), switches.ELECTRON_RENDERER_URL))
  handleProjectFiles()
  handleSkills(() => projectDir)
  handleVideoTools()
  handleReady()
  void speech.look().then(words.look)
  void detector.look()
  handleCaptions()
  handlePauses()
  handleCutOut()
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
  if (ready) void early.then(() => (tools.state().kind === 'ready' ? ready.heard() : tools.begin())) // and the video tools with it, before a film waits for them
  handle('tools', () => {
    const found = early ?? checks()
    early = null
    return found
  })
  handle('setupPassed', () => passed)
  handle('recheckTools', async () => (await refreshPath(), checks()))
  handle('runInstall', (_e, id: unknown) => runInstall(id))
  handleExport(() => projectDir, () => setMenu(shown)) // Reload is off while one runs
  let settings = readSettings(settingsFile())
  makersFirst(settings.renewed)
  agyLives(join(app.getPath('userData'), 'google'))
  const theirs = accounts(app.getPath('userData')) // before anything asks a program who is signed in
  // e2e and shots set KAPECUT_GUIDE_SEEN=1 (scripts/ready-env.mjs): every launch has a fresh profile, so the Guide
  // would open over the editor in each; guide.e2e.ts clears it to test the first launch.
  handle('settings:get', () => ({ ...settings, guideSeen: settings.guideSeen || switches.KAPECUT_GUIDE_SEEN === '1', ...(switches.KAPECUT_HIDDEN === '1' && switches.KAPECUT_CREW_SOUNDS !== '1' && { hushed: true as const }) })) // hushed: a hidden run is never heard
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
  handle('settings:setIdleMinutes', async (_e, n: unknown) => (await save(withIdleMinutes(settings, n))).idleMinutes) // refuses all but 1 to 120
  handle('settings:setTheme', async (_e, t: unknown) => {
    const { theme } = await save(withTheme(settings, t)) // refuses a theme not in Theme
    paintGround()
    return theme
  })
  handle('settings:setSwitch', async (_e, name: unknown, set: unknown) => void (await save(withSwitch(settings, name, set))))
  // The Guide opened by itself once (#27): never again.
  handle('settings:markGuideSeen', async () => (await save({ ...settings, guideSeen: true })).guideSeen)
  // Read in step by the preload, so the page has its theme before it first paints (#114).
  answerInStep('settings:theme-now', () => settings.theme)

  // e2e and shots set KAPECUT_HIDDEN=1: see-through, click-through, shown without focus, so a run never covers or steals
  // from the user's work. Shown, as one left hidden stalls screenshots; on screen, as off it a resize gets a wrong inset.
  const hidden = switches.KAPECUT_HIDDEN === '1'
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
    webPreferences: { preload: join(__dirname, '../preload/index.js'), disableHtmlFullscreenWindowResize: hidden }, // a hidden run never takes the screen
  })
  editor = win
  const contents = win.webContents // for news that may come once the window is gone, and with it win.webContents
  paintGround() // Glass blurs from the first frame
  // The page's menus as the native menu (#67), again on every change; until the page is up, only what main has itself.
  let shown: MenuModel = []
  let sheet = false // a Mac's open or save panel is over the window: Undo is for the text typed there
  const setMenu = (model: MenuModel) => {
    shown = model
    Menu.setApplicationMenu(
      Menu.buildFromTemplate(
        menuTemplate(model, process.platform === 'darwin', (id, arg, byKey) => tell(contents, 'menu:run', id, arg, byKey), sheet, exporting()),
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
  handle('window:toggleMaximize', () => (win.isMaximized() ? win.unmaximize() : win.maximize()))
  handle('window:close', () => win.close())
  // An Export would be lost: one question for the window and for the whole app, whichever way it goes.
  const gate = askClose({ exporting, ask: async () => (await dialog.showMessageBox(win, closeQuestion(agent?.working()))).response === 0 })
  win.on('close', (e) => gate.leaving(e, () => win.close()))
  app.on('before-quit', (e) => gate.leaving(e, () => app.quit()))
  powerMonitor.on('shutdown', gate.shutdown) // a Mac and Linux, before they ask the app to quit
  win.on('session-end', gate.shutdown) // Windows
  handle('window:maximized', () => win.isMaximized())
  // Also on a double-click of the header or a drag to the screen edge, so the button's icon always matches.
  win.on('maximize', () => tell(contents, 'window:maximized', true))
  win.on('unmaximize', () => tell(contents, 'window:maximized', false))
  // macOS full screen hides the traffic lights, so the header drops the room it keeps for them (app.css). Read in step
  // at first paint too, as a Project switch reloads the page.
  win.on('enter-full-screen', () => tell(contents, 'window:full-screen', true))
  win.on('leave-full-screen', () => tell(contents, 'window:full-screen', false))
  answerInStep('window:full-screen-now', () => win.isFullScreen())
  updating = handleUpdates(contents, {
    memory: updateMemory(join(app.getPath('userData'), 'updates.json'), app.getVersion(), settings.guideSeen),
    busy: () =>
      exporting() ? 'Your video is being exported. Update once it is done'
      : agent?.busy() || studying?.busy() ? 'Your AI is still at work. Update once it is done'
      : connecting?.busy() ? 'Your AI is being connected. Update once that is done'
      : cutting?.busy() ? 'A speaker is being cut out. Update once that is done'
      : clips?.busy() ? 'Your files are being copied. Update once that is done'
      : undefined,
    settled: saved,
  })
  handleAhead(win.webContents, {
    project: () => projectDir,
    serve: async (req) => withPolicy(await serve(req), switches.ELECTRON_RENDERER_URL),
    fileOf: (file) => projectFile(`/${file.split('/').map(encodeURIComponent).join('/')}`),
  })
  const page = askPage(win.webContents, () => agent?.stopping(), exporting)
  lastVoice = () => settings.voice
  const box: Box = {
    // Linux without a key store has only a fixed password, which is as good as plain text.
    ready: async () => (await safeStorage.isAsyncEncryptionAvailable()) && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    seal: (text) => safeStorage.encryptStringAsync(text),
    open: async (sealed) => (await safeStorage.decryptStringAsync(sealed)).result,
  }
  const keys = keyStore(join(app.getPath('userData'), 'api-key.json'), box)
  const reach: Fetch = (url, init) => ownSession().fetch(url, init)
  const typing = { over: win, hidden, dev: switches.ELECTRON_RENDERER_URL, theme: () => settings.theme, ground: () => ground(settings.theme, nativeTheme.shouldUseDarkColors), file: serve }
  // Who speaks a film (ADR 0030). KAPECUT_VOICE (the tests and a developer's own films): a service on this computer, and a key that no window asks for. It leaves the environment before anything else is started.
  const spoken = JSON.parse(switches.KAPECUT_VOICE || '{}') as { address?: string; key?: string }
  delete switches.KAPECUT_VOICE // switches is process.env itself in any build that reads it
  const voiceKeys = keyStore(join(app.getPath('userData'), 'voice-key.json'), box)
  const voiceWindow = keyWindow({
    ...typing,
    only: 'elevenlabs',
    store: voiceKeys,
    try: ({ key }) => labs.speakers(key).then(() => ({ sees: false }), (e) => Promise.reject(e instanceof NoVoice ? new Refused(e.why === 'key' || e.why === 'may' || e.why === 'busy' || e.why === 'offline' ? e.why : 'unknown') : e)),
    dropped: async () => {},
  })
  const voiceKey: VoiceKey = { has: () => !!(spoken.key || voiceKeys.info()), get: async () => spoken.key ?? (await voiceKeys.get())?.key ?? null, ask: () => voiceWindow.ask(false) }
  const labs = elevenLabs({ key: voiceKey.get, fetch: reach, address: spoken.address })
  handleVoice({ project: () => projectDir, labs, key: voiceKey, last: lastVoice, keep: (voice) => save({ ...settings, voice }) })
  // Who goes on when an AI is used up (ADR 0042)
  const nextAis = (): NextAis => ({ on: !!settings.next?.on, order: orderOf(settings.next, keys.info()) })
  handle('settings:next', nextAis)
  handle('settings:setNext', async (_e, on: unknown, order: unknown) => (await save(withNext(settings, on, order, keys.info())), nextAis()))
  const tries = (service: Service, sees: boolean | null) => tryKey(service, toolsFor(false), sees, reach, AbortSignal.timeout(3 * 60_000))
  const choices = modelChoices({ saved: () => settings.models ?? {}, save: (models) => save({ ...settings, models }), folder: (a) => (a === 'agy' ? null : (accountsNow()[a] ?? null)), key: keyModels({ store: keys, try: tries }) })
  agent = handleAgent({
    // KAPECUT_WEB (the tests): the server on this computer that stands for each name, and no other name is found.
    web: () => openWeb(switches.KAPECUT_WEB ? JSON.parse(switches.KAPECUT_WEB) : undefined),
    voice: filmVoice({
      labs,
      many: async (says) => (await dialog.showMessageBox(win, { type: 'question', buttons: ['Make the voice', 'Cancel'], defaultId: 0, cancelId: 1, message: 'This film takes a lot of your ElevenLabs account.', detail: says })).response === 0,
      video: (stop) => tools.ready(stop),
      heard: words.know,
      turned: () => tell(contents, 'fileSaved', savedNews('project.json', 'kapecut')!),
    }),
    sounds: filmSounds({ turned: () => tell(contents, 'fileSaved', savedNews('project.json', 'kapecut')!) }),
    key: { has: () => !!keys.info(), maker: () => keys.info()?.maker, get: keys.get, fetch: reach, shrink },
    next: () => (nextAis().on ? nextAis().order : []),
    project: () => projectDir,
    data: app.getPath('userData'),
    reads: [SKILL_FROM],
    chosen: choices.chosen,
    tell: (news) => tell(contents, 'agent:news', news),
    ask: async (name) => {
      const ask: Electron.MessageBoxOptions = { type: 'question', buttons: ['Stop and close', 'Keep working'], defaultId: 1, cancelId: 1, message: `${name} is still working on this film. Stop it and close the film?`, detail: 'What it finished is kept.' }
      return (await dialog.showMessageBox(win, ask)).response === 0
    },
    studying: () => !!studying?.busy(),
    skill: SKILL_FROM,
    page,
    see: (project) => (file, times, stop) => (project === projectDir ? page.see(file, times, () => sizeOf(project), stop) : Promise.resolve(null)),
    silences: (project) => (file, step) => (project === projectDir ? page.silences(file, step) : Promise.resolve(null)),
    // The words of the clips are the AI's to read: they get a minute, and come by themselves when they need longer.
    heard: async (stop) => (await words.want(), words.soon(60_000, stop)),
    refused: () => words.refuse(),
    told: (asks) => tell(contents, 'agent:asks', asks),
    edited: () => tell(contents, 'fileSaved', savedNews('edits.json', 'ai')!),
  })
  studying = handleStudy({ project: () => projectDir, agents: agent, tell: (study) => tell(contents, 'study:news', study), tools: (signal) => (void words.want(), tools.ready(signal)), instead: tools.instead })
  const pick = (agent?: Settings['agent']) => save({ ...settings, agent }).catch((e) => console.error('[kapecut] could not save which AI is used:', e))
  const keyIn = keyWindow({
    ...typing,
    store: keys,
    try: tries,
    dropped: async () => settings.agent === 'key' && (await pick()),
  })
  connecting = handleConnect({
    picked: () => settings.agent,
    pick,
    renewed: (renewed) => save({ ...settings, renewed }).catch((e) => console.error('[kapecut] could not save which AI was renewed:', e)),
    online: () => net.isOnline(),
    key: { info: keys.info, window: keyIn },
    accounts: theirs,
    models: choices,
    ask: async (box) => (await dialog.showMessageBox(win, box)).response,
    working: () => !!(agent?.busy() || studying?.busy()),
    tell: (p) => tell(contents, 'connect:progress', p),
    done: () => hidden || win.isDestroyed() || (win.show(), app.focus({ steal: true })),
  })
  // A page that loads anew closes no key window and ends no sign-in: the user may be typing there, and main keeps what comes of it.
  home = handleHome({
    win,
    recent,
    known,
    serve: async (req, dir) => withPolicy(await serve(req, dir), switches.ELECTRON_RENDERER_URL),
    open: () => projectDir,
    left: () => left,
  })
  // A film given at the start (KAPECUT_PROJECT, by a test or a developer: switches.ts) opens at once, without the question. Without one KapeCut opens on Home.
  const start = [switches.KAPECUT_PROJECT].find(isFolder)
  if (start) known.add(start), (onPass = () => useProject(win, start))
  // Update replaces the folder whole and the user may have edited their copy, so main asks, whatever the page did.
  handle('installSkill', async () => {
    const ask: Electron.MessageBoxOptions = { type: 'question', buttons: ['Update', 'Cancel'], defaultId: 1, cancelId: 1, message: "Replace your ~/.claude/skills/kapecut with this KapeCut's copy?", detail: 'Your changes to it are lost.' }
    const state = skillState(SKILL_FROM, skillTo())
    if (state === 'missing' || (state === 'outdated' && (await dialog.showMessageBox(win, ask)).response === 0)) installSkill(SKILL_FROM, skillTo())
    return checks()
  })
  win.on('closed', () => (stopWatch(), nativeTheme.off('updated', paintGround)))
  handle('project:state', () => ({ current: projectDir, opens: !!start && !passed, recent: recentNow(), session: sessionFile(), skill: join(SKILL_FROM, 'SKILL.md'), opened: opens }))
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
  handle('project:openRecent', (_e, dir: string) =>
    readRecent().includes(dir) ? openProject(win, dir) : `${dir} is not a recent Project`,
  )
  // Off the list only: the folder is never touched, and an open Project stays open (#18). Resolves to the new list.
  handle('project:removeRecent', async (_e, dir: unknown) => (await recent.change((list) => removeRecent(list, dir)), void home?.forget(dir as string), recentNow()))
  handle('project:close', () => closeProject(win))
  handle('project:choose', async () => {
    const pick = await dialog.showOpenDialog(win, { title: 'Open a Project folder', properties: ['openDirectory'] })
    if (!pick.canceled && pick.filePaths[0]) return openProject(win, pick.filePaths[0])
  })
  // A new Project needs no folder of the user's choosing: one in Videos (Movies on a Mac). Its page then asks the rest (#113).
  handle('project:create', () => openProject(win, newFolder(filmsFolder(app))))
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
  if (agent?.busy() || studying?.busy() || connecting?.busy() || tools.busy() || words.busy() || speech.busy() || pauses.busy() || cutting?.busy() || cutter.busy() || updating?.busy()) {
    e.preventDefault()
    return void Promise.all([studying?.stop(), agent?.stop(), connecting?.stop(), ready?.stop(), tools.stop(), words.stop(), pauses.stop(), cutting?.leave(), cutter.stop(), updating?.stop()]).finally(() => setTimeout(() => app.quit())) // not at once, as below
  }
  // Waits up to 3 seconds: for the brief to be saved, and for an unfinished copy or Export to stop and delete its partial files.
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
