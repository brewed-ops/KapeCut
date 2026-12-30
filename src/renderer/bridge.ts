import type { AgentNews } from '../main/agent-bridge'
import type { AgentName } from '../main/agents'
import type { Ask, Left, PageAsk } from './agent/film'
import type { LookAt, LookJob } from './agent/look-job'
import type { AheadAnswer, AheadAsk, AheadKept } from './viewer/ahead-job'
import type { Problem, Progress } from '../main/connect'
import type { Connected } from '../main/connect-bridge'
import type { EditRole, MenuModel, RunFromMenu } from '../main/menu'
import type { FilmLook, Loaded, Pick } from '../main/save-template'
import type { Settings, Theme } from '../main/settings'
import type { Lost } from '../main/hand-wins'
import type { Taken } from '../main/project-files'
import type { Checks, Media } from '../main/setup-checks'
import type { ToolsState } from '../main/video-tools'
import type { UndoNames } from '../main/undo-list'
import type { UpdateStatus } from '../main/update-status'
import type { Activity } from './crew/activity'
import type { Range } from './notes/notes'
import type { Choice } from './new-project/choice'
import type { Asset, Clip, FootageProgress, Into, Look, Opens, Picked, Taken as TakenClips } from './footage/footage'
import type { CaptionsNews } from './captions/says'
import type { Brief } from './new-project/brief'
import type { Study } from './new-project/teardown'
import type { Reference } from './style/reference'
import type { ListedTemplate, Style } from './style/template'
import type { TimeShift } from './timeline/strip-edits'
import type { EditChanges } from './viewer/edits'
import type { Audio, Project, SceneEntry } from './viewer/project'
import type { VoiceWave } from './viewer/voices'

/** The keys of project.json the page may change by itself (EDITABLE in src/main/project-files.ts). */
export type Editable = { name?: string; audio?: Project['audio']; platforms?: Project['platforms']; markers?: Project['markers']; scenes?: Project['scenes']; soundFollows?: boolean }

/** An Audio file for the Export. length: seconds it is long, as the page decoded it. */
export type ExportSound = Audio & { length?: number }

/** What main offers the app page (src/preload/index.ts). */
export type Bridge = {
  project: {
    /** session: the Session file's absolute path (ADR 0005). skill: the shipped SKILL.md's (ADR 0008). opened: which open
     *  of a Project this is (a reload keeps it). */
    state(): Promise<{ current: string | null; recent: string[]; session: string; skill: string; opened: number }>
    choose(): Promise<string | undefined>
    /** Makes an empty folder for a new video and opens it (#113). Resolves as choose does; throws when it cannot be made. */
    create(): Promise<string | undefined>
    /** Writes the size and the Platforms into the open Project's project.json. Throws when it has a film. */
    start(choice: Choice): Promise<void>
    /** A drop on the window: one folder opens as a Project, files are copied into the open one. Resolves to a message. */
    drop(files: File[], mayOpen: boolean): Promise<string | undefined>
    openRecent(dir: string): Promise<string | undefined>
    /** Takes `dir` off Recent Projects, never touching the folder. Throws when it is not on the list. Resolves to the list. */
    removeRecent(dir: string): Promise<string[]>
    /** Writes one edit into project.json, which Undo then has by `name`: what differs between `from`, the keys as the page
     *  had them, and `to`. hold: shared by the writes of one held key, which are one step. True: the file has more than
     *  the page knows, read it again. Throws when someone else changed the same value meanwhile. */
    edit(edit: { name: string; from: Editable; to: Editable; hold?: string }): Promise<boolean>
    /** Writes one edit of the Parts' values into edits.json (ADR 0015); null puts a value back. Undo has it by `name`, hold as in
     *  edit. Throws when that file cannot be read, or during an Export. */
    editParts(edit: { name: string; changes: EditChanges; hold?: string }): Promise<void>
    /** Undoes the newest edit or makes the last one undone again, after every write on its way; null: there is none.
     *  Read project.json and edits.json again after. Throws during an Export. */
    takeStep(way: 'undo' | 'redo'): Promise<Taken | null>
    /** Called with what Undo and Redo would take now, then on every change. */
    onUndoNames(cb: (names: UndoNames) => void): void
    /** Called with the user's hand edits that a save from outside changed or dropped (#105), then on every change; none: []. */
    onLostEdits(cb: (lost: Lost[]) => void): void
    /** Puts all of them back in one step and keeps what else was saved. Read project.json and edits.json again after.
     *  Throws during an Export. */
    putBack(): Promise<void>
    /** How the open film was made (ADR 0026), null when nothing is known of it: what the page gave keepHistory. */
    history(): Promise<unknown>
    /** dir: the Project it is of. Nothing happens when that is no longer the open one. Throws when it is too big, or no history. */
    keepHistory(dir: string, history: object): Promise<void>
    /** The film stays as saved, and those are no hand edits any more. */
    keepOutside(): Promise<void>
    /** Takes Scene `index` (named `file`) out of project.json and moves its page to the OS trash. Throws on the last Scene,
     *  when the list on disk no longer has `file` there, or during an Export. Resolves to the list it took the Scene from.
     *  cut: the film time that goes with it, which sounds and markers follow when the Project says so. */
    deleteScene(index: number, file: string, cut: TimeShift): Promise<SceneEntry[]>
    /** Moves a Scene's page that is not in the film to the OS trash. Throws when it is in it, or during an Export. */
    trashPage(file: string): Promise<void>
    /** Moves Scene `from` to the place of Scene `to` in project.json. Throws when either is no longer there, or during an Export. */
    moveScene(from: { index: number; file: string }, to: { index: number; file: string }): Promise<void>
  }
  /** The style screen (ADR 0011). Main logs each Template it skips. */
  templates: {
    list(): Promise<ListedTemplate[]>
    /** Makes a Template the open Project's Style; the one it has goes to the OS trash. 'edited': that one was changed by
     *  hand, so nothing happened, ask the user and call again with sure. Throws when a style folder is there that is no
     *  Style, or during an Export. */
    use(id: string, sure: boolean): Promise<'done' | 'edited'>
    /** Takes the Style out again, to the OS trash. Without one, or with a style folder that is no Style, nothing happens. */
    none(): Promise<void>
    /** The open Project's Style as it is on disk now, null without one. */
    style(): Promise<Style | null>
    /** The user's own only (#85). rename throws on a name that is taken; delete moves the folder to the OS trash. */
    rename(id: string, name: string): Promise<void>
    delete(id: string): Promise<void>
  }
  /** Saves the open film's look as a Template of the user's own (#85). The Project is only read. */
  saveTemplate: {
    look(loaded: Loaded): Promise<FilmLook>
    /** Puts the picked Scenes and the Style in a hidden folder, whose pages then answer at /saving/<page>. left: by Scene, the
     *  pictures and footage the user did not take. */
    begin(pick: Pick, loaded: Loaded): Promise<{ scenes: { file: string; page: string }[]; left: Record<string, string[]> }>
    /** The clip, as exportVideo streams it. */
    write(data: Uint8Array, position: number): Promise<void>
    /** Makes the clip and the still, checks the whole and puts it on the list. A failure leaves nothing. */
    finish(stillAt: number): Promise<void>
    /** Stops at any point and leaves nothing. Resolves to the Project files its Scenes asked for and did not get. */
    abort(): Promise<string[]>
  }
  /** The user's own reference (#84, ADR 0011), one job at a time, none during an Export. */
  reference: {
    /** As it is on disk now, null without one. */
    get(): Promise<Reference | null>
    /** Makes the stills of a dropped file, in place of the ones before. Throws what is wrong with it, or 'Cancelled'. */
    take(file: File): Promise<void>
    /** The same for a file from the open dialog. false: the user picked none. */
    choose(): Promise<boolean>
    cancel(): Promise<void>
    /** Makes the Agent's Style the Project's. 'edited': as with a Template, ask and call again with sure. */
    use(sure: boolean): Promise<'done' | 'edited'>
    /** To the OS trash, the Agent's sample with it. */
    remove(): Promise<void>
    /** How far the stills are, 0 to 1. */
    onProgress(cb: (done: number) => void): void
  }
  /** What the user told the new Project (#115, ADR 0018): null, nothing yet. set keeps what it is given and leaves the rest; main alone says
   *  what `follow` and `studied` are. Quitting waits for it. */
  brief: {
    get(): Promise<Brief | null>
    set(told: { [K in 'way' | 'notes' | 'captions']?: Brief[K] }): Promise<void>
  }
  /** The study of the video to follow (#117, ADR 0019): measured, then described by the user's Agent. One at a time, only for a button
   *  the user pressed. What is found is kept as it comes, and a start goes on from there. */
  study: {
    /** How it stands: the one at work, or what is on the disk of this very video. */
    get(): Promise<Study>
    /** Resolves once it began; the rest is news. Throws a sentence for the user when it cannot. */
    start(agent: AgentName): Promise<void>
    stop(): Promise<void>
    /** Puts the moments found so far on the clipboard, as JSON. */
    copy(): Promise<void>
    onNews(cb: (study: Study) => void): void
  }
  /** The user's own clips (#114, ADR 0017), each with its voice as an Audio file, and their pictures, sounds and fonts. One job at a time, none during an Export. */
  footage: {
    /** Those still on the disk, in the order they came. */
    list(): Promise<Clip[]>
    /** The other files of the user's: pictures, sounds, fonts. */
    files(): Promise<Asset[]>
    /** Copies dropped files, and those in dropped folders, into the Project. What cannot be used is in `refused`; it
     *  throws only when none can be taken now. A Project switch or a reload of the page stops it. into 'follow': one video, which
     *  becomes the one to follow in the brief; the one before goes to the OS trash once it is there. */
    take(what: File[] | Picked, into: Into): Promise<TakenClips>
    /** The open dialog, for take. null: the user picked nothing. */
    pick(into: Into): Promise<Picked | null>
    /** The video went into the wrong box: a clip becomes the video to follow and changes places with the one there, the video to
     *  follow becomes a clip. Nothing is copied. */
    move(file: string): Promise<void>
    /** Ends the copying: the job then resolves with `stopped`. */
    stop(): Promise<void>
    /** Takes a clip and its voice, or another file, out of the Project, to the OS trash. The film is not looked at. */
    remove(file: string): Promise<void>
    /** The user says whether somebody speaks in a sound file of theirs: their voice, or music. */
    voice(file: string, voice: boolean): Promise<void>
    /** How long the voice of a clip is and how its wave looks; the first time for one an older KapeCut took in it is worked out now. null: this is no such file, or it cannot be done. */
    wave(file: string): Promise<VoiceWave | null>
    /** How far the copying is, whoever began it; null: it ended. */
    onProgress(cb: (p: FootageProgress | null) => void): void
    /** Main asks whether the app can play or draw a copy: how it looks, or a throw in plain words. */
    onCheck(look: (file: string, kind: Opens) => Promise<Look>): void
  }
  /** The open Project's files ('/'-separated). choose copies picked files in and resolves to a message. */
  files: {
    list(): Promise<string[]>
    choose(): Promise<string>
  }
  /** The system clipboard (Electron's, so it works without page focus). */
  clipboard: { write(text: string): Promise<void> }
  window: {
    minimize(): Promise<void>
    toggleMaximize(): Promise<void>
    close(): Promise<void>
    /** Called with the current state, then on every change. */
    onMaximized(cb: (maximized: boolean) => void): void
  }
  /** The native menu bar (#67): shows the window menus' items; onRun hears its clicks and accelerators. */
  menu: {
    set(model: MenuModel): Promise<void>
    /** Undo, copy and the like in the focused text field. */
    edit(role: EditRole): Promise<void>
    onRun(cb: RunFromMenu): void
  }
  /** The Setup window's checks (#89), also listed in Settings. */
  tools(): Promise<Checks>
  /** True once every check has passed in this run, so a page reload skips the Setup window. */
  setupPassed(): Promise<boolean>
  /** ffmpeg and ffprobe, the user's own or KapeCut's (#121). begin: fetches them when they are missing. about: opens the page of their licence or source code. */
  videoTools: {
    state(): Promise<ToolsState>
    begin(): Promise<void>
    stop(): Promise<void>
    about(what: 'licence' | 'source'): Promise<void>
    onNews(cb: (state: ToolsState) => void): void
  }
  /** Captions from what is said in the clips (#120, ADR 0023). begin fetches what it needs, whose size `state` says, and listens. */
  captions: {
    state(): Promise<CaptionsNews>
    begin(): Promise<void>
    stop(): Promise<void>
    /** That nobody speaks was read. */
    seen(): Promise<void>
    onNews(cb: (news: CaptionsNews) => void): void
    /** There are new words in .kapecut/words.json. */
    onHeard(cb: () => void): void
  }
  /** ffmpeg and ffprobe only, for Export. Waits until they are there. */
  media(): Promise<Media>
  /** The checks again, after re-reading PATH from the registry on Windows (an install since launch). */
  recheckTools(): Promise<Checks>
  /** Copies the repo's skill over the installed one (main fixes both paths), then checks again. */
  installSkill(): Promise<Checks>
  /** Opens a visible terminal running a Setup row's install command; main picks it by the row id, never page text. */
  runInstall(id: string): Promise<void>
  /** settings.json in app data. Each setter resolves to the value saved; main refuses idle minutes but 1 to 120 and a
   *  theme not in Theme. setTheme also repaints the page (the preload keeps data-theme on <html>). */
  settings: {
    /** hushed: a hidden run, where nothing of the Crew is heard. */
    get(): Promise<Settings & { hushed?: true }>
    setIdleMinutes(n: number): Promise<number>
    setTheme(t: Theme): Promise<Theme>
    /** Whether the Crew's cursors fly for what the Agent saves (#76). */
    setLiveCursors(on: boolean): Promise<boolean>
    /** Whether the AI is asked to save the film in steps, so it is seen being built (ADR 0022). */
    setLiveBuild(on: boolean): Promise<boolean>
    /** Whether the Crew is heard (ADR 0026). */
    setCrewSounds(on: boolean): Promise<boolean>
    /** Whether a drag on the Timeline catches on what is near (#95). */
    setSnapping(on: boolean): Promise<boolean>
    /** Whether the safe zone shows over the picture (#88). */
    setSafeZone(on: boolean): Promise<boolean>
    /** Keeps the Guide seen, so it never opens by itself again (#27). */
    markGuideSeen(): Promise<boolean>
  }
  /** Updates from GitHub Releases (#138). Each step acts on the status main holds; none takes a URL or a version. */
  updates: {
    version(): Promise<string>
    check(): Promise<void>
    download(): Promise<void>
    install(): Promise<void>
    /** The Mac's step: copies the line that installs the newest version and opens Terminal to paste it in. */
    byLine(): Promise<void>
    /** Called with the current status, then on every change. */
    onStatus(cb: (s: UpdateStatus) => void): void
  }
  /** Runs the user's own Agent on the open Project (ADR 0016), one run at a time, only for a button the user pressed. */
  agent: {
    /** Those on this computer that KapeCut can start. */
    found(): Promise<AgentName[]>
    /** text: the whole job, which goes in as data. Resolves once started; the rest is news. Throws a sentence for the user
     *  when it cannot start. */
    start(agent: AgentName, text: string): Promise<void>
    /** Ends it and all it started. Its last news is then `failed`, reason `stopped`. Nothing at work: does nothing. */
    stop(): Promise<void>
    /** A change of the film in the user's own words (#118), done at once or once the AI is done with what it is at. scene: what is on the Stage. */
    ask(agent: AgentName, text: string, scene?: string, sceneTime?: number): Promise<'now' | 'waits'>
    /** Takes one back that is not begun. */
    dropAsk(id: number): Promise<void>
    /** What was left undone when KapeCut closed, null while a run is at work. */
    left(): Promise<Left>
    /** The user wants the film as it is: nothing is left undone any more. No file of the film changes. */
    leave(): Promise<void>
    /** Called with all that was asked of this film, then on every change. */
    onAsks(cb: (all: Ask[]) => void): void
    /** For main, which can draw no Scene: answers what it asks about the film. stopped: nobody waits for the answer any more. */
    onFilm(answer: (ask: PageAsk, stopped: () => boolean, look: (job: Omit<LookJob, 'look'>) => Promise<unknown>) => Promise<unknown>): void
    /** KapeCut checks the film and has come to this Scene. */
    onLook(cb: (at: LookAt) => void): void
    /** Called with all news of the open Project's last run, also after a reload, then with each as it comes. A run is over
     *  with `done`, `failed`, `needs-sign-in` or `plan-used-up`: exactly one, always the last. Resolves once what was there
     *  already is told. */
    onNews(cb: (news: AgentNews) => void): Promise<void>
  }
  /** For connect/ alone (#112): anything else asks its connect(). */
  connect: {
    /** Asks each program whether it is signed in, so it takes a moment. */
    look(): Promise<Connected>
    /** Installs it when needed (renew: also when it is there, for the newest) and signs in. An earlier one still at work ends first, as 'stopped'. */
    begin(agent: AgentName, again: boolean, renew: boolean): Promise<'ready' | Problem | 'stopped'>
    /** Keeps the user's pick of one that is signed in. */
    use(agent: AgentName): Promise<void>
    stop(): Promise<void>
    onProgress(cb: (p: Progress) => void): void
  }
  /** The hidden window that draws the film ahead of Play (ADR 0025). For viewer/ahead.ts alone. */
  ahead: {
    /** One at a time, in the order asked. null: it did not answer, or the window was closed. */
    draw(ask: AheadAsk): Promise<AheadAnswer | null>
    /** What is on disk of a Scene as it is now, from when it was drawn before. null: nothing. */
    kept(scene: Omit<AheadAsk, 'v' | 'piece' | 'quick' | 'at'>): Promise<AheadKept | null>
    /** Closes it, with all its memory. The next draw opens another. */
    close(): Promise<void>
  }
  /** The activity log (ADR 0010). */
  activity: {
    /** The lines added since byte `from`; null: those already there. */
    read(from: number | null): Promise<Activity>
    /** Called when the file changed: added to, shortened or deleted. */
    onAdded(cb: () => void): void
  }
  /** own: the app wrote it itself (an Export's MP4), so it is not Claude activity. copied: the user added it through the
   *  app (a drop, Add files): activity, but not the Agent's work. */
  onFileSaved(cb: (file: string, own: boolean, copied: boolean, asked: boolean) => void): void
  notes: {
    write(json: string): Promise<void>
    image(n: number, png: Uint8Array | null): Promise<void>
  }
  export: {
    /** Throws naming a missing Audio file, or when ffmpeg cannot mix. */
    check(audio: ExportSound[]): Promise<void>
    /** range: the Project time the video shows, when that is not the whole film. */
    begin(defaultName: string, audio: ExportSound[], range?: Range): Promise<string | null>
    write(data: Uint8Array, position: number): Promise<void>
    /** Resolves to the file it wrote: beside the one the user picked, under a free name, when that one is locked. */
    finish(): Promise<string>
    abort(): Promise<void>
    /** Opens the folder of the last exported file with the file picked. false: that file is gone. */
    show(): Promise<boolean>
    /** true from the Export click until it ends: the window then keeps full speed even when hidden or minimised. */
    setRunning(on: boolean): Promise<void>
  }
}

declare global {
  interface Window {
    kapecut: { take(): Bridge }
  }
}

// Taken as the page's first module runs, before any Scene frame exists. Scenes share this origin and can read
// parent.kapecut, but take() answers only once, so the bridge stays with the app.
export const kapecut = window.kapecut.take()
