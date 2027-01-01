import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AskedInStep, Bridge, Calls, Followed, News, PlainCalls } from '../renderer/bridge'

const askInStep = <C extends keyof AskedInStep>(channel: C): AskedInStep[C] | null => ipcRenderer.sendSync(channel)
const call = <C extends keyof Calls>(channel: C, ...args: Parameters<Calls[C]>) => ipcRenderer.invoke(channel, ...args) as ReturnType<Calls[C]>
const hear = <C extends keyof News>(channel: C, cb: (...news: News[C]) => void) => void ipcRenderer.on(channel, (_e, ...news) => cb(...(news as News[C])))

// The theme (#114) is on <html> before the page's first paint (read in step from main), and System follows the OS live.
// So is the platform: on a Mac the header gives way to the OS's own window buttons from the first frame.
let theme = askInStep('settings:theme-now')!
const osLight = matchMedia('(prefers-color-scheme: light)')
const paint = () => (document.documentElement.dataset.theme = theme === 'system' ? (osLight.matches ? 'light' : 'dark') : theme)
// Full screen too (macOS hides the traffic lights there): asked in step for a reloaded page, then followed live.
const fullScreen = (on: boolean) => document.documentElement.toggleAttribute('data-full-screen', on)
const firstPaint = () => {
  document.documentElement.dataset.platform = process.platform
  fullScreen(askInStep('window:full-screen-now') === true)
  paint()
}
hear('window:full-screen', (on) => document.documentElement && fullScreen(on))
osLight.addEventListener('change', paint)
// The preload runs before <html> exists: paint once the parser adds it, a microtask, so still before the first frame.
if (document.documentElement) firstPaint()
else new MutationObserver((_, seen) => document.documentElement && (seen.disconnect(), firstPaint())).observe(document, { childList: true })

/** What stands now, then every change of it. Main may send a change before its answer to the first ask arrives: that answer is older, and is dropped. */
function follow<C extends Followed>(channel: C, cb: (...news: News[C]) => void) {
  let heard = false
  hear(channel, (...news) => ((heard = true), cb(...news)))
  void ipcRenderer.invoke(channel).then((first) => heard || cb(...([first] as News[C])))
}

/** The functions of one part of the Bridge that only pass their arguments on to main, by name. */
type Plain<G extends keyof Bridge> = { [F in keyof Bridge[G] & string]: `${G}:${F}` extends keyof PlainCalls ? F : never }[keyof Bridge[G] & string]
const calls = <G extends keyof Bridge, F extends Plain<G>>(part: G, ...names: F[]) =>
  Object.fromEntries(names.map((name) => [name, (...args: unknown[]) => ipcRenderer.invoke(`${part}:${name}`, ...args)])) as Pick<Bridge[G], F>

// What each call does, and what it may be given, is said once: at Bridge in src/renderer/bridge.ts. Main checks what it is given.
// No call takes a path of the page's choosing: Scenes share this page's origin and must not point KapeCut at a file or folder. Only a real drop from
// the OS gives a File a path on the disk, so a Scene cannot forge one, and what the open dialog picked stays in main (ADR 0004, 0016).
const pathOf = (file: File) => webUtils.getPathForFile(file)
const bridge: Bridge = {
  project: {
    ...calls('project', 'state', 'choose', 'create', 'start', 'openRecent', 'close', 'removeRecent', 'edit', 'musicDown', 'putIn', 'swap', 'editParts', 'brand', 'giveBrand', 'takeStep', 'putBack', 'history', 'keepHistory', 'keepOutside', 'deleteScene', 'trashPage', 'moveScene'),
    drop: (files, mayOpen) => call('project:drop', files.map(pathOf), mayOpen),
    onUndoNames: (cb) => follow('project:undoNames', cb),
    onLostEdits: (cb) => follow('project:lostEdits', cb),
  },
  home: { ...calls('home', 'films', 'rename', 'show', 'look', 'delete'), onFilm: (cb) => hear('home:film', cb) },
  templates: calls('templates', 'list', 'use', 'none', 'style', 'rename', 'delete'),
  packs: { ...calls('packs', 'look', 'share', 'choose', 'install', 'drop'), open: (file) => call('packs:open', pathOf(file)) },
  skills: { ...calls('skills', 'list', 'here', 'add', 'choose', 'remove'), is: (file) => call('skills:is', pathOf(file)), take: (file) => call('skills:take', pathOf(file)) },
  brands: calls('brands', 'list', 'make', 'copy', 'change', 'logo', 'font', 'use', 'show', 'delete', 'ofNew', 'pick', 'begin'),
  saveTemplate: calls('saveTemplate', 'look', 'begin', 'write', 'finish', 'abort'),
  reference: {
    ...calls('reference', 'get', 'choose', 'cancel', 'use', 'remove'),
    take: (file) => call('reference:take', pathOf(file)),
    onProgress: (cb) => hear('reference:progress', cb),
  },
  brief: calls('brief', 'get', 'set'),
  voice: calls('voice', 'look', 'pick', 'sample', 'key', 'page'),
  study: { ...calls('study', 'get', 'start', 'stop', 'copy'), onNews: (cb) => hear('study:news', cb) },
  footage: {
    ...calls('footage', 'list', 'files', 'pick', 'move', 'stop', 'remove', 'voice', 'wave', 'pace'),
    take: (what, into) => call('footage:take', Array.isArray(what) ? what.map(pathOf) : what.id, into),
    onProgress: (cb) => hear('footage:progress', cb),
    onCheck: (look) =>
      hear('footage:check', (id, file, kind) =>
        void look(file, kind).then((seen) => call('footage:checked', id, seen), (e) => call('footage:checked', id, null, e instanceof Error ? e.message : String(e))),
      ),
  },
  cutOut: { ...calls('cutOut', 'state', 'start', 'go', 'stop', 'placed'), onNews: (cb) => hear('cutOut:news', cb) },
  files: calls('files', 'list', 'choose'),
  clipboard: calls('clipboard', 'write'),
  window: { ...calls('window', 'minimize', 'toggleMaximize', 'close'), onMaximized: (cb) => follow('window:maximized', cb) },
  menu: { ...calls('menu', 'set', 'edit'), onRun: (cb) => hear('menu:run', cb) },
  tools: () => call('tools'),
  setupPassed: () => call('setupPassed'),
  media: () => call('media'),
  recheckTools: () => call('recheckTools'),
  installSkill: () => call('installSkill'),
  runInstall: (id) => call('runInstall', id),
  videoTools: { ...calls('videoTools', 'state', 'begin', 'stop', 'about'), onNews: (cb) => hear('videoTools:news', cb) },
  ready: { ...calls('ready', 'state', 'again', 'pass', 'copy'), onNews: (cb) => hear('ready:news', cb) },
  captions: { ...calls('captions', 'state', 'begin', 'stop', 'seen'), onNews: (cb) => hear('captions:news', cb), onHeard: (cb) => hear('captions:heard', cb) },
  pauses: { ...calls('pauses', 'state', 'find', 'stop'), onNews: (cb) => hear('pauses:news', cb) },
  settings: {
    ...calls('settings', 'get', 'setIdleMinutes', 'setSwitch', 'markGuideSeen', 'next', 'setNext'),
    setTheme: async (t) => ((theme = await call('settings:setTheme', t)), paint(), theme),
  },
  updates: { ...calls('updates', 'version', 'check', 'download', 'install', 'byLine', 'later', 'news', 'seen'), onStatus: (cb) => follow('updates:status', cb) },
  agent: {
    ...calls('agent', 'found', 'start', 'stop', 'ask', 'dropAsk', 'left', 'leave'),
    onAsks: (cb) => follow('agent:asks', cb),
    // Main has the page say what is in the film, or have it checked: look hands the job to a hidden window and gives what was seen there. A page that loads meanwhile gets what still waits.
    onFilm: (answer) => { // a signal does not come through the bridge
      const at = new Map<number, { stopped: boolean }>()
      const take = (...[id, ask]: News['film:ask']) => {
        if (at.has(id)) return
        const stop = { stopped: false }
        at.set(id, stop)
        answer(ask, () => stop.stopped, (job) => call('film:look', id, job)).catch((e) => (stop.stopped || console.error('[kapecut] The film could not be looked at:', e), null)).then((all) => call('film:answer', id, all))
      }
      hear('film:ask', take)
      hear('film:drop', (id) => { if (at.has(id)) at.get(id)!.stopped = true })
      void call('film:waiting').then((all) => all.forEach(({ id, ask }) => take(id, ask)))
    },
    onLook: (cb) => hear('agent:look', cb),
    onNews: (cb) => {
      let early: News['agent:news'][0][] | null = [] // a log, so not follow(): what came before the first answer is told after it, and what is in both once
      hear('agent:news', (news) => (early ? void early.push(news) : cb(news)))
      return call('agent:news').then((past) => {
        const last = past.at(-1)
        const newer = early!.filter((e) => !last || e.run > last.run || (e.run === last.run && e.n > last.n))
        early = null
        for (const news of [...past, ...newer]) cb(news)
      })
    },
  },
  connect: { ...calls('connect', 'look', 'begin', 'use', 'stop', 'key', 'whose', 'add', 'useAccount', 'nameAccount', 'removeAccount', 'models', 'model'), onProgress: (cb) => hear('connect:progress', cb) },
  ahead: calls('ahead', 'draw', 'kept', 'close'),
  activity: { ...calls('activity', 'read'), onAdded: (cb) => hear('activity:added', cb) },
  onFileSaved: (cb) => hear('fileSaved', cb),
  notes: calls('notes', 'write', 'image'),
  export: calls('export', 'check', 'begin', 'write', 'finish', 'abort', 'show', 'setRunning'),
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
