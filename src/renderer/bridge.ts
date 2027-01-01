import type { AgentNews } from '../main/agent-bridge'
import type { AgentName, ProgramName } from '../main/agents'
import type { Ask, Left, PageAsk } from './agent/film'
import type { LookAt, LookJob } from './agent/look-job'
import type { AheadAnswer, AheadAsk, AheadKept } from './viewer/ahead-job'
import type { Problem, Progress } from '../main/connect'
import type { Connected } from '../main/connect-bridge'
import type { Models } from '../main/models'
import type { EditRole, MenuModel, RunFromMenu } from '../main/menu'
import type { Packing } from '../main/pack'
import type { FoundPack, InstallAs } from '../main/pack-bridge'
import type { FilmLook, Loaded, Pick } from '../main/save-template'
import type { NextAis } from '../main/next-ai'
import type { Settings, Switch, Theme } from '../main/settings'
import type { Lost } from '../main/hand-wins'
import type { Taken } from '../main/project-files'
import type { Saved } from '../main/saved-news'
export type { Saved }
import type { Ready } from '../main/getting-ready'
import type { Checks, Media } from '../main/setup-checks'
import type { ToolsState } from '../main/video-tools'
import type { UndoNames } from '../main/undo-list'
import type { UpdateStatus } from '../main/update-status'
import type { Activity } from './crew/activity'
import type { FilmFolder, HomeFilm } from './home/film'
import type { Range } from './notes/notes'
import type { Choice } from './new-project/choice'
import type { CutAsk, CutOut, CutState } from './cut-out/cut-out'
import type { Asset, Clip, FootageProgress, Into, Look, Opens, Picked, Taken as TakenClips } from './footage/footage'
import type { CaptionsNews } from './captions/says'
import type { PausesNews, Speech } from './pauses/pauses'
import type { Brief } from './new-project/brief'
import type { Study } from './new-project/teardown'
import type { Added, Skill } from './skills/skills'
import type { Brand, BrandChange, Brands, FontRole, Ground } from './brand/brand'
import type { Reference } from './style/reference'
import type { ListedTemplate, Style } from './style/template'
import type { Voice, VoiceNow } from './voice/voice'
import type { TimeShift } from './timeline/strip-edits'
import type { EditChanges } from './viewer/edits'
import type { SpeechNow } from './viewer/loud'
import type { Audio, HandKey, Project, SceneEntry } from './viewer/project'
import type { VoiceWave } from './viewer/voices'

/** What the page may change in project.json by itself (KEYS in viewer/project.ts). */
export type Editable = { [K in HandKey]?: Project[K] }

/** An Audio file for the Export. length: seconds it is long, as the page decoded it. */
export type ExportSound = Audio & { length?: number }

/** What main offers the app page. The preload and main are typed from this: a change here fails the typecheck until both follow (see Calls below). */
export type Bridge = {
  project: {
    /** session: the Session file's absolute path (ADR 0005). skill: the shipped SKILL.md's (ADR 0008). opened: which open
     *  of a Project this is (a reload keeps it). opens: one opens by itself once the checks have passed. */
    state(): Promise<{ current: string | null; opens: boolean; recent: string[]; session: string; skill: string; opened: number }>
    choose(): Promise<string | undefined>
    /** Makes an empty folder for a new video and opens it (#113). Resolves as choose does; throws when it cannot be made. */
    create(): Promise<string | undefined>
    /** Writes the size and the Platforms into the open Project's project.json. Throws when it has a film. */
    start(choice: Choice): Promise<void>
    /** A drop on the window: one folder opens as a Project, files are copied into the open one. Resolves to a message. */
    drop(files: File[], mayOpen: boolean): Promise<string | undefined>
    openRecent(dir: string): Promise<string | undefined>
    /** Closes the open one and goes Home. Resolves to why not; the page then loads again. */
    close(): Promise<string | undefined>
    /** Takes `dir` off Recent Projects, never touching the folder. Throws when it is not on the list. Resolves to the list. */
    removeRecent(dir: string): Promise<string[]>
    /** Writes one edit into project.json, which Undo then has by `name`: what differs between `from`, the keys as the page
     *  had them, and `to`. hold: shared by the writes of one held key, which are one step. True: the file has more than
     *  the page knows, read it again. Throws when someone else changed the same value meanwhile. */
    edit(edit: { name: string; from: Editable; to: Editable; hold?: string }): Promise<boolean>
    /** Has the Volume points of the film's music placed where somebody speaks now (ADR 0043), as part of the newest step of Undo. audio: the film's sounds then. placed: which of them have
     *  points that are KapeCut's own. changed: project.json did. */
    musicDown(now: SpeechNow): Promise<{ audio: Audio[]; placed: number[]; changed: boolean }>
    /** Puts clips and photos of the Project into the film without an AI (ADR 0031): a page KapeCut writes for each, a Strip from place `index` on, in this
     *  order, and the voice of a clip with it. seconds: 0 for a photo. sounds: music put in with them. at: Project time of that cut. The first ones make the film. Read project.json
     *  again after. Resolves to the places of the new Strips. Throws during an Export. */
    putIn(what: { mine: { file: string; width: number; height: number; seconds: number }[]; sounds?: string[]; index: number; at: number }): Promise<{ first: number; count: number }>
    /** Puts another clip or photo in the place of the one Strip `index` shows (ADR 0031), in one step: place, length, speed, join, loudness and hand edits
     *  stay. page: that Strip's file. was: the size and length of the one before. at: Project time the Strip ends at. shorter: the new one is, so the film is
     *  too. Read project.json and edits.json again after. Throws during an Export. cut: the speaker of that clip alone, for those seconds (ADR 0033). also: the other Strips of it that change with it.
     *  same: it is the same clip as before, so its sound stays as it is too; this names the step for Undo. */
    swap(what: { mine: { file: string; width: number; height: number; seconds: number; cut?: Omit<CutOut, 'of'> }; same?: string; index: number; also?: number[]; page: string; was: { w: number; h: number; seconds: number; photo: boolean }; at: number }): Promise<{ shorter: boolean }>
    /** Writes one edit of the Parts' values into edits.json (ADR 0015); null puts a value back. Undo has it by `name`, hold as in
     *  edit. Throws when that file cannot be read, or during an Export. */
    editParts(edit: { name: string; changes: EditChanges; hold?: string }): Promise<void>
    /** The film's own Brand (ADR 0041), null without one. Throws when it is damaged. */
    brand(): Promise<Brand | null>
    /** Gives a film without one a copy of the user's Brand `id`. Undo has it by `name`, and the edits of the same hold and name are one step with it. */
    giveBrand(id: string, name: string, hold: string): Promise<void>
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
  /** Home (ADR 0034). Each takes a film of the list only, and throws in words for the user. To open one: project.openRecent; off the list: project.removeRecent. */
  home: {
    /** All of them, newest first. Main then makes the stills that are missing or old, and tells of each. */
    films(): Promise<HomeFilm[]>
    /** Another name in its project.json; the folder keeps its own. */
    rename(dir: string, name: string): Promise<void>
    /** Opens the folder it is in, with it picked. */
    show(dir: string): Promise<void>
    /** What goes to the trash with it. Throws when it may not go. */
    look(dir: string): Promise<FilmFolder>
    /** Looks at it once more, then moves its folder to the OS trash and takes it off the list. */
    delete(dir: string): Promise<void>
    onFilm(cb: (film: HomeFilm) => void): void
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
  /** Packs (ADR 0029): one of the user's own Templates as one file, and the way back in. One is open at a time. Each throws in words for the user. */
  packs: {
    /** What sharing this Template would put in the file. Throws when something private in it cannot go. */
    look(id: string): Promise<Packing>
    /** Asks where, then writes it. from: who it says it is from, '' for nobody. Resolves to the name of the file, null when the user picked no place. */
    share(id: string, from: string): Promise<string | null>
    /** Opens and checks a dropped pack. Nothing of it is a Template yet; its clip and still answer at /packs/<n>/. */
    open(file: File): Promise<FoundPack>
    /** The same for one from the open dialog. null: the user picked none. */
    choose(): Promise<FoundPack | null>
    /** Puts the open pack on the list: under its own name, under `other`, or in the place of the user's own of that name, which goes to the OS trash.
     *  Resolves to its id. A failure leaves nothing of it. */
    install(how: InstallAs): Promise<string>
    /** The user said no: nothing of it stays. */
    drop(): Promise<void>
  }
  /** Directions for the user's AI, copied into the open Project (ADR 0038). What adds one throws in words for the user, and leaves nothing of it then. */
  skills: {
    /** Those with the film. */
    list(): Promise<Skill[]>
    /** Those the user's programs keep on this computer. */
    here(): Promise<Skill[]>
    /** id: of one on this computer. */
    add(id: string): Promise<Added>
    /** From the open dialog. null: the user picked nothing. */
    choose(what: 'file' | 'folder'): Promise<Added | null>
    /** Whether what was dropped is a skill, and no file for the film. */
    is(file: File): Promise<boolean>
    take(file: File): Promise<Added>
    remove(id: string): Promise<void>
  }
  /** The user's Brands (ADR 0041). A logo and a font come as their bytes, never as a path. A file of one is at /brands/<id>/<file>. Each throws in words for the user, and leaves the Brand as it was then. */
  brands: {
    list(): Promise<Brands>
    /** Both resolve to the id of the new one. */
    make(): Promise<string>
    copy(id: string): Promise<string>
    change(id: string, to: BrandChange): Promise<void>
    /** data: null takes it out. clear: it has no ground of its own. */
    logo(id: string, ground: Ground, data: Uint8Array | null, clear: boolean): Promise<void>
    /** name: of the file, for one that does not say what it is called. */
    font(id: string, role: FontRole, data: Uint8Array, name: string): Promise<void>
    /** The one for new films. null: none. */
    use(id: string | null): Promise<void>
    /** Opens the folder it is in, with it picked. */
    show(id: string): Promise<void>
    /** Moves its folder to the OS trash. No film changes. */
    delete(id: string): Promise<void>
    /** What the Brand of the film that is being begun is called: its own, or the one it gets by begin. */
    ofNew(): Promise<string | null>
    /** Gives it this one now. null: none, and it stays so. */
    pick(id: string | null): Promise<void>
    /** The film is about to be made: it gets the Brand for new films, unless it has one or the user wanted none. */
    begin(): Promise<void>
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
    set(told: { [K in 'way' | 'notes' | 'captions' | 'sounds']?: Brief[K] }): Promise<void>
  }
  /** Who speaks the film (ADR 0030). The page never sees the key of the user's account, and no call of it uses a character. */
  voice: {
    /** What is picked, and the voices of the account, which is asked for them. */
    look(): Promise<VoiceNow>
    /** Keeps it for this Project and for the next one. */
    pick(voice: Voice): Promise<void>
    /** The sample the account has of one of its voices, an MP3. */
    sample(id: string): Promise<Uint8Array>
    /** Has the user put in the key of their account, or take it out. Resolves once that is over: whether one was taken. */
    key(): Promise<boolean>
    /** Opens the page of the service where a voice is made. */
    page(): Promise<void>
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
    /** Has the sound at another speed, as high as before, made once. Resolves to its file (pacedFile in sounds.mjs). */
    pace(file: string, speed: number): Promise<string>
    /** How far the copying is, whoever began it; null: it ended. */
    onProgress(cb: (p: FootageProgress | null) => void): void
    /** Main asks whether the app can play or draw a copy: how it looks, or a throw in plain words. */
    onCheck(look: (file: string, kind: Opens) => Promise<Look>): void
  }
  /** "Cut out the speaker" (ADR 0033): one clip at a time, worked out in a window nobody sees. */
  cutOut: {
    state(): Promise<CutState>
    /** Makes a still first. from, to: the seconds the film uses. Throws a sentence for the user when it cannot begin. */
    start(ask: CutAsk): Promise<void>
    /** Go on: after the still, after trouble with the download, or with one that was not finished. */
    go(): Promise<void>
    /** Stop, Cancel and OK. */
    stop(): Promise<void>
    /** The film has the one that is done. */
    placed(): Promise<void>
    onNews(cb: (state: CutState) => void): void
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
  /** What must work before a film is begun (ADR 0044). state: null where nothing is asked. pass: goes on without it. copy: what to send to who makes KapeCut, to the clipboard. */
  ready: {
    state(): Promise<Ready | null>
    again(): Promise<void>
    pass(): Promise<void>
    copy(): Promise<void>
    onNews(cb: (ready: Ready) => void): void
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
  /** Where somebody speaks in a clip's voice (#134, ADR 0040), for findPauses (pauses/pauses.ts). */
  pauses: {
    state(): Promise<PausesNews>
    /** file: a voice of the Project. agreed: the user read how many MB are fetched, once, and wants them; without it `needs` says how many. null: stopped, or another one was asked for. */
    find(file: string, agreed?: boolean): Promise<Speech | { needs: number } | null>
    stop(): Promise<void>
    onNews(cb: (news: PausesNews) => void): void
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
    /** Turns an on/off setting, by its name in Settings: true for `snappingOff` turns snapping off. */
    setSwitch(name: Switch, set: boolean): Promise<void>
    /** The AIs that go on when one is used up, in the user's order (ADR 0042). */
    next(): Promise<NextAis>
    /** Refused with two of one maker. */
    setNext(on: boolean, order: AgentName[]): Promise<NextAis>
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
    /** Not now: quiet about that version until the next launch after a day. */
    later(): Promise<void>
    /** After an update: the version used before (null: not known, from before KapeCut kept it), whose followers are shown once. null: nothing to show. */
    news(): Promise<{ since: string | null } | null>
    seen(): Promise<void>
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
    /** A change of the film in the user's own words (#118), done at once or once the AI is done with what it is at. scene: what is on the Stage. picked: what it is about, for the AI. */
    ask(agent: AgentName, text: string, scene?: string, sceneTime?: number, picked?: string): Promise<'now' | 'waits'>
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
    begin(agent: ProgramName, again: boolean, renew: boolean): Promise<'ready' | Problem | 'stopped'>
    /** Opens the API key's own window (ADR 0028) and resolves once it is closed: whether a key was taken. The key is typed there, and no page hears of it. refused: its service does not take the one there is. */
    key(refused: boolean): Promise<boolean>
    /** Keeps the user's pick of one that is signed in. */
    use(agent: AgentName): Promise<void>
    /** Says in a window of the system whose accounts these are, which no page hears (ADR 0035). Resolves once it is closed. */
    whose(): Promise<void>
    /** Signs in to one more account of that AI. The one in use stays in use. */
    add(agent: ProgramName): Promise<'ready' | Problem | 'stopped'>
    /** id: null is the first one, which the user's own program has. */
    useAccount(agent: AgentName, id: string | null): Promise<void>
    nameAccount(agent: AgentName, id: string | null, name: string): Promise<void>
    /** Asks first. False: it stays. */
    removeAccount(agent: AgentName, id: string): Promise<boolean>
    /** The models the account in use of that AI has (ADR 0036). Its program is asked, so it takes a moment. */
    models(agent: AgentName): Promise<Models>
    /** Keeps the user's pick for that account. null: KapeCut and the program decide. */
    model(agent: AgentName, model: string | null, effort: string | null): Promise<Models>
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
  /** For files/saves.ts alone, which has the order everyone hears it in. */
  onFileSaved(cb: (saved: Saved) => void): void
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

// Bridge is the one description of what the page and main say to each other. The preload and main are checked against it: `handle` and `tell`
// (src/main/app-sender.ts) and src/preload/index.ts take their channels and types from here.
// A channel is named after its place in Bridge: project.openRecent is 'project:openRecent', and news drops its "on": agent.onAsks is 'agent:asks'.

type Fn = (...args: never[]) => unknown
type Place = { [G in keyof Bridge]: Bridge[G] extends Fn ? G : `${G}:${keyof Bridge[G] & string}` }[keyof Bridge]
type At<P> = P extends keyof Bridge ? Bridge[P] : P extends `${infer G extends keyof Bridge}:${infer F}` ? Bridge[G][F & keyof Bridge[G]] : never
type NewsPlace = Extract<Place, `on${string}` | `${string}:on${string}`>
type NewsChannel<P> = P extends `${infer G}:on${infer N}` ? `${G}:${Uncapitalize<N>}` : P extends `on${infer N}` ? Uncapitalize<N> : never

/** Where the preload does more than pass a call on: a File becomes its path on the disk, and main's questions to the page get an answer. */
type OwnCalls = {
  'project:drop': (paths: string[], mayOpen: boolean) => ReturnType<Bridge['project']['drop']>
  'reference:take': (path: string) => Promise<void>
  'packs:open': (path: string) => Promise<FoundPack>
  'skills:is': (path: string) => Promise<boolean>
  'skills:take': (path: string) => Promise<Added>
  /** A number: what the open dialog picked, by its id. */
  'footage:take': (what: string[] | number, into: Into) => Promise<TakenClips>
  'footage:checked': (id: number, seen: Look | null, why?: string) => Promise<void>
  'agent:news': () => Promise<AgentNews[]>
  'film:waiting': () => Promise<{ id: number; ask: PageAsk }[]>
  'film:look': (id: number, job: Omit<LookJob, 'look'>) => Promise<unknown>
  'film:answer': (id: number, answer: unknown) => Promise<void>
}
type OwnNews = {
  'footage:check': [id: number, file: string, kind: Opens]
  'film:ask': [id: number, ask: PageAsk]
  'film:drop': [id: number]
  'window:full-screen': [on: boolean]
}
/** News that main also answers when asked, with what stands now. */
export type Followed = 'project:undoNames' | 'project:lostEdits' | 'agent:asks' | 'window:maximized' | 'updates:status'

/** What main tells the page, by channel. */
export type News = { [P in Exclude<NewsPlace, 'footage:onCheck' | 'agent:onFilm'> as NewsChannel<P>]: Parameters<Extract<Parameters<At<P>>[0], Fn>> } & OwnNews
/** What the page asks main, by channel, passed on as it is. */
export type PlainCalls = { [P in Exclude<Place, NewsPlace | keyof OwnCalls>]: Extract<At<P>, Fn> }
/** Every channel main answers. */
export type Calls = PlainCalls & OwnCalls & { [C in Followed]: () => Promise<News[C][0]> }
/** What the preload asks for before the page's first paint, so in step. */
export type AskedInStep = { 'settings:theme-now': Theme; 'window:full-screen-now': boolean }

declare global {
  interface Window {
    kapecut: { take(): Bridge }
  }
}

// Taken as the page's first module runs, before any Scene frame exists. Scenes share this origin and can read
// parent.kapecut, but take() answers only once, so the bridge stays with the app.
export const kapecut = window.kapecut.take()
