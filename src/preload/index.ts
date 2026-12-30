import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AheadAnswer, AheadAsk, AheadKept } from '../renderer/viewer/ahead-job'
import type { AgentNews } from '../main/agent-bridge'
import type { AgentName } from '../main/agents'
import type { Ask, Left, PageAsk } from '../renderer/agent/film'
import type { LookAt, LookJob } from '../renderer/agent/look-job'
import type { Problem, Progress } from '../main/connect'
import type { Connected } from '../main/connect-bridge'
import type { EditRole, MenuModel } from '../main/menu'
import type { Settings, Theme } from '../main/settings'
import type { Lost } from '../main/hand-wins'
import type { Taken } from '../main/project-files'
import type { Checks, Media } from '../main/setup-checks'
import type { ToolsState } from '../main/video-tools'
import type { UndoNames } from '../main/undo-list'
import type { UpdateStatus } from '../main/update-status'
import type { FilmLook, Loaded, Pick } from '../main/save-template'
import type { CaptionsNews } from '../renderer/captions/says'
import type { Activity } from '../renderer/crew/activity'
import type { VoiceWave } from '../renderer/viewer/voices'
import type { Asset, Clip, FootageProgress, Into, Look, Opens, Picked, Taken as TakenClips } from '../renderer/footage/footage'
import type { Brief } from '../renderer/new-project/brief'
import type { Study } from '../renderer/new-project/teardown'
import type { Reference } from '../renderer/style/reference'
import type { ListedTemplate, Style } from '../renderer/style/template'
import type { SceneEntry } from '../renderer/viewer/project'

// The theme (#114) is on <html> before the page's first paint (read in step from main), and System follows the OS live.
// So is the platform: on a Mac the header gives way to the OS's own window buttons from the first frame.
let theme = ipcRenderer.sendSync('settings:theme-now') as Theme
const osLight = matchMedia('(prefers-color-scheme: light)')
const paint = () => (document.documentElement.dataset.theme = theme === 'system' ? (osLight.matches ? 'light' : 'dark') : theme)
// Full screen too (macOS hides the traffic lights there): asked in step for a reloaded page, then followed live.
const fullScreen = (on: boolean) => document.documentElement.toggleAttribute('data-full-screen', on)
const firstPaint = () => {
  document.documentElement.dataset.platform = process.platform
  fullScreen(ipcRenderer.sendSync('window:full-screen-now') === true)
  paint()
}
ipcRenderer.on('window:full-screen', (_e, on: boolean) => document.documentElement && fullScreen(on))
osLight.addEventListener('change', paint)
// The preload runs before <html> exists: paint once the parser adds it, a microtask, so still before the first frame.
if (document.documentElement) firstPaint()
else new MutationObserver((_, seen) => document.documentElement && (seen.disconnect(), firstPaint())).observe(document, { childList: true })

const bridge = {
  project: {
    state: (): Promise<{ current: string | null; recent: string[]; session: string; skill: string; opened: number }> => ipcRenderer.invoke('project:state'),
    // Both resolve to an error message, or undefined once the window is reloading into the new Project.
    choose: (): Promise<string | undefined> => ipcRenderer.invoke('project:choose'),
    // Main makes the folder and opens it. start writes the size and the Platforms into the open one, while it has no film.
    create: (): Promise<string | undefined> => ipcRenderer.invoke('project:new'),
    start: (choice: object): Promise<void> => ipcRenderer.invoke('project:start', choice),
    // No call takes a free path: Scenes share this page's origin and must not point the file server at any folder.
    // Only a real OS drop gives a File a disk path, so a Scene cannot forge one.
    // One folder opens as a Project (mayOpen: no Export runs); files are copied into the open one. Resolves to a message.
    drop: (files: File[], mayOpen: boolean): Promise<string | undefined> =>
      ipcRenderer.invoke('project:drop', files.map((f) => webUtils.getPathForFile(f)), mayOpen),
    openRecent: (dir: string): Promise<string | undefined> => ipcRenderer.invoke('project:open-recent', dir),
    // Main takes dir off the list only if it is on it; the folder stays on disk. Resolves to the new list.
    removeRecent: (dir: string): Promise<string[]> => ipcRenderer.invoke('project:remove-recent', dir),
    // Main takes only the keys it lists, and writes what differs between from and to. Resolves true when project.json has
    // more than the page knows: read it again.
    edit: (edit: { name: string; from: object; to: object; hold?: string }): Promise<boolean> => ipcRenderer.invoke('project:edit', edit),
    // Main checks each value, and writes edits.json only when it can read the one there.
    editParts: (edit: { name: string; changes: object; hold?: string }): Promise<void> => ipcRenderer.invoke('project:edit-parts', edit),
    takeStep: (way: 'undo' | 'redo'): Promise<Taken | null> => ipcRenderer.invoke('project:take-step', way),
    // Called with what Undo and Redo would take now, then on every change.
    onUndoNames: (cb: (names: UndoNames) => void) => {
      let heard = false // a change is newer than the answer to the first ask
      ipcRenderer.on('project:undo-names', (_e, names: UndoNames) => ((heard = true), cb(names)))
      void ipcRenderer.invoke('project:undo-names').then((names) => heard || cb(names))
    },
    // Called with the hand edits a save from outside took, then on every change.
    onLostEdits: (cb: (lost: Lost[]) => void) => {
      let heard = false
      ipcRenderer.on('project:lost-edits', (_e, lost: Lost[]) => ((heard = true), cb(lost)))
      void ipcRenderer.invoke('project:lost-edits').then((lost) => heard || cb(lost))
    },
    putBack: (): Promise<void> => ipcRenderer.invoke('project:put-back'),
    // How the film was made (ADR 0026). dir only says which Project it is of: main writes into the open one or not at all.
    history: (): Promise<unknown> => ipcRenderer.invoke('history:read'),
    keepHistory: (dir: string, history: object): Promise<void> => ipcRenderer.invoke('history:write', dir, history),
    keepOutside: (): Promise<void> => ipcRenderer.invoke('project:keep-outside'),
    // Main checks the Scene is still `file` at `index` in project.json, and refuses the last one. Resolves to the list it
    // took the Scene from.
    deleteScene: (index: number, file: string, cut: { at: number; by: number }): Promise<SceneEntry[]> => ipcRenderer.invoke('project:delete-scene', index, file, cut),
    // Main refuses a page the film still shows, and anything but a page inside the Project.
    trashPage: (file: string): Promise<void> => ipcRenderer.invoke('project:trash-page', file),
    // Main checks both Scenes are still where the page has them.
    moveScene: (from: { index: number; file: string }, to: { index: number; file: string }): Promise<void> => ipcRenderer.invoke('project:move-scene', from, to),
  },
  templates: {
    list: (): Promise<ListedTemplate[]> => ipcRenderer.invoke('templates:list'),
    // Main takes only a folder on its own list. The old Style goes to the trash; an edited one only when sure.
    use: (id: string, sure: boolean): Promise<'done' | 'edited'> => ipcRenderer.invoke('templates:use', id, sure),
    none: (): Promise<void> => ipcRenderer.invoke('templates:none'),
    style: (): Promise<Style | null> => ipcRenderer.invoke('project:style'),
    // Main refuses any Template but the user's own.
    rename: (id: string, name: string): Promise<void> => ipcRenderer.invoke('templates:rename', id, name),
    delete: (id: string): Promise<void> => ipcRenderer.invoke('templates:delete', id),
  },
  // Main reads the open Project and writes only its own folder of Templates.
  saveTemplate: {
    look: (loaded: Loaded): Promise<FilmLook> => ipcRenderer.invoke('template:look', loaded),
    begin: (pick: Pick, loaded: Loaded): Promise<{ scenes: { file: string; page: string }[]; left: Record<string, string[]> }> => ipcRenderer.invoke('template:begin', pick, loaded),
    write: (data: Uint8Array, position: number): Promise<void> => ipcRenderer.invoke('template:write', data, position),
    finish: (stillAt: number): Promise<void> => ipcRenderer.invoke('template:finish', stillAt),
    abort: (): Promise<string[]> => ipcRenderer.invoke('template:abort'),
  },
  // The user's own reference (#84). As with a drop on the window, only a real File has a path.
  reference: {
    get: (): Promise<Reference | null> => ipcRenderer.invoke('reference:get'),
    take: (file: File): Promise<void> => ipcRenderer.invoke('reference:take', webUtils.getPathForFile(file)),
    choose: (): Promise<boolean> => ipcRenderer.invoke('reference:choose'),
    cancel: (): Promise<void> => ipcRenderer.invoke('reference:cancel'),
    use: (sure: boolean): Promise<'done' | 'edited'> => ipcRenderer.invoke('reference:use', sure),
    remove: (): Promise<void> => ipcRenderer.invoke('reference:remove'),
    onProgress: (cb: (done: number) => void) => void ipcRenderer.on('reference:progress', (_e, done: number) => cb(done)),
  },
  // What the user told the new Project (#115).
  brief: {
    get: (): Promise<Brief | null> => ipcRenderer.invoke('brief:get'),
    set: (told: Partial<Brief>): Promise<void> => ipcRenderer.invoke('brief:set', told),
  },
  // The study of the video to follow (#117): only an Agent's name goes in.
  study: {
    get: (): Promise<Study> => ipcRenderer.invoke('study:get'),
    start: (agent: AgentName): Promise<void> => ipcRenderer.invoke('study:start', agent),
    stop: (): Promise<void> => ipcRenderer.invoke('study:stop'),
    copy: (): Promise<void> => ipcRenderer.invoke('study:copy'),
    onNews: (cb: (study: Study) => void) => void ipcRenderer.on('study:news', (_e, study: Study) => cb(study)),
  },
  // The user's own clips (#114). Only a real File has a path; a dropped folder is one too. What the dialog picked stays in main.
  footage: {
    list: (): Promise<Clip[]> => ipcRenderer.invoke('footage:list'),
    files: (): Promise<Asset[]> => ipcRenderer.invoke('footage:files'),
    take: (what: File[] | Picked, into: Into): Promise<TakenClips> => ipcRenderer.invoke('footage:take', Array.isArray(what) ? what.map((f) => webUtils.getPathForFile(f)) : what.id, into),
    pick: (into: Into): Promise<Picked | null> => ipcRenderer.invoke('footage:pick', into),
    move: (file: string): Promise<void> => ipcRenderer.invoke('footage:move', file),
    stop: (): Promise<void> => ipcRenderer.invoke('footage:stop'),
    remove: (file: string): Promise<void> => ipcRenderer.invoke('footage:remove', file),
    voice: (file: string, voice: boolean): Promise<void> => ipcRenderer.invoke('footage:voice', file, voice),
    wave: (file: string): Promise<VoiceWave | null> => ipcRenderer.invoke('footage:wave', file),
    onProgress: (cb: (p: FootageProgress | null) => void) => void ipcRenderer.on('footage:progress', (_e, p: FootageProgress | null) => cb(p)),
    onCheck: (look: (file: string, kind: Opens) => Promise<Look>) =>
      void ipcRenderer.on('footage:check', (_e, id: number, file: string, kind: Opens) =>
        look(file, kind).then((seen) => ipcRenderer.invoke('footage:checked', id, seen), (e) => ipcRenderer.invoke('footage:checked', id, null, e instanceof Error ? e.message : String(e))),
      ),
  },
  files: {
    list: (): Promise<string[]> => ipcRenderer.invoke('files:list'),
    choose: (): Promise<string> => ipcRenderer.invoke('files:choose'),
  },
  clipboard: { write: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text) },
  window: {
    minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: (): Promise<void> => ipcRenderer.invoke('window:toggle-maximize'),
    close: (): Promise<void> => ipcRenderer.invoke('window:close'),
    // Called with the current state, then on every change.
    onMaximized: (cb: (maximized: boolean) => void) => {
      ipcRenderer.on('window:maximized', (_e, maximized: boolean) => cb(maximized))
      void ipcRenderer.invoke('window:is-maximized').then(cb)
    },
  },
  menu: {
    set: (model: MenuModel): Promise<void> => ipcRenderer.invoke('menu:set', model),
    edit: (role: EditRole): Promise<void> => ipcRenderer.invoke('menu:edit', role),
    onRun: (cb: (id: string, arg: string | undefined, byKey: boolean) => void) =>
      void ipcRenderer.on('menu:run', (_e, id: string, arg: string | undefined, byKey: boolean) => cb(id, arg, byKey)),
  },
  tools: (): Promise<Checks> => ipcRenderer.invoke('tools'),
  // True once every check has passed in this run: a page reload (a Project switch) skips the Setup window.
  setupPassed: (): Promise<boolean> => ipcRenderer.invoke('tools:passed'),
  media: (): Promise<Media> => ipcRenderer.invoke('tools:media'),
  // Main fetches them from one fixed address; the page only says when (src/main/video-tools.ts).
  videoTools: {
    state: (): Promise<ToolsState> => ipcRenderer.invoke('video-tools:state'),
    begin: (): Promise<void> => ipcRenderer.invoke('video-tools:begin'),
    stop: (): Promise<void> => ipcRenderer.invoke('video-tools:stop'),
    about: (what: 'licence' | 'source'): Promise<void> => ipcRenderer.invoke('video-tools:about', what),
    onNews: (cb: (state: ToolsState) => void) => void ipcRenderer.on('video-tools:news', (_e, state: ToolsState) => cb(state)),
  },
  // Captions from what is said in the clips (#120).
  captions: {
    state: (): Promise<CaptionsNews> => ipcRenderer.invoke('captions:state'),
    begin: (): Promise<void> => ipcRenderer.invoke('captions:begin'),
    stop: (): Promise<void> => ipcRenderer.invoke('captions:stop'),
    seen: (): Promise<void> => ipcRenderer.invoke('captions:seen'),
    onNews: (cb: (news: CaptionsNews) => void) => void ipcRenderer.on('captions:news', (_e, news: CaptionsNews) => cb(news)),
    onHeard: (cb: () => void) => void ipcRenderer.on('captions:heard', () => cb()),
  },
  // Re-reads PATH from the registry first (Windows), so a tool installed since launch is found.
  recheckTools: (): Promise<Checks> => ipcRenderer.invoke('tools:recheck'),
  // Copies the repo's skills/kapecut over ~/.claude/skills/kapecut. Main fixes both paths.
  installSkill: (): Promise<Checks> => ipcRenderer.invoke('tools:install-skill'),
  // Only the row id: main picks the command from its fixed table.
  runInstall: (id: string): Promise<void> => ipcRenderer.invoke('tools:run', id),
  settings: {
    get: (): Promise<Settings & { hushed?: true }> => ipcRenderer.invoke('settings:get'),
    setIdleMinutes: (n: number): Promise<number> => ipcRenderer.invoke('settings:idle-minutes', n),
    setTheme: async (t: Theme): Promise<Theme> => ((theme = await ipcRenderer.invoke('settings:theme', t)), paint(), theme),
    setLiveCursors: (on: boolean): Promise<boolean> => ipcRenderer.invoke('settings:live-cursors', on),
    setLiveBuild: (on: boolean): Promise<boolean> => ipcRenderer.invoke('settings:live-build', on),
    setCrewSounds: (on: boolean): Promise<boolean> => ipcRenderer.invoke('settings:crew-sounds', on),
    setSnapping: (on: boolean): Promise<boolean> => ipcRenderer.invoke('settings:snapping', on),
    setSafeZone: (on: boolean): Promise<boolean> => ipcRenderer.invoke('settings:safe-zone', on),
    markGuideSeen: (): Promise<boolean> => ipcRenderer.invoke('settings:guide-seen'),
  },
  // Nothing takes a URL or a version: main acts on the status it holds (src/main/updates.ts).
  updates: {
    version: (): Promise<string> => ipcRenderer.invoke('updates:version'),
    check: (): Promise<void> => ipcRenderer.invoke('updates:check'),
    download: (): Promise<void> => ipcRenderer.invoke('updates:download'),
    install: (): Promise<void> => ipcRenderer.invoke('updates:install'),
    byLine: (): Promise<void> => ipcRenderer.invoke('updates:by-line'),
    // Called with the current status, then on every change.
    onStatus: (cb: (s: UpdateStatus) => void) => {
      ipcRenderer.on('updates:status', (_e, s: UpdateStatus) => cb(s))
      void ipcRenderer.invoke('updates:status').then(cb)
    },
  },
  // Only an Agent's name and a text: main picks the program, its flags and the folder (ADR 0016).
  agent: {
    found: (): Promise<AgentName[]> => ipcRenderer.invoke('agent:found'),
    start: (agent: AgentName, text: string): Promise<void> => ipcRenderer.invoke('agent:start', agent, text),
    stop: (): Promise<void> => ipcRenderer.invoke('agent:stop'),
    // The request is data: main writes it into the Project and gives it to the Agent on its standard input (#118).
    ask: (agent: AgentName, text: string, scene?: string, sceneTime?: number): Promise<'now' | 'waits'> => ipcRenderer.invoke('agent:ask', agent, text, scene, sceneTime),
    dropAsk: (id: number): Promise<void> => ipcRenderer.invoke('agent:drop-ask', id),
    left: (): Promise<Left> => ipcRenderer.invoke('agent:left'),
    leave: (): Promise<void> => ipcRenderer.invoke('agent:leave'),
    onAsks: (cb: (all: Ask[]) => void) => {
      let heard = false // a change is newer than the answer to the first ask
      ipcRenderer.on('agent:asks', (_e, all: Ask[]) => ((heard = true), cb(all)))
      void ipcRenderer.invoke('agent:asks').then((all) => heard || cb(all))
    },
    // Main has the page say what is in the film, or have it checked: look hands the job to a hidden window and gives what was seen there. A page that loads meanwhile gets what still waits.
    onFilm: (answer: (ask: PageAsk, stopped: () => boolean, look: (job: Omit<LookJob, 'look'>) => Promise<unknown>) => Promise<unknown>) => { // a signal does not come through the bridge
      const at = new Map<number, { stopped: boolean }>()
      const take = (id: number, ask: PageAsk) => {
        if (at.has(id)) return
        const stop = { stopped: false }
        at.set(id, stop)
        answer(ask, () => stop.stopped, (job) => ipcRenderer.invoke('film:look', id, job)).catch((e) => (stop.stopped || console.error('[kapecut] The film could not be looked at:', e), null)).then((all) => ipcRenderer.invoke('film:answer', id, all))
      }
      ipcRenderer.on('film:ask', (_e, id: number, ask: PageAsk) => take(id, ask))
      ipcRenderer.on('film:drop', (_e, id: number) => { if (at.has(id)) at.get(id)!.stopped = true })
      void ipcRenderer.invoke('film:waiting').then((all: { id: number; ask: PageAsk }[]) => all.forEach(({ id, ask }) => take(id, ask)))
    },
    // Which Scene the check is at, as it comes to each.
    onLook: (cb: (at: LookAt) => void) => void ipcRenderer.on('film:at', (_e, at: LookAt) => cb(at)),
    onNews: (cb: (news: AgentNews) => void): Promise<void> => {
      let early: AgentNews[] | null = [] // came before the answer to the first ask, which may have them too
      ipcRenderer.on('agent:news', (_e, news: AgentNews) => (early ? void early.push(news) : cb(news)))
      return ipcRenderer.invoke('agent:news').then((past: AgentNews[]) => {
        const last = past.at(-1)
        const newer = early!.filter((e) => !last || e.run > last.run || (e.run === last.run && e.n > last.n))
        early = null
        for (const news of [...past, ...newer]) cb(news)
      })
    },
  },
  // Only an Agent's name: main picks the maker's installer and sign-in command (#112).
  connect: {
    look: (): Promise<Connected> => ipcRenderer.invoke('connect:look'),
    begin: (agent: AgentName, again: boolean, renew: boolean): Promise<'ready' | Problem | 'stopped'> => ipcRenderer.invoke('connect:begin', agent, again, renew),
    use: (agent: AgentName): Promise<void> => ipcRenderer.invoke('connect:use', agent),
    stop: (): Promise<void> => ipcRenderer.invoke('connect:stop'),
    onProgress: (cb: (p: Progress) => void) => void ipcRenderer.on('connect:progress', (_e, p: Progress) => cb(p)),
  },
  // The hidden window that draws the film ahead of Play (ADR 0025).
  ahead: {
    draw: (ask: AheadAsk): Promise<AheadAnswer | null> => ipcRenderer.invoke('ahead:draw', ask),
    kept: (scene: Omit<AheadAsk, 'v' | 'piece' | 'quick' | 'at'>): Promise<AheadKept | null> => ipcRenderer.invoke('ahead:kept', scene),
    close: (): Promise<void> => ipcRenderer.invoke('ahead:close'),
  },
  activity: {
    read: (from: number | null): Promise<Activity> => ipcRenderer.invoke('activity:read', from),
    onAdded: (cb: () => void) => void ipcRenderer.on('activity-added', () => cb()),
  },
  onFileSaved: (cb: (file: string, own: boolean, copied: boolean, asked: boolean) => void) => void ipcRenderer.on('file-saved', (_e, file: string, own: boolean, copied: boolean, asked = true) => cb(file, own, copied, asked)),
  notes: {
    write: (json: string): Promise<void> => ipcRenderer.invoke('notes:write', json),
    // null deletes the picture.
    image: (n: number, png: Uint8Array | null): Promise<void> => ipcRenderer.invoke('notes:image', n, png),
  },
  export: {
    // audio: project.json's list as the page parsed it; main checks every file is inside the open Project.
    check: (audio: unknown): Promise<void> => ipcRenderer.invoke('export:check', audio),
    begin: (defaultName: string, audio: unknown, range?: unknown): Promise<string | null> => ipcRenderer.invoke('export:begin', defaultName, audio, range),
    write: (data: Uint8Array, position: number): Promise<void> => ipcRenderer.invoke('export:write', data, position),
    // The file main wrote: another one than the user picked when that is locked.
    finish: (): Promise<string> => ipcRenderer.invoke('export:finish'),
    abort: (): Promise<void> => ipcRenderer.invoke('export:abort'),
    // Main opens the folder of the file it wrote last. false: that file is gone.
    show: (): Promise<boolean> => ipcRenderer.invoke('export:show'),
    setRunning: (on: boolean): Promise<void> => ipcRenderer.invoke('export:running', on),
  },
}

// Scenes are same-origin frames of the app page and can read parent.kapecut. The app's first module takes the bridge
// before any Scene loads; every later take() throws, so a Scene can never open folders, write Notes or Export.
let taken = false
contextBridge.exposeInMainWorld('kapecut', {
  take: () => {
    if (taken) throw new Error('The KapeCut bridge is already taken')
    taken = true
    return bridge
  },
})
