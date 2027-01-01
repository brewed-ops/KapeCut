import { clipName, isTwin, nameClips } from './viewer/clip-name'
import { keepHand, NEWER, NO_SCENES, parseProject, parseStart, projectUrl, type Project, type Size, type Start } from './viewer/project'
import { filmBeats } from './viewer/events'
import { filmParts, fullColour, partsOn, type FilmPart, type Part } from './viewer/parts'
import { createEdits, editKey, merge, valuesAt, withChanges, type EditChanges, type Edits, type SceneEdits } from './viewer/edits'
import { ownValues, partTimes, setEdits } from './viewer/scene'
import { createOwnFile } from './viewer/own-file'
import { sceneFrame, smallApart, type SceneFrame } from './viewer/scene-frame'
import { createScenePages, SceneThrew, type Scene, type Shown } from './viewer/scene-pages'
import { createTransport, MAX_SPEED } from './viewer/transport'
import { frameAt } from './viewer/project-time'
import { createSmooth } from './viewer/smooth'
import { createAhead, LATE } from './viewer/ahead'
import type { AheadAsk } from './viewer/ahead-job'
import { smallCopy } from './viewer/small'
import { createMixer, movesPicture, NO_CARD, sidesOf } from './viewer/joins'
import { sceneLayout } from './viewer/scene-layout'
import { fileOf, stripOf } from './viewer/strips'
import { createAudio, loadLanes, secondsOf, type Lane, type PlacedLane } from './viewer/audio'
import { asVoice, decodePart, fillVoices, stretchAt } from './viewer/voices'
import { isVoiceOf, placedSounds, plainSound, type Placed } from './viewer/sounds'
import { exporting, exportFree, holdForTemplate, saveWaits, wireExport } from './export/export-ui'
import { exportOff, sayInHeader } from './export/header-line'
import { drawable } from './export/open-scenes'
import { wireNotes } from './notes/notes-ui'
import { look, OWN_FILES_TYPE, wirePutIn } from './by-hand/put-in'
import { wireFiles } from './files/files-ui'
import { brandFonts, fontsWith } from './over/fonts'
import { captionsOf as brandCaptions } from './brand/brand'
import { filmBrand, setFilmBrand } from './brand/film-brand'
import { wireGiveBrand } from './brand/give-brand'
import { logosOf, toBrand } from './brand/in-film'
import { isOver, OVER, OVER_PAGE, OVER_STRIP, overClock, overParts, usedOf, withHand } from './over/over'
import { wireOverEdits } from './over/over-edits'
import { wireWordsTab } from './over/words-ui'
import { wireOverStage } from './over/over-stage'
import { nearestCut } from './timeline/film-edits'
import { NONE } from './timeline/selection'
import { fileKind } from './files/kind'
import { onSaved } from './files/saves'
import { kapecut, type Editable } from './bridge'
import { $, errorText, lockConfirm, toast } from './dom'
import { aboutOf } from './agent/about'
import { ASK_LABELS, ASKS, brokenAsk } from './agent/asks'
import { brokenSays, isOurs, onOurs, setOurs } from './agent/ours'
import { connectPrompt, editablePrompt, filmPrompt, fixPrompt, partsPrompt, referencePrompt, restylePrompt, sceneFixPrompt, stylePrompt } from './agent/connect-prompt'
import { wireRun, type RunOf } from './agent/run-ui'
import { tellings } from './agent/telling-ui'
import { PLAN, readPlan, toCome, type FilmList, type Plan } from './agent/film'
import { showFirst } from './timeline/to-come'
import { wireFirst } from './timeline/first-ui'
import { isConnected, wireAgentStatus } from './agent/status-ui'
import { showSettingsRecent, wireSettings } from './settings/settings-ui'
import { wireBrandPage } from './brand/brand-page'
import { wireGuide } from './guide/guide-ui'
import { fillIcons, icon } from './icons'
import { wireReady } from './ready/ready-ui'
import { wireSetup } from './setup/setup-ui'
import { captionLines, captionParts, readStyle as readCaptionStyle, readWords, WORDS, type CaptionPart, type Words } from './captions/captions'
import { wireCaptionsTab, type Line } from './captions/captions-tab'
import { wireCaptions } from './captions/captions-ui'
import { wireVideoTools } from './video-tools/video-tools-ui'
import type { Picked } from './footage/footage'
import { wireHome } from './home/home-ui'
import { wireFootage } from './footage/footage-ui'
import { nearest, openVideo } from './video/kc-video'
import { menusChanged, provide } from './menus/commands'
import { wireMenus } from './menus/menus-ui'
import { askName } from './menus/rename-project'
import { inTurn } from './menus/turn'
import { wireUndo } from './menus/undo-ui'
import type { CutOutButtons } from './by-hand/clip-controls'
import { covers, type CutOut, type Used } from './cut-out/cut-out'
import { wireCutOut } from './cut-out/cut-out-ui'
import { teller, type Say } from './messages/messages-ui'
import { wireScenes } from './scenes/scenes-ui'
import { wireHandLost } from './timeline/hand-lost-ui'
import { wirePartEdits } from './timeline/part-edits'
import { wireMusicDown } from './timeline/music-down'
import { cutWithClips } from './timeline/sound-edits'
import { wireSelect } from './timeline/select-ui'
import { wireSilences } from './pauses/silences-ui'
import { pastThem, type LeftOut } from './viewer/left-out'
import { wireTools } from './timeline/tools-ui'
import { wireTimeline } from './timeline/timeline-ui'
import { wireCode } from './code/code-ui'
import { wireCrew } from './crew/crew-ui'
import { sounds } from './crew/sound-ui'
import { wireLive } from './crew/live-ui'
import { wirePacks } from './style/pack-ui'
import { refreshSkills, wireSkills } from './skills/skills-ui'
import { wireStyleScreen } from './style/style-screen'
import { wireSaveTemplate } from './style/save-template'
import { wireTemplatesTab } from './style/templates-tab'
import { wireReference } from './style/reference-ui'
import { wireControls } from './controls/controls-ui'
import { wireEffects } from './effects/effects-ui'
import { onFilm } from './effects/on-film'
import { wireSizes } from './panels/sizes'
import { wireTabs } from './panels/tabs'
import { asChoice, FIRST, saysOf, shapeOf } from './new-project/choice'
import type { Brief } from './new-project/brief'
import { SPEAK } from './voice/voice'
import { pickVoice } from './voice/voice-ui'
import { wireFollow } from './new-project/follow-ui'
import { wireNewProject } from './new-project/new-project-ui'
import { wireStudy } from './new-project/study-ui'
import { wireNow } from './now/now-ui'
import { goesPast } from './stage/spill'
import { wireStageEdit } from './stage/stage-edit'
import { stageUse, type OnStage } from './stage/stage-use'
import { wireShow, type Before } from './crew/show-ui'
import { wireUnsaved } from './crew/unsaved-ui'
import { atPart, type Thing } from './crew/show'
import { momentFor } from './crew/tour'
import { wireHistory } from './replay/history'
import { wireReplay } from './replay/replay-ui'
import { filmNow } from './replay/story'
import type { Style } from './style/template'
import { ratioOf } from './zone/zone'
import { wireZone } from './zone/zone-ui'
import { wireWhatsNew } from './whats-new/whats-new-ui'

fillIcons()
wirePacks(() => checked) // before all that hear a drop
wireBrandPage() // so does this, while it shows
wireSkills()
wireMenus()
wireCrew()
const panels = wireTabs()
wireSizes()
const say = teller()
/** While the user's AI makes a whole film all that the Crew works at is in sight, until the user picks something. */
let filmPanels: { back(): void } | undefined
let forceLanes = (_on: boolean) => {}
const givePanels = () => (filmPanels?.back(), filmPanels && (filmPanels.back = () => {}))
function filmBuild(run: RunOf) {
  const makes = run.working() && run.making()
  if (makes && !filmPanels) {
    const back = panels.crew()
    forceLanes(true)
    filmPanels = { back: () => (back(), forceLanes(false)) }
  } else if (!makes && filmPanels) (filmPanels.back(), (filmPanels = undefined))
}
wireFootage()
const stage = $('stage')
const well = $('stage-well')

/** What the user can do about an error: in a film begun here a plain sentence and a request to their AI, else a prompt to copy. */
type Fix = { plain: string; ask: string; prompt?: string }
/** Asks the AI for it. Set once a Project is open. */
let askAi: (request: string) => Promise<boolean> = async () => false

// An overlay, so the Scene frame survives and a later save can still reload it. fix: what its button is for.
// Same label: updated in place, since the viewer redraws it on every Frame and a new button would drop a click or focus.
function showError(message: string, label: string, fix?: Fix) {
  let error = stage.querySelector<HTMLElement>('.error')
  if (error?.dataset.label !== label) {
    error?.remove()
    stage.insertAdjacentHTML('beforeend', '<div class="error"><span class="eyebrow"></span><p></p></div>')
    error = stage.querySelector<HTMLElement>('.error')!
    error.dataset.label = error.querySelector('.eyebrow')!.textContent = label
  }
  const ours = isOurs()
  const says = error.querySelector('p')!
  says.textContent = ours && fix ? fix.plain : message
  says.title = ours && fix ? message : ''
  let copy = error.querySelector<HTMLButtonElement>('.fix')
  if (!fix || (!ours && !fix.prompt)) return copy?.remove()
  if (!copy) {
    copy = Object.assign(document.createElement('button'), { className: 'primary fix', innerHTML: ours ? 'Ask your AI to fix it' : icon('copy') + 'Copy fix prompt' })
    error.append(copy)
  }
  copy.onclick = () => void (ours ? askAi(fix.ask) : copyPrompt(fix.prompt!))
}

// Fit the Scene's Design size into the Stage without changing its aspect ratio.
function fit(size: Size, frame: HTMLElement) {
  const k = Math.min(well.clientWidth / size.w, well.clientHeight / size.h)
  stage.style.width = `${size.w * k}px`
  stage.style.height = `${size.h * k}px`
  frame.style.transform = `scale(${k})`
}

// The frameless window's own buttons (the header is the title bar).
$('win-min').onclick = () => void kapecut.window.minimize()
$('win-max').onclick = () => void kapecut.window.toggleMaximize()
$('win-close').onclick = () => void kapecut.window.close()
kapecut.window.onMaximized((maximized) => {
  const label = maximized ? 'Restore' : 'Maximise'
  $('win-max').classList.toggle('restore', maximized)
  $('win-max').setAttribute('aria-label', label)
  $('win-max').title = label
})

const folderName = (dir: string) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir

const SET_UP = 'set-up'
const round2 = (n: number) => Math.round(n * 100) / 100
// What the Connect prompt asks the Agent to do; follows project.json breaking and being fixed under an open Project.
let projectState: Parameters<typeof connectPrompt>[0]['state'] = 'error'
// Writing or fixing project.json opens the Project. shortcut: a fresh page, as no Scene is open yet to keep.
const FIRST_CLIPS = 'first-clips' // where the clips of its Parts were on the Timeline, before the page was saved
/** Those, once: anyone may have written there. */
function firstThings(): Map<string, Thing> {
  const kept = sessionStorage.getItem(FIRST_CLIPS)
  sessionStorage.removeItem(FIRST_CLIPS)
  try {
    const list = JSON.parse(kept ?? '[]') as Thing[]
    return new Map(list.filter((t) => typeof t?.key === 'string' && ['l', 'r', 't', 'b'].every((e) => Number.isFinite(t.box?.[e as 'l']))).map((t) => [t.key, t]))
  } catch {
    return new Map()
  }
}
const FIRST_SCENE = 'first-scene' // the Project whose first project.json someone else just wrote
// Not a reload: what stood there stays in sight until the film does (styles/app.css, @view-transition), so the first Scene comes in without a blink.
// One the window could not hold is no error: the film then just comes in.
for (const e of ['pageswap', 'pagereveal'] as const) addEventListener(e, ({ viewTransition }) => void viewTransition?.ready.catch(() => {}))
void document.activeViewTransition?.ready.catch(() => {}) // this page was there before this line
let reopens = false // one save can be told more than once, and a second call would drop the picture
const reopen = () => reopens || ((reopens = true), location.replace(location.href))

/**
 * The open Project, null when none is open, SET_UP when its folder has no project.json yet, or `begun` when that has no
 * Scenes yet (#113). Throws a message naming what is wrong with project.json.
 */
async function readProject(current: string | null) {
  if (!current) return null
  showName(folderName(current)) // until project.json gives a name, or fails to
  const res = await fetch('/project/project.json', { cache: 'no-store' })
  if (res.status === 404) return SET_UP
  if (!res.ok) throw new Error(`project.json could not be read (${res.status})`)
  let json: unknown
  try {
    json = await res.json()
  } catch (e) {
    throw new Error(`project.json is not valid JSON (${errorText(e)})`)
  }
  const begun = parseStart(json)
  if (begun) return { begun }
  const project = parseProject(json)
  return { ...project, name: project.name ?? folderName(current) }
}

/** The film's shape picks the window (panels/panels.css). */
function setShape({ w, h }: Size) {
  $('main').style.setProperty('--film', String(w / h)) // also the shape of a Scene's small picture
  $('main').classList.toggle('tall', h > w)
}

// The film alone on the whole screen. Escape leaves, as from any video.
$('full-screen').addEventListener('click', () => void (document.fullscreenElement ? document.exitFullscreen() : $('view').requestFullscreen()).catch((e) => console.error('[kapecut] full screen:', e)))
$('view').addEventListener('fullscreenchange', () => $('full-screen').setAttribute('aria-pressed', String(!!document.fullscreenElement)))

function showName(name: string, detail = '') {
  document.title = `${name} - KapeCut`
  $('project').replaceChildren(name, Object.assign(document.createElement('span'), { textContent: detail })) // the detail dimmed
}

type Slot = Scene<SceneFrame>

// The Project time over the page's own reload for a new Design size or fps; taken once, so any other open starts at 0.
const KEPT_TIME = 'kept-time'
const keepTime = (dir: string, time: number) => sessionStorage.setItem(KEPT_TIME, JSON.stringify({ dir, time }))
function takeTime(dir: string): number {
  const kept = JSON.parse(sessionStorage.getItem(KEPT_TIME) ?? 'null')
  sessionStorage.removeItem(KEPT_TIME)
  return kept?.dir === dir ? kept.time : 0
}

/** paths: the Session file's and the shipped SKILL.md's, which the fix prompt names. */
async function openProject(dir: string, opened: Project & { name: string }, paths: { session: string; skill: string }, live: ReturnType<typeof wireLive>, run: RunOf) {
  let project = opened
  onStage = { replay: { running: () => replay.running(), covers: () => replay.covers() }, playing: () => tr.playing, peeking: () => !!pages.peeking, loading: () => pages.loading, checking: () => looking }
  let projectError: string | undefined // project.json broke after opening; the last good Scene order keeps playing
  let film: FilmPart[] = [] // every Part of the Scenes in Project time, new after each reload
  let whole: FilmPart[] = [] // those and what lies over the film (ADR 0031), which is in front
  let begun = false // the film opened: from here somebody is at work, and a picture may not hold up the cursors
  const lengths = new Map<string, number>() // of every Scene that opened, also once it left the film
  // The values the user changed by hand (ADR 0015). A Scene asks for its own as it opens; its page here or in an Export.
  const handEdits = createEdits()
  // What was heard in the clips and voice recordings (#120), which the Scenes get as Parts of their own.
  let words: Words = {}
  const captionsAsked = (file: string) => ({ file, audio: project.audio, words, size: project.size, platforms: project.platforms ?? [], captions: project.captions, strips: pages.layout.strips() })
  const captionsOf = (file: string): CaptionPart[] => captionParts(captionsAsked(file))
  /** All of them in the order of the film, for the list in the Captions tab. */
  const captionLinesNow = (): Line[] => {
    const where = new Map<string, number>()
    for (const p of film) if (p.id && !where.has(`${p.file} ${p.id}`)) where.set(`${p.file} ${p.id}`, p.start)
    return [...new Set(project.scenes.map(fileOf))].flatMap((file) => {
      const saved = handEdits.saved(file)
      return captionLines(captionsAsked(file)).flatMap(({ id, text, of }) => {
        const at = where.get(`${file} ${id}`)
        return at === undefined ? [] : [{ file, id, at, text: saved[id]?.text ?? text, heard: text, of }]
      })
    }).sort((a, b) => a.at - b.at)
  }
  /** The files of the film's Brand, for the windows that draw it out of sight. Nothing without any. */
  const ownFonts = () => ((fonts) => (fonts.length ? { fonts } : {}))(brandFonts(filmBrand()))
  const givenNow = (file: string) => JSON.stringify([handEdits.of(file), captionsOf(file)])
  const giveEdits = (href: string) => {
    const { pathname } = new URL(href)
    if (pathname === OVER_PAGE) return { size: project.size, edits: handEdits.of(OVER), captions: over.items(), fonts: fontsWith(brandFonts(filmBrand())) }
    if (!pathname.startsWith('/project/')) return
    const file = decodeURIComponent(pathname.slice('/project/'.length))
    // The fonts only for captions with a look or a Brand: a Scene of an older film gets nothing new.
    return { size: project.size, edits: handEdits.of(file), captions: captionsOf(file), ...((readCaptionStyle(project.captions)?.look || filmBrand()) && { fonts: fontsWith(brandFonts(filmBrand())) }) }
  }
  // The picture of a join, or one drawn ahead, over the pages (#107, ADR 0025).
  const joined = $('stage-join') as HTMLCanvasElement
  Object.assign(joined, { width: project.size.w, height: project.size.h })
  const noCard = () => say(`${NO_CARD}. It shows the film without them, and does not export it`)
  const mixer = createMixer(project.size, noCard)
  let trying: Project['effects'] // the effects over the film while a slider of one moves
  const pages = createScenePages<SceneFrame, CanvasImageSource>({
    tr: () => tr,
    fps: project.fps,
    scenes: project.scenes,
    page(file) {
      const page = sceneFrame(file, project.size, () => ({ edits: handEdits.of(file), captions: captionsOf(file) }))
      stage.prepend(page.frame) // under the error overlay
      fit(project.size, page.frame)
      return page
    },
    given: givenNow,
    over: () => trying ?? project.effects ?? [],
    mix: (drawn, page) => mixer(drawn, (file) => {
      const { page: { canvas }, renderAt } = page(file)
      const c = canvas()
      if (!c) throw new Error(`${file} has no canvas`)
      return { canvas: c, renderAt }
    }),
    stage({ frame }, picture) {
      if (!frame.classList.contains('current')) {
        stage.querySelector('iframe.current')?.classList.remove('current')
        frame.classList.add('current')
      }
      if (picture) joined.getContext('2d')!.drawImage(picture, 0, 0, joined.width, joined.height)
      joined.hidden = !picture
    },
    taken: () => !may.draw(),
    ahead: (on, put) => showAhead(on, put),
    take: (files) => applySaves(files).catch((e) => showError(errorText(e), 'Project error')),
  })
  const { slots } = pages
  const over = wireOverStage({
    stage,
    size: project.size,
    fps: project.fps,
    entries: () => project.over,
    edits: () => handEdits.of(OVER),
    time: () => tr.time,
    fit: (frame) => fit(project.size, frame),
    taken: () => !may.draw(),
    opened: () => pages.loading || showEdits(),
    trouble: () => pages.on && showTrouble(pages.on),
  })
  const pageOf = (file: string): Slot | undefined => (file === OVER ? over.slot : slots.get(file))
  /** Shows the hand edits as they are now everywhere, on the Frame on screen: the Stage, the clips and what follows the Parts. */
  const showEdits = () => {
    if (!may.give()) return void queueSave('edits.json') // an Export draws these very pages: they get them once it is done
    carried.redrawn() // with the user's own values
    for (const slot of slots.values()) pages.give(slot)
    over.give()
    if (pages.loading) return // it ends with all of this
    setFilm()
    tl.parts(whole)
    void pages.again()
  }
  /** A Part's values with these edits of its Scene, points and all. */
  const givenOf = (slot: Slot | undefined, id: string, edits: SceneEdits) => {
    const own = slot?.total === undefined || slot.error ? undefined : ownValues(slot.page.win)[id]
    return own && merge(own, edits[id] ?? {}, { total: slot!.total!, size: project.size })
  }
  const setFilm = () => {
    film = filmParts(pages.layout, (file) => slots.get(file)!.parts ?? [], project.fps)
    whole = [...film, ...overParts(over.slot?.parts ?? [], pages.layout.duration, project.fps)]
    around.set(whole)
    captionsTab.draw()
    zone.draw()
    stageEdit.draw()
    lookPast()
  }
  /** Shows values that are not saved yet, over the saved ones, on the Frame on screen; null takes them off. False during an Export, which has what is saved. */
  const preview = (next: Edits | null) => {
    if (next && !may.work()) return false
    handEdits.preview(next)
    showEdits()
    if (!next) retake() // a picture was taken mid-drag
    return true
  }
  Object.assign(window, { kapecutVideo: (url: string) => openVideo(url, nearest(project.fps)) }) // what a Scene's /kc-video.js calls (ADR 0007, 0017)
  Object.assign(window, { kapecutEdits: Object.assign(giveEdits, { preview }) })
  // The way in for every edit of a Part (#102): shown at once, then written into edits.json by main, which gives it to Undo by
  // its name. The file is read again after the last write, as main may have refused one. hold: as in saveEdit.
  const editsFile = createOwnFile(() => void queueSave('edits.json'))
  const sayHand = teller() // why one was not made, until the next that is made
  const saveHandEdit = async (name: string, given: EditChanges, hold?: string) => {
    if (projectError) return preview(null), sayHand(brokenSays('try again'))
    live.hand()
    // A value that is the Scene's own again is no change by hand.
    const changes = Object.fromEntries(Object.entries(given).map(([file, parts]) => {
      const slot = file === OVER ? over.slot : [...slots.values()].find((s) => editKey(s.file) === file)
      const own = slot ? ownValues(slot.page.win) : {}
      return [file, Object.fromEntries(Object.entries(parts).map(([id, values]) => [id, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === own[id]?.[k as keyof typeof values] ? null : v]))]))]
    })) as EditChanges
    handEdits.change(changes)
    showEdits()
    try {
      await editsFile.write(() => kapecut.project.editParts({ name, changes, hold }).then(() => true))
      sayHand('')
    } catch (e) {
      sayHand(errorText(e))
    }
  }
  /** The captions may be others now: the words, the voices, where the film is posted or how they look changed. */
  const showCaptions = () => {
    showEdits()
    retake()
  }
  const readWordsFile = async () => {
    const res = await fetch(`/project/${WORDS}`, { cache: 'no-store' }).catch(() => null)
    words = res?.ok ? readWords(await res.text()) : {}
  }
  kapecut.captions.onHeard(() => void readWordsFile().then(showCaptions).then(() => music.place()))
  let editsBroken: string[] = []
  const readEditsFile = async () => {
    const { got, old } = await editsFile.read(async () => {
      const res = await fetch('/project/edits.json', { cache: 'no-store' })
      return res.ok ? res.text() : res.status === 404 ? '' : null
    })
    if (old) return
    editsBroken = got !== null ? handEdits.read(got) : ['edits.json could not be read. Save it again'] // the last good ones stay
  }
  // Said only when it is news: every reload comes by here.
  const news = (say: Say, was = '') => (text: string) => text === was || say((was = text))
  const [sayBroken, sayLost] = [news(teller({ stays: true })), news(teller())]
  const sayEdits = () => {
    // A corrected caption waits without a word while the captions are off, or its words are cut away.
    const lost = handEdits.left([...slots.values()].map((s) => ({ file: s.file, ids: s.error ? undefined : (s.parts ?? []).flatMap((p) => p.id ?? []) }))).filter((l) => !l.startsWith('"says-') && !l.endsWith(` in ${OVER}`))
    const skipped = [...slots.values(), ...(over.slot ? [over.slot] : [])].flatMap((s) => (s.skipped ?? []).map((line) => `${s.file}: ${line}`))
    sayBroken([...editsBroken, ...over.problems()].join('. ').slice(0, 600))
    sayLost([...(skipped.length ? [`Some of your changes were skipped. ${skipped.join('. ')}`] : []), ...(lost.length ? [`Kept, but their Part is gone: ${lost.join(', ')}`] : [])].join('. ').slice(0, 600))
  }
  // The small pictures of each Scene that was ever in the film, by Scene time, '' for one that could not be taken. v, given: the page and the edits they are
  // of. last: one of them, shown until a new one is there.
  const small = new Map<string, { v: number; given: string; at: Map<number, string | undefined>; last?: string }>()
  /** Has them taken again when they are of other edits or captions than the film has now. */
  const retake = () => {
    if ([...slots.keys()].some((file) => small.has(file) && small.get(file)!.given !== givenNow(file))) void queueSave('edits.json')
  }
  const thumbOf = (i: number) => {
    const file = fileOf(pages.laid[i])
    const has = small.get(file)
    return slots.get(file)?.error ? undefined : (has?.at.get(pages.layout.middle(i)) ?? has?.last)
  }
  const smooth = createSmooth(project.fps, (a, b) => say(`${a === b ? `${clipName(a)} drawn twice` : `${clipName(a)} and ${clipName(b)} drawn`} at once is more than this computer can do in time, so their join is not smooth here. The Export has every Frame of it`))
  /** Small pictures of an open Scene at these times, '' for one that could not be taken. The page is left on the last of them: by then all are
   *  taken, and what they resolve to is still being made. */
  const smallAt = async (slot: Slot, times: readonly number[]) => {
    const taken: Promise<string>[] = []
    for (const at of times) {
      try {
        await pages.draw(slot, at)
        const canvas = slot.page.canvas()
        taken.push(canvas ? smallCopy(canvas) : Promise.resolve(''))
      } catch {
        taken.push(Promise.resolve(''))
      }
    }
    return taken.map((picture) => picture.catch(() => ''))
  }
  /** The same from a page of its own, as small as they are: a Scene can take the graphics card half a second for one at full size, which stops the
   *  cursors too. One at a time. null: that did not work. */
  let smallOnes: Promise<unknown> = Promise.resolve()
  const takeApart = (slot: Slot, times: readonly number[], wanted: () => boolean): Promise<string[] | null> => {
    const taken = smallOnes.then(async () => {
      if (!wanted()) return null
      await slot.page.painted().catch(() => {}) // a page that asks for a canvas while the card is busy waits for it, and the whole editor with it
      return smallApart(slot.file, project.size, times)
    })
    smallOnes = taken
    return taken
  }
  /** Pictures that came in go where they are shown. During a reload that is done at its end. */
  const showThumbs = () => {
    if (pages.loading) return
    const all = pages.laid.map((_, i) => thumbOf(i))
    tl.thumbs(all)
    scenes.thumbs(all)
  }
  const FIRST_LATE = 2000 // ms
  // Has the pictures taken that a Scene's Strips have not got yet. Once the film is open nothing waits for them: until they are there the last one shows.
  const takeThumbs = async (slot: Slot, t: number) => {
    if (slot.error || slot.total === undefined) return
    const [had, given] = [small.get(slot.file), givenNow(slot.file)]
    const old = had?.v === slot.v && had.given === given ? had.at : undefined
    const now: NonNullable<typeof had> = { v: slot.v, given, at: new Map(pages.laid.flatMap((entry, i) => (fileOf(entry) === slot.file ? [[pages.layout.middle(i), old?.get(pages.layout.middle(i))] as const] : []))), last: had?.last }
    small.set(slot.file, now)
    const missing = [...now.at.keys()].filter((at) => now.at.get(at) === undefined)
    if (!missing.length) return
    const wanted = () => small.get(slot.file) === now && slot.v === now.v // else the Scene was saved again, and others are on their way
    const put = (made: string[]) => {
      if (!wanted()) return
      missing.forEach((at, i) => now.at.set(at, made[i]))
      now.last = made.find(Boolean)
      showThumbs()
    }
    // A Strip's thumbnail is the middle of what it shows, drawn by the Scene itself, then back to the Frame on screen. With
    // a sync renderAt all of it runs before the next paint (awaits are microtasks), so no flash and a WebGL buffer is still there.
    // shortcut: an async renderAt can flash the middle Frame on screen; capture off screen if a real Scene shows it.
    // A failed capture (tainted canvas) costs only the thumbnail: the Scene itself plays and exports.
    const here = async (t: number) => {
      const taken = await smallAt(slot, missing)
      try {
        const on = pages.at(t)
        if (on.slot === slot) await pages.draw(slot, on.sceneTime) // one that is not on screen is drawn again before it shows
      } catch {} // the next draw says so, on the Stage
      await Promise.race([Promise.all(taken).then(put), new Promise((r) => setTimeout(r, FIRST_LATE))]) // a film opens with its pictures, unless they take long
    }
    if (!begun) return here(t)
    void takeApart(slot, missing, wanted).then((apart) => {
      if (apart) return put(apart)
      // In turn with the reloads and an Export, as it draws in the Scene's own page.
      void pages.turn(async () => {
        await pages.there()
        if (wanted() && !slot.error && may.draw()) await here(tr.time)
      })
    })
  }

  const showSceneError = (scene: string, error: string) =>
    showError(error, 'Scene error', { plain: `“${titleOf(scene)}” does not play.`, ask: brokenAsk(scene, error), prompt: sceneFixPrompt({ project: dir, ...paths, scene, error }) })
  const showTrouble = ({ file, error, drawError }: Slot) => {
    const problem = error ?? drawError
    const above = over.slot?.error ?? over.slot?.drawError
    if (projectError) showError(projectError, 'Project error', projectFix(projectError))
    else if (problem) showSceneError(file, problem)
    else if (above) showError(above, 'Over the film')
    else stage.querySelector('.error')?.remove()
  }
  pages.onTrouble(showTrouble)
  let pictured = 0 // how often the Stage had another picture of the film
  pages.onDrawn(({ t, mix }) => {
    pictured++
    if (mix && tr.sounds && !ahead.draws(mix.out.file) && !ahead.draws(mix.in.file)) smooth.drew(frameAt(t, project.fps), mix)
    else smooth.left()
  })
  // The film drawn ahead, for the Scenes this computer cannot draw in time while it plays (ADR 0025).
  const KEPT = 200 * 2 ** 20 // bytes of pictures: some 3 minutes of film
  const SMALL_ONE = 432 * 768 // px of one: sharp enough for what moves, and there in time
  const QUICK_ONE = 288 * 512 // of one that is still to be drawn as the film plays: two thirds of the time
  const [WHOLE, WITH_PLAY, AT_WORK] = [0, 24, 8] // ms of the graphics card at once (ahead-job.ts)
  const RESERVE = 1 // s of film: with less, being in time comes before not being in the way
  let looking = false // the AI's film is being checked, on the same graphics card
  let [touched, moved] = [0, 0] // when the user last pressed something, and when the mouse last moved too
  const asPicture = (given: string, px = SMALL_ONE): Pick<AheadAsk, 'given' | 'size' | 'fps' | 'scale'> => ({ given: JSON.parse(given), size: project.size, fps: project.fps, scale: Math.min(1, Math.sqrt(px / (project.size.w * project.size.h))) })
  const ahead: ReturnType<typeof createAhead<Blob>> = createAhead<Blob>({
    fps: project.fps,
    most: KEPT,
    settle: 300,
    film: () => pages.layout,
    frames: () => pages.layout.frames,
    moments: (f) => {
      const t = f / project.fps
      const drawn = pages.layout.drawnAt(t)
      if (drawn) return sidesOf(drawn).map(({ file, sceneTime }) => ({ scene: pages.layout.locate(t).scene, file, at: sceneTime }))
      const { scene, file, sceneTime } = pages.layout.locate(t)
      return file === undefined ? [] : [{ scene, file, at: sceneTime }]
    },
    state: (file) => {
      const slot = slots.get(file)
      if (!slot || slot.error || slot.total === undefined) return
      return { v: slot.v, given: JSON.stringify({ edits: handEdits.of(file), captions: captionsOf(file), ground: getComputedStyle(stage).backgroundColor, ...ownFonts() }) }
    },
    now: () => {
      const loop = tl.range.loop()
      return { frame: replay.covers() ? 0 : tr.frame, speed: tr.speed, loop: loop && { from: frameAt(loop.start, project.fps), to: frameAt(loop.end, project.fps) } }
    },
    piece: (): number | null => {
      if (!may.drawAhead()) return null
      if (replay.running() && !tr.playing) return AT_WORK // the film plays right after
      // Pictures play whatever the card does, so the more there are before a heavier Scene the better. A light Scene draws itself meanwhile.
      if (tr.playing) return ahead.draws(pages.layout.locate(tr.time).file ?? '') || ahead.reserve(tr.frame, tr.speed < 0 ? -1 : 1, RESERVE) < RESERVE ? WHOLE : WITH_PLAY
      if (run.working() || carried.carrying() || Date.now() - touched < 1000) return AT_WORK
      return Date.now() - moved < 1000 ? WITH_PLAY : WHOLE
    },
    ask: ({ given, ...what }) => kapecut.ahead.draw({ ...what, ...asPicture(given, what.quick ? QUICK_ONE : SMALL_ONE) }),
    kept: ({ file, given }) => kapecut.ahead.kept({ file, ...asPicture(given) }),
    keep: (bytes) => new Blob([bytes], { type: 'image/jpeg' }),
    close: () => void kapecut.ahead.close(),
  })
  const softMixer = createMixer(project.size, noCard, project.size)
  const WAITS = 250 // ms the Stage keeps its picture for one that is on its way
  const DRAWS = 500 // ms it does for what the Scene itself is drawing
  const ENOUGH = 3 // pictures in time, one soon after the other, until they are waited for again
  let on = { frame: 0, scene: -1 } // what the Stage was last given, by a picture or by the Scene
  let lastNew = 0 // when that was, or when it began to play
  let vain = false // waiting was of no use in this Play: the Scenes draw themselves until pictures are in time
  let inTime = { n: 0, frame: -1, at: 0 } // the pictures that were, since then
  const begins = () => ([vain, lastNew] = [false, performance.now()])
  const SLOW = 60 // ms the graphics card takes for a Frame of a heavy Scene, at least
  const timed = new Map<number, 'now' | 'slow'>() // by the page (Slot.v): one is being drawn, or took that long
  /** One that nobody knows yet, as the film was just opened or saved, plays by itself, one Frame after the other: a few of a heavy one at once would keep the card for seconds from the window that is to draw it. So does one whose pictures do not come. */
  const timeIt = async (slot: Slot) => {
    const { v } = slot
    timed.set(v, 'now')
    await null // it draws in this task
    const from = performance.now()
    await slot.page.painted().catch(() => {})
    if (performance.now() - from > SLOW) timed.set(v, 'slow')
    else timed.delete(v)
  }
  type Read = { from: Blob[]; pictures?: ImageBitmap[]; there: Promise<unknown> }
  const reads = new Map<number, Read>() // by Frame: those that are due soon, as reading one takes a slow computer longer than a Frame lasts
  const AT_ONCE = 6 // read at the same time: more would only wait for each other
  const MOST = 0.6 // s before it is due that one is read, at most
  let [reading, takes] = [0, 0] // how many are being read, and the ms one takes, about
  const read = (frame: number, from: Blob[]) => {
    const began = performance.now()
    reading++
    const one: Read = { from, there: Promise.all(from.map((b) => createImageBitmap(b))).then((all) => (one.pictures = all), () => {}).finally(() => (reading--, (takes = takes * 0.8 + (performance.now() - began) * 0.2))) }
    reads.set(frame, one)
  }
  const letGo = (keep: (frame: number) => boolean) => {
    for (const [frame, { there }] of reads)
      if (!keep(frame)) (reads.delete(frame), void there.then((all) => (all as ImageBitmap[] | undefined)?.forEach((p) => p.close())))
  }
  /** Frame f from the pictures drawn ahead, or the last one before it. False: there is none in time, so the Scenes draw. */
  const showKept = (f: number, slot: Slot, scene: number, put: (picture: CanvasImageSource) => boolean): boolean => {
    const way = tr.speed < 0 ? -1 : 1
    const now = performance.now()
    const loop = replay.running() ? undefined : tl.range.loop()
    const [first, end] = loop ? [frameAt(loop.start, project.fps), frameAt(loop.end, project.fps)] : [0, 0]
    /** The Frame i after this one, as it plays: round the loop. */
    const next = (i: number) => {
      const n = f + way * i
      return end > first && f >= first && f < end ? first + ((((n - first) % (end - first)) + end - first) % (end - first)) : n
    }
    const early = 1 + frameAt(Math.min((takes / 1000) * Math.abs(tr.speed), MOST), project.fps) // Frames that pass while one is read
    const soon = Array.from({ length: early + 3 }, (_, i) => next(i))
    const late = (n: number) => way * (f - n) >= 0 && way * (f - n) <= frameAt(LATE, project.fps) && pages.layout.locate(n / project.fps).scene === scene
    const { found, others } = ahead.near(f, way, [...new Set([...soon, ...reads.keys()])])
    const has = new Map(others.map((o) => [o.frame, o.pictures]))
    // One that was drawn again since, or is of no use any more, goes.
    letGo((n) => (soon.includes(n) || late(n)) && !!has.get(n)?.every((b, i) => b === reads.get(n)!.from[i]))
    const begin = (n: number, from = has.get(n)) => void (from && !reads.has(n) && reading < AT_ONCE && read(n, from))
    if (found && ![...reads.keys()].some((n) => soon.includes(n) || way * (n - found.frame) >= 0)) begin(found.frame, found.pictures) // nothing newer comes
    for (const n of soon.slice(early)) begin(n)

    const same = on.scene === scene
    const jumped = !same || way * (on.frame - f) > 0
    const [best] = [...reads.keys()].filter((n) => reads.get(n)!.pictures && late(n) && (jumped || way * (n - on.frame) > 0)).sort((a, b) => way * (b - a))
    if (vain) {
      if (best !== undefined && best !== inTime.frame) inTime = { n: inTime.n + 1, frame: best, at: now }
      else if (now - inTime.at > WAITS) inTime.n = 0
      if (inTime.n >= ENOUGH) vain = false
    }
    if (best !== undefined && !vain) {
      const { pictures } = reads.get(best)!
      const show = async () => {
        const drawn = pages.layout.drawnAt(best / project.fps)
        let n = 0 // the mixer asks for them in the order of sidesOf, as they were kept
        const side = { renderAt: () => void (side.canvas = pictures![n++]), canvas: pictures![0] }
        const picture = drawn ? await softMixer(drawn, () => side) : pictures![0]
        if (!tr.playing || !put(picture)) return // once the film stands still, what the Scene draws counts
        on = { frame: best, scene }
        pictured++
        lastNew = performance.now()
      }
      void show().catch(() => {}) // the next Frame has another
      return true
    }
    if (!same) return false // never the picture of another Scene
    if (timed.get(slot.v) === 'now' && now - lastNew < DRAWS) return true
    // Drawing itself, a heavy Scene would only keep back the pictures that are on their way.
    if (vain || !(found || ahead.comes(f, timed.get(slot.v) === 'slow'))) return false
    if (now - lastNew < WAITS) return true
    vain = true
    inTime = { n: 0, frame: -1, at: now }
    return false
  }
  const showAhead = ({ t, slot, scene }: Shown<SceneFrame>, put: (picture: CanvasImageSource) => boolean) => {
    const f = frameAt(t, project.fps)
    if (tr.playing && !pages.peeking && !slot.drawError && showKept(f, slot, scene, put)) {
      smooth.left()
      return true
    }
    if (!tr.playing) letGo(() => false)
    on = { frame: f, scene: pages.peeking ? -1 : scene }
    lastNew = performance.now()
    if (tr.playing && timed.get(slot.v) !== 'now' && (vain || (!timed.has(slot.v) && !ahead.knows(slot.file))) && !pages.layout.drawnAt(t)) void timeIt(slot)
    return false
  }
  /** What stood on the Stage while it played is what it stops at, drawn by the Scene itself. */
  let itself: ReturnType<typeof setTimeout> | undefined
  const still = (t: number) => {
    if (pages.over !== 'ahead') return t
    itself = setTimeout(() => tr.playing || tr.seek(tr.time)) // whoever stopped it did not ask for a picture
    return frameAt(t, project.fps) / project.fps
  }
  let lastLook = 0 // it goes through every Frame of the film, which are over 100,000 in an hour: while that plays a few times a second is enough
  pages.onShow(({ slot }) => {
    clearTimeout(itself)
    if (slot.error || (tr.playing && performance.now() - lastLook < 250)) return
    lastLook = performance.now()
    ahead.look()
  })

  const showProject = () => showName(project.name, ` · ${project.fps} fps`)
  showProject()
  for (const id of ['clock', 'tl-steps', 'tl-tools', 'transport']) $(id).hidden = false
  $('tl-title').hidden = true // the tools take its place
  setShape(project.size)
  let inSight: { file: string; scene: number } | undefined
  const nameScene = () => {
    if (!inSight) return
    const [name, count] = [$('scene-name'), $('scene-count')]
    name.textContent = clipName(inSight.file)
    name.title = `${name.textContent} (${inSight.file})`
    count.textContent = `${inSight.scene + 1} of ${pages.laid.length}`
  }
  pages.onShow(({ slot, scene }) => ((inSight = { file: slot.file, scene }), nameScene()))
  $('spec').textContent = `${project.size.w} x ${project.size.h}, ${project.fps} fps`
  const code = wireCode(projectUrl)
  pages.onShow(({ slot, sceneTime }) => replay.running() || code.at(slot.file, sceneTime)) // a replay shows the code it types over the panel
  live.pen(code)
  live.follow({
    film: () => ({ scenes: pages.files(), audio: project.audio.map((a) => a.file) }),
    code: code.touched,
    rows: () => pages.layout.rows(),
    timeOf: (scene, sceneTime) => pages.layout.noteTime({ scene, sceneTime }),
    parts: () => film,
    clip: (part) => tl.clipBox(part),
    stage: () => ({ scene: pages.on?.file, size: project.size }),
    playing: () => tr.playing,
    go: (scene) => {
      const i = pages.laid.findIndex((s) => fileOf(s) === scene && !stripOf(s).off)
      const row = pages.layout.rows()[i]
      if (!row || !may.lead() || pages.layout.locate(tr.time).file === scene) return
      tr.seek(momentFor(film.filter((p) => p.scene === i).map((p, n) => ({ ...p, key: String(n) })), row.start + (row.end - row.start) * 0.5, project.fps))
    },
    touring: () => carried.touring(),
    carrying: () => carried.carrying(),
    stay: () => carried.stay(),
  })
  $('note-tools').hidden = false
  $('timeline').hidden = false
  new ResizeObserver(() => (slots.forEach((s) => fit(project.size, s.page.frame)), fit(project.size, joined), over.slot && fit(project.size, over.slot.page.frame))).observe(well)
  const audio = createAudio(new AudioContext()) // one per page: switching Projects reloads the page
  sounds.use(audio.context)
  const tr = wireTransport(project.fps, pages.show, audio, takeTime(dir), () => (replay.running() || trial ? undefined : tl.range.loop()), () => (begins(), carried.end(), live.giveWay()), still, { past: (t) => (trial ? pastThem(trial.out, t) : t), stopped: () => trial && endTrial() }) // a replay plays the whole film. The Crew gives way to any (ADR 0022)
  // The film as it would be without some stretches of it (#135): the pictures are those of the film as it is, the sounds those of the shorter one.
  let trial: { out: LeftOut; lanes: () => PlacedLane[]; ended: () => void } | undefined
  const endTrial = () => {
    const { ended } = trial!
    trial = undefined
    audio.leaveOut([])
    audio.setLanes(lanesNow(), select.solo())
    ended()
  }
  const clockOf = (i: number) => (i === OVER_STRIP ? overClock(pages.layout.duration, project.fps) : pages.layout.clock(i))
  const hand = wirePartEdits({
    fps: project.fps,
    film: () => whole,
    times: (part) => partTimes(pageOf(part.file)!.page.win, part.id!),
    clock: clockOf,
    strips: (file) => pages.laid.filter((s) => editKey(fileOf(s)) === file && !stripOf(s).off).length,
    voiced: (file, id) => project.audio.some((a) => a.part === id && isVoiceOf(a, file)),
    values: (file, id) => givenOf(file === OVER ? over.slot : [...slots.values()].find((s) => editKey(s.file) === file), id, handEdits.saved(file)),
    here: (file) => {
      if (file === OVER) return { time: tr.time, near: 0.49 / project.fps }
      const at = pages.layout.locate(tr.time)
      if (at.file === undefined || editKey(at.file) !== file) return
      return { time: at.sceneTime, near: (0.49 * (pages.layout.clock(at.scene)?.speed ?? 1)) / project.fps }
    },
    seek: (t) => (tr.pause(), tr.seek(t)),
    saved: handEdits.saved,
    show: preview,
    speed: (part) => (isOver(part) ? over.items().find((i) => i.id === part.id)?.speed : undefined),
    save(name, changes, hold) {
      const clips = (edits: SceneEdits) => withHand(over.items(), edits, project.size) as { id: string; from: number; to: number }[]
      const saved = handEdits.saved(OVER)
      const audio = changes[OVER] && cutWithClips(project.audio, clips(saved), clips(withChanges({ [OVER]: saved }, { [OVER]: changes[OVER] })[OVER] ?? {}), lengthOfSound, 1 / project.fps)
      const press = hold ?? (audio && crypto.randomUUID()) // both files in one step
      void saveHandEdit(name, changes, press)
      if (audio) void saveEdit(name, { audio }, press)
    },
    paused: () => !may.work(),
    say: sayHand,
  })
  // Things over the film, put in and taken out by hand (ADR 0031).
  const overEdits = wireOverEdits({
    size: project.size,
    platforms: () => project.platforms ?? [],
    entries: () => project.over ?? [],
    items: over.items,
    saved: () => handEdits.saved(OVER),
    time: () => frameAt(tr.time, project.fps) / project.fps,
    duration: () => pages.layout.duration,
    edit: (name, over, sounds) => void saveEdit(name, { over, ...(sounds?.length && { audio: [...project.audio, ...sounds] }) }),
    pick: (ids) => {
      const places = () => ids.map((id) => hand.list().indexOf(`${OVER} ${id}`)).filter((at) => at >= 0)
      const show = () => (select.set({ ...NONE, part: places() }), ids.length && panels.controls())
      if (places().length === ids.length) return void show()
      void over.there().then(() => (showEdits(), show())) // the first one has its page opened for it
    },
    paused: () => !may.work(),
    say: teller(),
  })
  const select = wireSelect({
    fps: project.fps,
    film: () => project,
    parts: hand,
    over(what, places) {
      const parts = whole.filter((p) => isOver(p) && places.includes(hand.at(p)))
      if (parts.length) overEdits[what](parts)
      return parts.length > 0
    },
    rows: (scenes = project.scenes) => {
      const states = pages.states(scenes).map((s) => ({ ...s, total: s.total ?? lengths.get(s.file) }))
      return sceneLayout(states, project.fps).rows().map((r, i) => ({ ...r, total: states[i].total }))
    },
    time: () => tr.time,
    seek: (t) => (tr.pause(), tr.seek(t)),
    duration: (file) => lengthOfSound(file),
    placed: (sound) => placedSounds([sound], pages.layout.strips(), lengthOfSound),
    edit: (name, change, hold, seek) => void saveEdit(name, change, hold, seek),
    paused: () => !may.work(),
    busy: () => notes.busy(),
    say: teller(),
    placedMusic: (sound) => music.of(sound) === 'placed',
    reveal: (i) => tl.reveal(i),
    solo: (places) => {
      audio.setSolo(places)
      if (tr.sounds) audio.play(tr.time)
    },
  })
  // Clips and photos put in by hand (ADR 0031): main writes them, and here they are picked and shown.
  const putting = wirePutIn({
    cut: () => nearestCut(select.rows(), tr.time),
    now: () => tr.time,
    say: teller(),
    done: async (first, count) => {
      live.hand()
      await queueSave('project.json')
      select.set({ ...NONE, strip: Array.from({ length: count }, (_, i) => first + i) })
      const start = pages.layout.rows()[first]?.start
      if (start !== undefined) (tr.pause(), tr.seek(start))
      void files.refresh()
    },
    sounds: (list, time) => inTurn(() => list.forEach((file) => select.addSound(file, time))),
    over: async (seen, at) => {
      const clips = seen.some((s) => s.seconds) ? await kapecut.footage.list().catch(() => []) : []
      const says = overEdits.pictures(seen.map((s) => ({ ...s, voice: clips.find((c) => c.file === s.file)?.voice })), at)
      void files.refresh()
      return says
    },
    logo: overEdits.logo,
  })
  /** Another clip or photo in the place of the one Strip `index` shows (ADR 0031). */
  const swapClip = (index: number, what: File[] | Picked | string) =>
    putting.swap(what, async (mine) => {
      const page = fileOf(project.scenes[index] ?? '')
      const slot = slots.get(page)
      const own = (slot?.page.win as { CLIP?: { file?: unknown; w?: unknown; h?: unknown } } | undefined)?.CLIP
      const row = pages.layout.rows()[index]
      if (!own || !slot?.total || !row) return 'Only a clip or a photo you put in yourself can be swapped'
      const was = { w: Number(own.w), h: Number(own.h), seconds: slot.total, photo: fileKind(String(own.file)) === 'image' }
      const { shorter } = await kapecut.project.swap({ mine, index, page, was, at: row.end })
      live.hand()
      void queueSave('edits.json')
      await queueSave('project.json')
      select.set({ ...NONE, strip: [index] })
      void files.refresh()
      return shorter ? 'Swapped. The new clip is shorter, so the film is shorter too' : ''
    })
  // The speaker without what is behind them (ADR 0033): the same clip on a page of its own, so another Strip of it keeps its background.
  type OwnClip = { file: string; w: number; h: number; cut?: Omit<CutOut, 'of'> }
  const ownClip = (page: string) => {
    const own = (slots.get(page)?.page.win as { CLIP?: OwnClip } | undefined)?.CLIP
    return own && typeof own.file === 'string' && fileKind(own.file) === 'video' ? own : undefined
  }
  /** What the Strips at these places use of their clip. */
  const usedAt = (...at: number[]): Used | undefined => {
    const plays = at.flatMap((i) => pages.layout.strips()[i]?.play ?? [])
    return plays.length ? { from: Math.min(...plays.map((p) => p.from)), to: Math.max(...plays.map((p) => Math.max(p.end, p.from + 0.1))), fps: project.fps / Math.min(...plays.map((p) => p.speed || 1)) } : undefined
  }
  /** also: the other pieces of the clip, which change with it. */
  const sameClip = async (index: number, also: number[], cut: Omit<CutOut, 'of'> | undefined, same: string) => {
    const page = fileOf(project.scenes[index] ?? '')
    const [own, seconds, row] = [ownClip(page), slots.get(page)?.total, pages.layout.rows()[index]]
    if (!own || !seconds || !row) throw new Error('This clip is not in the film any more')
    const { w, h } = own
    await kapecut.project.swap({ mine: { file: own.file, width: w, height: h, seconds, ...(cut && { cut }) }, same, index, also, page, was: { w, h, seconds, photo: false }, at: row.end })
    live.hand()
    void queueSave('edits.json')
    await queueSave('project.json')
    select.set({ ...NONE, strip: [index] })
    void files.refresh()
  }
  let cutAt: number | string = -1 // the Strip or the clip over the film the button was pressed for: another one may show the same
  /** A clip over the film as it is now, hand edits and all. */
  const overClip = (id: string | undefined) => ((item) => (item?.kind === 'clip' && item.file ? { ...item, file: item.file } : undefined))(withHand(over.items(), handEdits.saved(OVER), project.size).find((i) => i.id === id))
  const clipSeconds = new Map<string, number | undefined>() // of each clip over the film: undefined until its file was looked at
  const measured = async (file: string) => {
    clipSeconds.set(file, clipSeconds.get(file))
    clipSeconds.set(file, (await look(file)).seconds)
  }
  const usedOver = (id: string | undefined) => {
    const [clip, seconds] = [overClip(id), clipSeconds.get(overClip(id)?.file ?? '')]
    if (!clip || seconds === undefined) return
    const { from, to, speed } = usedOf(clip, pages.layout.duration, seconds)
    return { from, to, fps: project.fps / speed }
  }
  const cutOut = wireCutOut({
    say: teller(),
    ground: (page) => (page === OVER ? '' : String(givenOf(pageOf(page), 'ground', handEdits.of(page))?.color ?? '#000000')),
    place: async ({ page, file }, { of: _, ...cut }) => {
      if (page === OVER) {
        if (!may.work()) throw new Error('The film cannot be changed during an Export')
        await measured(file)
        const fits = (id: string) => overClip(id)?.file === file && ((used) => !!used && covers(cut, used))(usedOver(id))
        const id = typeof cutAt === 'string' && fits(cutAt) ? cutAt : over.items().find((i) => fits(i.id))?.id
        if (!id) throw new Error('The clip was changed or taken out meanwhile')
        return overEdits.cut(id, cut)
      }
      const fits = (i: number) => fileOf(project.scenes[i] ?? '') === page && ((used) => !!used && covers(cut, used))(usedAt(i))
      const index = typeof cutAt === 'number' && fits(cutAt) ? cutAt : project.scenes.findIndex((_, i) => fits(i))
      if (index < 0) throw new Error('The clip was changed or taken out meanwhile')
      await sameClip(index, (await silences.pieces(index)).filter((i) => i !== index && fits(i)), cut, 'Cut out the speaker')
    },
  })
  /** The Strip a Part is picked on. */
  const stripOfPart = (part: FilmPart) => ((here) => (here >= 0 && fileOf(project.scenes[here]) === part.file ? here : project.scenes.findIndex((s) => fileOf(s) === part.file)))(select.under())
  const speakerOver = ({ id }: FilmPart): CutOutButtons => ({
    has: () => !!overClip(id)?.cut,
    all: () => {
      const clip = overClip(id)
      if (clip?.cut && !clipSeconds.has(clip.file)) void measured(clip.file).then(() => around.again(), () => {}) // the button comes when it is wanted
      const used = usedOver(id)
      return !!clip?.cut && (!used || covers(clip.cut, used))
    },
    async cut() {
      const file = overClip(id)?.file
      if (!file) return
      try {
        await measured(file)
      } catch (e) {
        return say(errorText(e))
      }
      const used = usedOver(id)
      if (!used) return
      cutAt = id!
      cutOut.start({ file, page: OVER, name: file.split('/').pop()!, ...used })
    },
    back: () => overEdits.cut(id!),
  })
  const speaker = (part: FilmPart): CutOutButtons => (isOver(part) ? speakerOver(part) : {
    has: () => !!ownClip(part.file)?.cut,
    all: () => {
      const [cut, used] = [ownClip(part.file)?.cut, usedAt(stripOfPart(part))]
      return !!cut && !!used && covers(cut, used)
    },
    async cut() {
      const index = stripOfPart(part)
      const pieces = await silences.pieces(index) // one clip to the user, so all of them
      const [own, used] = [ownClip(part.file), usedAt(...pieces)]
      if (!own || !used) return
      cutAt = index
      cutOut.start({ file: own.file, page: part.file, name: own.file.split('/').pop()!, ...used })
    },
    async back() {
      const index = stripOfPart(part)
      const also = (await silences.pieces(index)).filter((i) => i !== index)
      await sameClip(index, also, undefined, 'Put the background back').catch((e) => say(errorText(e)))
    },
  })
  const endCut = () => ({ index: project.scenes.length, time: pages.layout.duration })
  const tl = wireTimeline(project.fps, tr, { list: () => project.audio, edit: (name, audio, hold) => void saveEdit(name, { audio }, hold), placed: (sound) => placedSounds([sound], pages.layout.strips(), lengthOfSound) }, {
    list: () => project.markers ?? [],
    edit: (name, markers, hold) => void saveEdit(name, { markers }, hold),
  }, {
    list: () => project.effects ?? [],
    edit: (name, effects, hold) => void saveEdit(name, { effects }, hold),
    open: () => effects.open(),
  }, select, {
    scenes: () => project.scenes,
    total: (file) => slots.get(file)?.total,
    follows: () => !!project.soundFollows,
    cuts: () => pages.layout.cuts(),
    peek: (at) => {
      pages.peek(at)
      void pages.again()
    },
    pictures: async (at, times) => {
      pages.peek(at)
      await pages.there() // a join copies the page as it is drawn (#107)
      const slot = slots.get(at.file)
      const taken = slot && !slot.error && may.draw() ? await smallAt(slot, times) : []
      await pages.again() // what `pages.peeking` says by now: the drag may be over
      return Promise.all(taken)
    },
    pause: () => tr.pause(),
  }, hand, dir, putting, swapClip)
  pages.onShow(({ t, scene }) => (tl.at(t, scene), captionsTab.at(t), void over.draw(t)))
  // Transitions, effects and colour by hand (ADR 0032). What a slider tries is laid over the film as it is, and saved when it lets go.
  const dress = onFilm({
    select,
    scenes: () => project.scenes,
    over: () => project.effects ?? [],
    edit: (name, effects, hold) => void saveEdit(name, { effects }, hold),
    try(change) {
      if (change && (!may.work() || pages.loading)) return
      if (change) tr.pause()
      trying = change?.effects
      void pages.dress(change?.scenes ?? project.scenes)
    },
  })
  const effects = wireEffects({
    fps: project.fps,
    select,
    joins: tl.joins,
    film: dress,
    duration: () => pages.layout.duration,
    range: () => ((r) => r && { start: r.from / project.fps, end: r.to / project.fps })(tl.range.now()),
    thumb: (i) => thumbOf(i),
    scale: tl.scale,
    goTo: (t) => (tr.pause(), tr.seek(t)),
    flashesFrom: () => pages.layout.flashesFrom(),
    free: () => may.work(),
    missing: noCard,
    put: (page, effect) => controls.show(page, effect),
    show: (page) => panels.show(page),
  })
  provide({ effects: { run: effects.focus } })
  let drawnIn = -1 // the Scene the Effects tab was drawn for
  pages.onShow(({ scene }) => scene === drawnIn || tr.playing || ((drawnIn = scene), effects.draw(), controls.draw()))
  // The picked Part (#103): its controls in the Motion panel, and its frame on the Stage. Both change it through `hand`.
  const ownOf = (part: FilmPart) => (part.id && pageOf(part.file) ? ownValues(pageOf(part.file)!.page.win)[part.id] : undefined)
  const allOf = (part: FilmPart) => (part.id ? givenOf(pageOf(part.file), part.id, handEdits.of(part.file)) : undefined)
  const valuesOf = (part: FilmPart) => {
    if (isOver(part)) return ((values) => values && valuesAt(values, tr.time - values.from!))(allOf(part))
    const [values, at] = [allOf(part), pages.peeking ?? pages.layout.locate(tr.time)]
    return values && valuesAt(values, at.file === part.file ? at.sceneTime - values.from! : 0)
  }
  const isPicked = (part: FilmPart) => !!part.id && select.has('part', hand.at(part))
  const clipOf = (part: FilmPart) => {
    const own = (slots.get(part.file)?.page.win as { CLIP?: { w?: unknown; h?: unknown } } | undefined)?.CLIP
    return own && [own.w, own.h].every((n) => Number.isFinite(n) && Number(n) > 0) ? { w: Number(own.w), h: Number(own.h), photo: part.id === 'photo' } : undefined
  }
  /** A clip of the user's own that is picked on the Timeline has the controls of its picture. */
  const isClip = (part: FilmPart) => ((strip) => strip.length === 1 && strip[0] === part.scene)(select.now().strip) && ['clip', 'photo'].includes(part.id ?? '') && !!clipOf(part)
  const goTo = (part: FilmPart) => (tr.pause(), tr.seek(Math.floor((part.firstFrame + part.endFrame) / 2) / project.fps))
  const around = wireNow(project.fps, project.size.h > project.size.w, isPicked, (part) => isPicked(part) || isClip(part), {
    size: project.size,
    hand,
    values: valuesOf,
    given: allOf,
    own: ownOf,
    clip: clipOf,
    speaker,
    swap: (part) => {
      const index = stripOfPart(part)
      void kapecut.footage.pick('footage').then((picked) => picked && swapClip(index, picked), (e) => say(errorText(e)))
    },
    beside: (part, id) => givenOf(pageOf(part.file), id, handEdits.of(part.file)),
    over: (part) => (isOver(part) ? over.items().find((i) => i.id === part.id) : undefined),
    overActions: overEdits.actions,
    colours: () => [...new Set(whole.flatMap((p) => (p.color ? [fullColour(p.color)] : [])))],
    goTo,
  })
  pages.onShow(({ t, scene, sceneTime }) => around.at(t, scene, sceneTime))
  const controls = wireControls({
    fps: project.fps,
    select,
    joins: tl.joins,
    film: dress,
    total: (file) => slots.get(file)?.total,
    lengthOf: (file) => lengthOfSound(file),
    music: { of: (sound) => music.of(sound) },
    duration: () => pages.layout.duration,
    bare: (on) => void pages.bare(on),
    playFrom: (t) => (tr.pause(), tr.seek(t), tr.play()),
    partsOf: (at) => film.filter((p) => p.scene === at && p.id).sort((a, b) => a.start - b.start),
    pick: (part) => (goTo(part), select.set({ ...NONE, part: [hand.at(part)] })),
    part: around.box,
    partNow: around.part,
    name: () => project.name,
    about: () => `${project.size.w} x ${project.size.h}, ${project.fps} fps, ${tr.end.toFixed(2)}s`, // as the clock has it
    captions: () => (project.captions ? 'On' : 'Off'),
    toCaptions: () => panels.show('captions'),
  })
  const silences = wireSilences({
    fps: project.fps,
    key: dir,
    select,
    total: (file) => slots.get(file)?.total,
    lengthOf: (file) => lengthOfSound(file),
    scale: tl.scale,
    hear(change, out, from, ended) {
      tr.pause()
      const strips = sceneLayout(pages.states(change.scenes!), project.fps).strips()
      const sounds = (change.audio ?? project.audio).map((a) => ({ ...decoded.find((l) => l.file === a.file)!, ...a }))
      trial = { out, lanes: () => placedLanes(sounds, strips), ended }
      audio.leaveOut(out)
      audio.setLanes(trial.lanes(), select.solo())
      tr.seek(from)
      tr.play()
      if (!tr.playing) endTrial() // the film is loading
    },
    hush: () => tr.pause(),
    say: teller(),
  })
  $('words').hidden = false
  const captionsTab = wireCaptionsTab({
    captions: () => project.captions,
    lines: captionLinesNow,
    set: (name, captions, hold) => saveEdit(name, { captions }, hold),
    words: (name, texts, hold) => {
      const changes: EditChanges = {}
      for (const { file, id, text } of texts) (changes[editKey(file)] ??= {})[id] = { text }
      return saveHandEdit(name, changes, hold)
    },
    seek: (t) => (tr.pause(), tr.seek(t)),
    paused: () => !may.work(),
    say: teller(),
  })
  $('captions').hidden = false
  const wordsTab = wireWordsTab({
    add: (look) => overEdits.look(look),
    picture: () => void kapecut.footage.pick('footage').then((picked) => picked && putting.diskOver(picked), (e) => say(errorText(e))),
  })
  // A photo, a logo or a clip dropped on the Stage lies over the film from there on; on the Timeline it goes into it.
  const overStage = (e: DragEvent) => !!e.dataTransfer?.types.some((t) => t === OWN_FILES_TYPE || t === 'Files')
  well.addEventListener('dragover', (e) => overStage(e) && (e.preventDefault(), (e.dataTransfer!.dropEffect = 'copy'), stage.classList.add('dropping')))
  well.addEventListener('dragleave', (e) => well.contains(e.relatedTarget as Node | null) || stage.classList.remove('dropping'))
  well.addEventListener('drop', (e) => {
    stage.classList.remove('dropping')
    const [own, dropped, r] = [e.dataTransfer?.getData(OWN_FILES_TYPE), [...(e.dataTransfer?.files ?? [])], stage.getBoundingClientRect()]
    if (!own && !dropped.length) return
    e.preventDefault()
    e.stopPropagation() // the window would only copy them in
    const at = { x: ((e.clientX - r.left) / r.width) * project.size.w, y: ((e.clientY - r.top) / r.height) * project.size.h }
    void (own ? putting.ownOver(JSON.parse(own), at) : putting.diskOver(dropped, at))
  })
  const stageEdit = wireStageEdit({
    size: project.size,
    hand,
    select,
    parts: () => {
      const { scene } = pages.layout.locate(tr.time)
      const moves = movesPicture(pages.layout.drawnAt(tr.time)) // it moves the picture from under them (#107), not what lies over the film
      return partsOn(whole, frameAt(tr.time, project.fps)).filter((p) => isOver(p) || (!moves && p.scene === scene))
    },
    values: valuesOf,
    given: allOf,
    fps: project.fps,
    snaps: (e) => tl.snapping.catches(e),
    free: () => zone.free(),
    playing: () => tr.playing || !!pages.peeking,
    pause: () => tr.pause(),
    busy: () => notes.busy(),
    chose: () => panels.controls(),
  })
  pages.onShow(stageEdit.draw)
  provide({
    'part-edit': {
      run: () => (panels.controls(), around.edit()),
      enabled: () => select.now().part.length === 1,
      refused: () => say('Click one Part on the Timeline or the Stage first, then try again'),
    },
  })
  // Whether the words of the picked Part still fit is looked up on its own page, a moment after they last changed.
  let looked = ''
  let lookSoon: ReturnType<typeof setTimeout> | undefined
  const lookPast = () => {
    const [part, more] = [...new Map(whole.filter(isPicked).map((p) => [`${p.file} ${p.id}`, p])).values()]
    const values = part && !more ? allOf(part) : undefined
    const key = values?.text === undefined ? '' : JSON.stringify([part.file, part.id, values])
    if (key === looked) return
    clearTimeout(lookSoon)
    const tell = (past: boolean) => ((looked = key), stageEdit.past(past ? part : undefined), around.past(past ? part : undefined))
    if (!key || isOver(part) || !handEdits.of(part.file)[part.id!]) return tell(false) // as its Scene has it. What lies over the film always fits its box
    const mine = (lookSoon = setTimeout(async () => {
      await pages.there() // a join copies the page as it is drawn (#107)
      if (key === looked || mine !== lookSoon) return
      const slot = slots.get(part.file)
      const canvas = slot && slot.page.canvas()
      if (!slot || !canvas || slot.error || slot.drawError || !may.lend()) return
      // Only a Scene that waits while it draws is seen at it: the picture that was there covers it meanwhile.
      const cover = () => {
        if (slot !== pages.on) return () => {}
        const copy = Object.assign(document.createElement('canvas'), { className: 'stage-copy', width: canvas.width, height: canvas.height })
        copy.getContext('2d')!.drawImage(canvas, 0, 0)
        slot.page.frame.after(copy)
        return () => copy.remove()
      }
      pages.lend(slot)
      const past = await goesPast(slot.page.win, canvas, { id: part.id!, edits: handEdits.of(part.file), size: project.size, total: slot.total!, cover })
      pages.give(slot) // what they are by now
      await pages.again()
      const [now] = film.filter(isPicked)
      if (now && JSON.stringify([now.file, now.id, allOf(now)]) === key) tell(past)
    }, 120))
  }
  pages.onShow(() => tr.playing || lookPast())
  $('format').textContent = ratioOf(project.size)
  $('format').title = `${project.size.w} x ${project.size.h}, ${project.fps} fps. Click for the film's settings`
  $('format').addEventListener('click', () => (select.clear(), panels.controls()))
  select.watch(() => {
    around.again()
    lookPast()
    controls.draw()
    if (select.what() && !replay.running()) (givePanels(), panels.controls())
  })
  // A Note finds its Frame by Scene + Scene time, so it stays put when Claude re-orders the Scenes; a span by its start.
  const notes = wireNotes({
    dir,
    size: project.size,
    fps: project.fps,
    here: (t = tr.time) => {
      const { slot, sceneTime } = pages.at(t)
      return { scene: slot.file, sceneTime, time: t, frame: frameAt(t, project.fps) }
    },
    canvas: () => {
      const { slot } = pages.at(tr.time)
      const picture = pages.over === 'mixed' ? joined : slot.error ? null : slot.page.canvas() // what the user marks is what they see
      return picture && over.onto(picture)
    },
    loading: () => (pages.loading ? pages.there() : undefined),
    layout: () => pages.layout,
    frame: () => tr.frame,
    pause: () => (tr.pause(), pages.over === 'ahead' && tr.seek(tr.time)), // it takes the picture at once
    paused: () => !may.work(),
    seek: (t) => (tr.pause(), tr.seek(t)),
    show: () => panels.show('notes'),
    changed: tl.layoutNotes,
    turned: () => stageEdit.draw(),
    fix: (open) => (isOurs() ? run.ask(ASKS.notes) : copyPrompt(fixPrompt({ project: dir, ...paths, open }))),
  })
  tl.showNotes(notes)
  pages.onShow(notes.draw)
  const oneSize = new Set<string>()
  // How the film is made, a save at a time, for its Replay build (ADR 0026)
  const pageText = (file: string) => fetch(projectUrl(file), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
  const making = wireHistory({
    begun: sessionStorage.getItem(FIRST_SCENE) === dir,
    film: () => ([...slots.values()].some((s) => s.error || s.total === undefined) ? null : filmNow(pages.layout.rows(), film, (p) => (p.id ? givenOf(slots.get(p.file), p.id, handEdits.saved(p.file)) : undefined), project.audio)),
    page: pageText,
    read: kapecut.project.history,
    write: (history) => kapecut.project.keepHistory(dir, history),
  })
  const replay = wireReplay({
    tr,
    size: project.size,
    fps: project.fps,
    film: () => ({ duration: pages.layout.duration, scenes: pages.layout.rows(), parts: film, joins: pages.layout.cuts().flatMap(({ scene, join }) => (join ? [{ scene, kind: join.kind }] : [])), beats: filmBeats(pages.layout, (file) => slots.get(file)!.beats ?? []) }),
    values: allOf,
    story: making.story,
    lanes: () => placedLanes(),
    clip: tl.clipBox,
    ready: () => !projectError && may.work(),
    loaded: pages.there,
    showAll: tl.showAll,
    allOut: panels.crew,
    urlOf: projectUrl,
    // By the window that draws ahead (ADR 0025), so a heavy Scene never holds up the Crew. sharp: as large as the window. None of them is kept (quick).
    picture: async (t, sharp) => {
      const { file, sceneTime } = pages.layout.locate(t)
      const slot = file === undefined ? undefined : slots.get(file)
      if (!slot || slot.error || slot.total === undefined || file === undefined) return null
      const { w, h } = project.size
      const wide = Math.min(innerWidth, (innerHeight * w) / h) * Math.min(2, devicePixelRatio || 1)
      const small = Math.min(1, sharp ? wide / w : Math.sqrt(SMALL_ONE / (w * h)))
      const ask = (scale: number) => kapecut.ahead.draw({
        file, v: slot.v, at: sceneTime, piece: AT_WORK, quick: true, size: project.size, fps: project.fps, scale,
        given: { edits: handEdits.of(file), captions: captionsOf(file), ground: getComputedStyle(stage).backgroundColor, ...ownFonts() },
      })
      const page = slot.v + (sharp ? 0.5 : 0)
      let answer = oneSize.has(page + file) ? null : await ask(small)
      if (answer && 'no' in answer && small < 1) oneSize.add(page + file) // a page that draws at its own size only
      if (oneSize.has(page + file)) answer = await ask(1)
      if (!answer || !('picture' in answer)) return null
      return createImageBitmap(new Blob([answer.picture], { type: 'image/jpeg' }), { resizeWidth: Math.round(w * small), resizeQuality: 'medium' })
    },
    drawn: () => pictured,
    sounds,
  })
  // What a save of someone else changed is carried out by the Crew (#118), over the film as it is now.
  const carried = wireShow({
    size: project.size,
    fps: project.fps,
    rows: () => pages.layout.rows().map((r, i) => ({ ...r, from: pages.laid[i] ? stripOf(pages.laid[i]).from : undefined, thumb: thumbOf(i) })),
    parts: () => film,
    values: (part) => (part.moves ? undefined : allOf(part)),
    laid: tl.laid,
    standing: () => {
      if (!may.lend() || projectError || !pages.layout.frames || pages.layout.drawnAt(tr.time)) return null
      const { scene, slot } = pages.at(tr.time)
      return slot && !slot.error && !slot.drawError && slot.total !== undefined ? { scene, time: tr.time } : null
    },
    overlay: (edits) => {
      const { slot, sceneTime } = pages.at(tr.time)
      if (pages.loading || !slot || slot.error || slot !== pages.on) return !edits
      if (!edits && pages.showing(slot) === sceneTime) return true // nothing was laid over it: a hand's edits forget what is drawn
      const own = handEdits.of(slot.file)
      pages.lend(slot)
      setEdits(slot.page.win, edits ? { ...own, ...Object.fromEntries(Object.entries(edits).map(([id, now]) => [id, { ...own[id], ...now }])) } : own)
      if (!edits) return void pages.again(), true
      try {
        return !slot.page.win.renderAt!(sceneTime) // one that draws later cannot follow a hand
      } catch {
        return false
      }
    },
    follows: live.follows,
    time: () => tr.time,
    go: async (t) => {
      if (may.lead()) tr.seek(t)
      if (pages.loading) return // that ends with it
      await pages.there()
      await pages.on?.page.painted()
    },
    enters: live.enters,
    page: pageText,
    unsaved: () => unsaved.things(),
    cover: () => {
      const { slot, sceneTime } = pages.at(tr.time)
      const ahead = pages.over === 'ahead'
      const canvas = slot === pages.on && (ahead ? joined : slot.page.canvas())
      if (!canvas) return () => {}
      try {
        if (!ahead && !keepsPicture(canvas) && pages.draw(slot, sceneTime)) return () => {} // a WebGL picture is there only right after it was drawn
        const copy = Object.assign(document.createElement('canvas'), { className: 'stage-copy', width: canvas.width, height: canvas.height })
        copy.getContext('2d')!.drawImage(canvas, 0, 0)
        slot.page.frame.after(copy)
        return () => copy.remove()
      } catch {
        return () => {}
      }
    },
  })
  // The Parts of a page are on the Timeline as they are written, before it is saved (ADR 0022).
  const unsaved = wireUnsaved({
    spot(file, seconds) {
      const i = pages.laid.findIndex((s) => fileOf(s) === file && !stripOf(s).off)
      const row = pages.layout.rows()[i]
      if (row) return { scene: i, from: row.start, to: row.end }
      const list = toCome(planned, pages.files(), pages.layout.duration)
      const next = list.find((c) => c.file === file)
      const from = next?.from ?? pages.layout.duration
      return { scene: pages.laid.length + (next ? list.indexOf(next) : 0), from, to: next?.to ?? from + (seconds ?? 5) }
    },
    film: () => film,
    set: (list) => tl.unsaved(list, !pages.loading),
    clips: tl.unsavedClips,
    clip: tl.partBox,
    picture(part) {
      const [{ slot, sceneTime }, r] = [pages.at(tr.time), $('stage').getBoundingClientRect()]
      if (!part.box || slot?.file !== part.file || sceneTime < part.from || sceneTime >= part.to || !r.width) return
      const [k, { x, y, w, h }] = [r.width / project.size.w, part.box]
      return atPart({ x: r.left, y: r.top, w: r.width, h: r.height }, { key: part.id ?? part.label, lane: part.lane, box: { l: x * k, r: (x + w) * k, t: y * k, b: (y + h) * k } })
    },
    look(part) {
      if (!live.follows() || !may.lead() || !Number.isFinite(part.firstFrame)) return
      tr.seek(momentFor([{ key: '', lane: part.lane, label: part.label, start: part.start, end: part.end }], tr.time, project.fps))
    },
    busy: () => carried.carrying() || tr.playing || replay.running(),
    pen: code.caret,
  })
  live.unsaved(unsaved)
  tl.onLaid(() => (unsaved.laid(), carried.laid(), silences.draw()))
  for (const id of ['timeline', 'stage']) $(id).addEventListener('pointerdown', carried.touched, { capture: true })
  const zone = wireZone({
    size: project.size,
    platforms: () => project.platforms ?? [],
    pick: (platforms) => void saveEdit('Change platforms', { platforms }),
    show: () => (select.clear(), givePanels(), panels.controls()),
    // One that goes along a path is marked where it is now, not all it goes over.
    film: () => whole.map((p) => {
      const v = p.moves && p.box && valuesOf(p)
      if (!v) return p
      const [left, top, right, bottom] = [Math.max(0, v.x!), Math.max(0, v.y!), Math.min(project.size.w, v.x! + v.w!), Math.min(project.size.h, v.y! + v.h!)]
      return { ...p, box: right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : undefined }
    }),
  })
  pages.onShow(({ t }) => zone.at(frameAt(t, project.fps)))
  const mute = $('mute')
  mute.addEventListener('click', () => {
    const on = mute.getAttribute('aria-pressed') !== 'true'
    mute.setAttribute('aria-pressed', String(on))
    audio.mute(on)
    menusChanged()
  })
  // (Re)decodes every Audio file; keep: only files not decoded yet (a moved or removed lane, a project.json edit). A
  // later call wins, so two quick saves never land out of order; a keep call that overtakes a full one decodes in full,
  // so a sound file saved meanwhile is never played from its old buffer. Of a clip's voice only what the film uses is decoded (voices.ts).
  let audioLoads = 0
  let decoded: Lane[] = []
  // Music goes down where somebody speaks (ADR 0043): placed anew whenever the clips, the sounds or the words are others.
  const music = wireMusicDown({
    audio: () => project.audio,
    lanes: () => decoded,
    strips: () => (projectError || pages.laid.some((s) => !stripOf(s).off && slots.get(fileOf(s))?.total === undefined) ? undefined : pages.layout.strips()),
    busy: () => run.working(),
    took: (audio) => {
      project = { ...project, audio }
      void loadAudio(true)
    },
    drawn: () => controls.draw(),
    say: teller(),
  })
  run.onChange(() => run.working() || void music.place())
  const lengthOfSound = (file: string) => secondsOf(decoded.find((l) => l.file === file))
  /** The sounds as they are heard now: a clip's voice wherever the Strips show it (ADR 0017). */
  const placedLanes = (sounds: readonly Lane[] = decoded, strips = pages.layout.strips()) => (placedSounds(sounds, strips, lengthOfSound) as (PlacedLane & { pace?: number })[]).map((l) => (l.pace ? { ...l, buffer: undefined, voice: undefined, ...paced.get(l.file) } : l))
  const lanesNow = () => trial?.lanes() ?? placedLanes()
  const paced = new Map<string, Pick<Lane, 'buffer' | 'voice'>>() // voices at another speed (ADR 0031), by file: a copy each, made by main
  const pacedUses = () => new Map((placedSounds(decoded, pages.layout.strips(), lengthOfSound) as (PlacedLane & Placed)[]).flatMap((l) => (l.pace ? [[l.file, { of: l.of!, speed: l.pace }] as const] : [])))
  /** Has main make one, unless it is there. */
  const pace = (of: string, speed: number) => kapecut.footage.pace(of, speed).catch((e) => Promise.reject(new Error(`The sound of ${plainSound(of)} cannot be played at ${+speed.toFixed(2)}x: ${errorText(e)}`)))
  /** Has the ones the film uses now, and lets go of the rest. True: there is a new one. */
  const readPaced = async () => {
    let fresh = false
    const uses = pacedUses()
    for (const file of paced.keys()) if (!uses.has(file)) paced.delete(file)
    for (const [file, { of, speed }] of uses) {
      if (paced.has(file)) continue
      try {
        await pace(of, speed)
        const wave = await kapecut.footage.wave(file)
        paced.set(file, wave ? { voice: asVoice(wave, audio.context.sampleRate) } : { buffer: (await loadLanes(audio.context, [{ file, start: 0, volume: 1 }], projectUrl))[0].buffer })
        fresh = true
      } catch (e) {
        say(errorText(e))
      }
    }
    return fresh
  }
  let fullPending = false
  let audioReady: Promise<void> = Promise.resolve() // the newest load
  const loadAudio = (keep = false) => (audioReady = decodeAudio(keep))
  /** The Audio files as the Export gets them, each with the length the app plays it at, so a piece and its fades end alike. Throws when one at another speed cannot be made: its file may have gone since the film played it. */
  const exportSounds = async () => {
    await audioReady
    await music.settled()
    for (const { of, speed } of pacedUses().values()) await pace(of, speed)
    return project.audio.map((a) => ({ ...a, length: lengthOfSound(a.file) }))
  }
  let isThere = () => {}
  const filmThere = new Promise<void>((done) => (isThere = done)) // every Scene did, or could not: until then nothing else takes the page's time
  let filling: Promise<unknown> = Promise.resolve()
  /** Has every voice decoded where it is heard now, one call after the other. True: some of it was not yet. */
  const fill = () => {
    const mine = filling.then(readPaced).then(async (fresh) => (await fillVoices(placedLanes(), (file, { rate }, span) => decodePart(audio.context, projectUrl(file), rate, span), async (file) => (await loadLanes(audio.context, [{ file, start: 0, volume: 1 }], projectUrl))[0].buffer, tr.time)) || fresh)
    filling = mine.catch(() => {})
    return mine
  }
  /** Puts the sounds where they are now. A voice that is heard at other seconds joins in once those are decoded. */
  const placeSounds = async () => {
    audio.setLanes(lanesNow(), select.solo())
    if (!(await fill())) return
    audio.setLanes(lanesNow(), select.solo())
    if (tr.sounds) audio.play(tr.time)
  }
  // Of a voice that is heard for longer only the minutes around the playhead are decoded: as that moves on, the next ones join.
  let stretch = 0
  let restsAt: ReturnType<typeof setTimeout> | undefined
  pages.onShow(({ t }) => {
    if (stretch === (stretch = stretchAt(t)) || !decoded.some((l) => l.voice)) return
    clearTimeout(restsAt) // a scrub goes over many of them: only where it rests is any decoded
    restsAt = setTimeout(() => void fill().then((more) => more && tr.sounds && audio.join()), tr.playing ? 0 : 300)
  })
  const decodeAudio = async (keep: boolean) => {
    keep &&= !fullPending
    if (!keep) fullPending = true
    const me = ++audioLoads
    const list = project.audio
    const have = new Map(keep ? decoded.map((l) => [l.file, l]) : [])
    const fresh = await loadLanes(audio.context, list.filter((a) => !have.has(a.file)), projectUrl, async (file) => {
      const wave = await kapecut.footage.wave(file)
      return wave && asVoice(wave, audio.context.sampleRate)
    })
    if (me !== audioLoads) return
    if (!keep) (fullPending = false), paced.clear()
    for (const l of fresh) have.set(l.file, l)
    // Only the sound itself is shared: two entries of one file have each their own cut and fades.
    const lanes = (decoded = list.map((a) => ({ ...a, buffer: have.get(a.file)!.buffer, voice: have.get(a.file)!.voice, error: have.get(a.file)!.error })))
    await filmThere
    if (me !== audioLoads) return
    tl.lanes(lanes)
    await fill()
    if (me !== audioLoads) return
    audio.setLanes(lanesNow(), select.solo())
    if (tr.sounds) audio.play(tr.time) // decoded while playing: join in at the Frame on screen
    void music.place()
    mute.hidden = !lanes.length
    menusChanged()
  }
  const isAudio = (file: string) => project.audio.some((a) => a.file === file)
  void loadAudio()
  // The Scene pages in the folder that no Strip shows. Every Scene has a renderAt (ADR 0001), a page without one is some other file.
  // The Style's own examples are not the film's. Each page is read once, and again when it was saved.
  const isScene = new Map<string, Promise<boolean>>()
  const findSpare = async (listed: string[]) => {
    const found = listed.filter((f) => /\.html?$/i.test(f) && !f.startsWith('style/') && !pages.files().includes(f) && !isTwin(f, pages.files()))
    const read = (f: string) => {
      const is: Promise<boolean> = fetch(`${projectUrl(f)}?only-read`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.statusText)))).then((page) => /\brenderAt\b/.test(page))
        .catch(() => (isScene.get(f) === is && isScene.delete(f), false)) // not known: asked again next time
      isScene.set(f, is)
    }
    for (const f of found) if (!isScene.has(f)) read(f)
    const are = await Promise.all(found.map((f) => isScene.get(f)!))
    return found.filter((f, i) => are[i] && !pages.files().includes(f))
  }
  const files = wireFiles({
    dir,
    logos: () => logosOf(filmBrand()),
    putLogo: (file) => void putting.logo(file),
    scenes: pages.files,
    audio: () => project.audio.map((a) => a.file),
    place: (file) => inTurn(() => place(file)),
    put: (list, where) => void (where === 'over' ? putting.ownOver(list) : putting.own(list, where === 'end' ? endCut() : undefined)),
    spare: { find: findSpare, show: (list) => scenes.spare(list.map((file) => ({ file, thumb: [...(small.get(file)?.at.values() ?? [])].find(Boolean) }))) },
  })
  const place = (file: string) => select.addSound(file, frameAt(tr.time, project.fps) / project.fps)
  // The first Frame of the Scene before (-1) or after (1) the one on screen; undefined past either end.
  const sceneStart = (by: number) => {
    const rows = pages.layout.rows()
    let i = pages.layout.locate(tr.time).scene + by
    while (rows[i] && rows[i].end <= rows[i].start) i += by // one that is off has no Frame to go to
    return rows[i]?.start
  }
  const toScene = (by: number) => () => {
    const start = sceneStart(by)
    if (start !== undefined) (tr.pause(), tr.seek(start))
  }
  // The Scenes that opened and list no Parts, each once. One that did not open is not known to have none.
  const withoutParts = () => [...slots.values()].filter((s) => s.total !== undefined && !s.error && !s.parts?.length).map((s) => s.file)
  // Those with a Part nobody can edit (it has no id, ADR 0015), or with none: one prompt does both (#104).
  const notEditable = () => [...slots.values()].filter((s) => s.total !== undefined && !s.error && (!s.parts?.length || s.parts.some((p) => !p.id))).map((s) => s.file)
  provide({
    'editable-prompt': { run: () => (isOurs() ? run.ask(ASKS.editable) : copyPrompt(editablePrompt({ project: dir, ...paths, scenes: notEditable() }))), enabled: () => notEditable().length > 0, label: () => (isOurs() ? ASK_LABELS.editable : 'Copy Editable Parts prompt') },
    'parts-prompt': { run: () => copyPrompt(partsPrompt({ project: dir, ...paths, scenes: withoutParts() })), enabled: () => withoutParts().length > 0, gone: isOurs },
    'previous-scene': { run: toScene(-1), enabled: () => sceneStart(-1) !== undefined },
    'next-scene': { run: toScene(1), enabled: () => sceneStart(1) !== undefined },
    'add-audio': {
      run: (file) => file && place(file),
      items: () => files.files().filter((f) => fileKind(f) === 'audio').map((f) => ({ arg: f, label: f })),
    },
    mute: { run: () => mute.click(), enabled: () => !mute.hidden, checked: () => mute.getAttribute('aria-pressed') === 'true' },
  })
  // Sound follows (#96): whether sounds and markers move with the Scenes before them. Kept in the Project, so undo has it too.
  const follows = $('sound-follows')
  const showFollows = () => {
    follows.setAttribute('aria-pressed', String(!!project.soundFollows))
    menusChanged()
  }
  provide({
    'rename-project': { run: () => askName(project.name, (name) => void inTurn(() => saveEdit('Rename Project', { name }))) },
    save: { run: () => toast('Nothing to press: KapeCut saves every change by itself') },
  })
  const toggleFollows = () => inTurn(() => saveEdit('Sound follows', { soundFollows: !project.soundFollows }))
  follows.addEventListener('click', toggleFollows)
  provide({ 'sound-follows': { run: toggleFollows, checked: () => !!project.soundFollows } })
  showFollows()
  // The way in for every edit the app makes to project.json (#91): shown at once, then written by main, which puts only
  // what changed into the file on disk and gives it to Undo by its name. hold: the same for each write of one held key.
  // A re-read that an edit overtook keeps the page's own values; it is read once more for what else had changed.
  const projectFile = createOwnFile(() => void queueSave('project.json'))
  const saveEdit = async (name: string, change: Editable, hold?: string, seek?: number) => {
    if (projectError) return say(brokenSays('try again')) // main would refuse it too
    live.hand()
    carried.end()
    const from = Object.fromEntries(Object.keys(change).map((k) => [k, project[k as keyof Editable]])) as Editable
    trying = undefined
    delete from.name // where the file has none the page shows the folder's
    project = { ...project, ...change }
    if (change.name) showProject()
    showFollows()
    if (change.audio) (void loadAudio(true), void files.refresh())
    if (change.audio || change.platforms || 'captions' in change) showCaptions()
    if (change.over) showEdits()
    // In its turn, as an open Scene page must not go while a reload waits for it.
    if (change.scenes || change.effects)
      pages.turn(async () => {
        await reload(pages.lay(project.scenes))
        if (seek !== undefined) tr.seek(seek)
        await files.refresh()
      }).catch((e) => showError(errorText(e), 'Project error'))
    // True: changed on disk meanwhile, so it is taken whole. After one that failed the list on disk comes back.
    await projectFile.write(() => kapecut.project.edit({ name, from, to: change, hold })).catch((e) => say(errorText(e)))
  }

  let planned: Plan = [] // how the film will go, while it is made
  const showStrips = () =>
    tl.scenes(
      pages.layout.rows().map((r, i) => ({ ...r, thumb: thumbOf(i), error: !!r.error })),
      pages.layout.duration,
      whole,
      filmBeats(pages.layout, (file) => slots.get(file)!.beats ?? []),
    )
  // Reloads the given Scene pages and keeps the Project time; the Scene on screen reopens at its own Scene time.
  const reload = (list: Slot[], before?: Before) => {
    replay.stop()
    if (!before) carried.end()
    return pages.load(list, async (t) => {
      for (const { file, total } of slots.values()) if (total !== undefined) lengths.set(file, total)
      for (const m of [mixer, softMixer]) m.prepare(project.scenes.map(stripOf), project.effects)
      try {
        await Promise.all([...slots.values()].map((s) => takeThumbs(s, t)))
        begun = true
      } finally {
        void placeSounds() // the voices of clips go where their pictures are now
        void music.place()
        over.give()
        setFilm()
        scenes.render() // even after a throw: a stale list would seek by an old Scene index
        sayEdits()
        menusChanged()
        notes.renderList() // new Scene lengths and order: flags and labels
        if (planned.length) tl.toCome(toCome(planned, pages.files(), pages.layout.duration)) // a Scene that came in takes its place, so the Timeline keeps its scale
        unsaved.saved()
        showStrips()
        effects.draw()
        controls.draw()
        $('effects').hidden = !pages.layout.frames
        if (before) carried.after(before)
        making.saw()
      }
    })
  }

  const scenes = wireScenes({
    fps: project.fps,
    rows: () => pages.layout.rows().map((r, i) => ({ ...r, thumb: thumbOf(i) })),
    order: () => project.scenes,
    current: () => pages.layout.locate(tr.time).scene,
    time: () => tr.time,
    seek: (t) => (tr.pause(), tr.seek(t)),
    paused: () => !may.work(),
    broken: () => !!projectError,
    notes,
    changed: () => queueSave('project.json'),
    putIn: (file) => inTurn(() => select.putIn(file)),
    turnOn: (i, file) => tl.turnOn(i, file),
    trashed: () => void files.refresh(),
  })

  pages.onShow(({ scene }) => scenes.mark(scene))

  // The film's own Brand (ADR 0041): what the user picks from has it first, and the pages can load its fonts.
  const readBrand = async () => {
    const next = await kapecut.project.brand().catch((e) => void say(`The brand of this film cannot be used. ${errorText(e)}`)) ?? null
    if (JSON.stringify(next) === JSON.stringify(filmBrand())) return
    setFilmBrand(next)
    over.again()
    showBrand()
    void files.refresh()
    await queueSave('brand/brand.json') // each page loads its fonts as it opens
  }
  const showBrand = () => (captionsTab.brand(), wordsTab.brand(), around.again(), giving.draw())
  const GIVE = 'Use a brand' // one step for Undo, of up to three files
  const giving = wireGiveBrand({
    there: () => ({ over: over.items().some((i) => i.kind === 'words' || i.kind === 'shape'), captions: !!project.captions }),
    paused: () => !may.work(),
    say: teller(),
    async give(id, change) {
      const hold = crypto.randomUUID()
      await kapecut.project.giveBrand(id, GIVE, hold)
      await readBrand()
      const brand = filmBrand()
      if (!brand || !change) return
      await over.there()
      const edits = toBrand(withHand(over.items(), handEdits.saved(OVER), project.size), brand, project.size)
      if (Object.keys(edits).length) await saveHandEdit(GIVE, { [OVER]: edits }, hold)
      if (project.captions) await saveEdit(GIVE, { captions: { ...project.captions, ...brandCaptions(brand) } }, hold)
    },
  })
  const reread = () => (void readBrand(), void queueSave('edits.json'), queueSave('project.json'))
  wireUndo({ paused: () => !may.work(), inTurn: scenes.inTurn, changed: () => (live.hand(), reread()), say: teller() })
  wireTools()
  wireHandLost({ inTurn: scenes.inTurn, changed: reread, say: teller() })

  // The first Scene of a film the user's AI made: the Crew sets it down (#118). The page reloaded for it.
  const first = sessionStorage.getItem(FIRST_SCENE) === dir && live.cursors()
  // The page is new, so what had the focus is gone: on the film, from where Tab goes on (#122).
  if (sessionStorage.getItem(FIRST_SCENE) === dir && document.activeElement === document.body) $('stage-well').focus()
  sessionStorage.removeItem(FIRST_SCENE)
  const filmOpen = pages.turn(async () => {
    await Promise.all([readEditsFile(), readWordsFile()])
    await reload(pages.lay(project.scenes), first ? carried.nothing(firstThings()) : undefined)
  })
  void filmOpen.then(() => carried.read(pages.files()), () => {}) // what each page draws now, to tell what a save changes
  void filmOpen.then(readBrand, () => {}) // says why, when it is damaged
  void filmOpen.then(notes.resume, () => {}) // a queue that failed says so itself
  void filmOpen.then(isThere, isThere)
  void filmThere.then(() => (document.documentElement.dataset.there = ''))
  let byOthers = false // some of them are the AI's
  let showing = 0 // when the finished film began to play by itself
  const applySaves = async (changed: string[]) => {
    const before = byOthers && live.cursors() ? carried.before() : undefined
    if (byOthers) making.is(['looks', 'fixes'].includes(run.view()?.doing ?? '') ? 'check' : 'ai')
    byOthers = false
    const order = JSON.stringify(project.scenes)
    if (changed.includes('project.json')) {
      try {
        const { got, old } = await projectFile.read(() => readProject(dir))
        const next = got!
        if (next === SET_UP) throw new Error(`No project.json in ${folderName(dir)}`) // deleted: the last good Project keeps playing
        if ('begun' in next) throw new Error(NO_SCENES)
        // shortcut: a new Design size or fps reopens the page; rebuild in place if that turns out common.
        if (next.size.w !== project.size.w || next.size.h !== project.size.h || next.fps !== project.fps) return keepTime(dir, tr.time), location.reload()
        project = old ? keepHand(next, project) : next
        showFollows()
        projectError = undefined
        projectState = 'ready'
      } catch (e) {
        projectError = errorText(e)
        projectState = 'error'
      }
      showProject()
      zone.draw()
      void files.refresh() // the Scenes it leaves out and the Audio files it adds
    }
    over.saved(changed)
    const fresh = pages.lay(project.scenes)
    const others = changed.filter((f) => f !== 'project.json' && f !== 'edits.json')
    if (changed.includes('edits.json')) await readEditsFile() // the load below hands them out
    if (changed.includes('project.json') || others.some(isAudio)) void loadAudio(!others.some(isAudio))
    // A saved file no Scene is named after (a script, an image) may be used by any Scene.
    const shared = others.some((f) => !slots.has(f) && !isAudio(f))
    // Nothing new to open: a film that plays goes on (a marker put in while it plays has project.json read again).
    const { speed } = tr
    const first = tr.playing && showing > touched // the film's first showing: what the AI saved last ends it for nobody but a user at work
    const goesOn = tr.playing && !shared && !fresh.length && !others.some((f) => slots.has(f)) && JSON.stringify(project.scenes) === order
    if (before) await carried.read(others.filter((f) => slots.has(f)))
    await reload(shared ? [...slots.values()] : [...new Set([...fresh, ...others.filter((f) => slots.has(f)).map((f) => slots.get(f)!)])], before)
    if ((goesOn || (first && showing > touched)) && may.work()) tr.play(speed)
  }
  const queueSave = (file: string) => {
    saveWaits()
    return pages.changed(file)
  }
  onSaved('film', ({ file, what, by, drawn }) => {
    // Notes never change a Scene. Main sends notes.json only when someone else (Claude) wrote it.
    if (what === 'notes') return void notes.reload().then((done) => live.saved(file, done))
    if (file.startsWith('brand/')) void readBrand()
    isScene.delete(file) // here, as a newer save may overtake this refresh before it looks for Scenes
    void files.refresh(file) // a file added, changed or deleted
    if (file === '.kapecut/footage.json') void music.reread()
    if (what === 'plan') return void showPlan()
    if (!drawn && !isAudio(file)) return
    byOthers ||= by === 'ai'
    queueSave(file).then(() => showPlan())
  })
  // The check draws in a window of its own and says as a Scene's turn comes.
  kapecut.agent.onLook((at) => (tellings.check(at), live.checks(at)))
  // Main asks for the AI, which cannot see its own film (#118): what is saved by then, and never in the middle of an Export.
  kapecut.agent.onFilm(async (ask, stopped, look) => {
    byOthers = true // what is new by then is the AI's: the Crew goes on with what it carries
    await queueSave('project.json')
    while (!may.work() && !stopped()) await new Promise((r) => setTimeout(r, 500))
    if (projectError) return [{ file: 'project.json', total: null, frames: 0, faults: [{ kind: 'broken', scene: 'project.json', why: projectError }], notes: [], jumps: [], picture: null }]
    if (ask.kind === 'silences') return silences.inWords(ask.file, ask.step)
    if (ask.kind === 'look') {
      const given = Object.fromEntries([...new Set(project.scenes.map(fileOf))].map((file) => [editKey(file), { edits: handEdits.saved(file), captions: captionsOf(file) }]))
      const lengths = Object.fromEntries(project.audio.map(({ file }) => [file, lengthOfSound(file)]).filter(([, s]) => s !== undefined)) as Record<string, number>
      looking = true
      return look({ size: project.size, fps: project.fps, platforms: project.platforms ?? [], strips: pages.states(project.scenes), effects: project.effects ?? [], over: { items: over.items(), edits: handEdits.saved(OVER) }, audio: project.audio, given, lengths, ...ownFonts() }).finally(() => (looking = false))
    }
    return pages.layout.rows().map(({ file, start }): FilmList[number] => {
      const edits = handEdits.saved(file)
      const said = new Map(captionsOf(file).map((c) => [c.id, c.text]))
      const nameOf = (p: Part) => (p.id && said.has(p.id) ? (edits[p.id]?.text ?? said.get(p.id)!) : p.label) // all of a caption: a word in it may have to be corrected
      return { scene: file, from: round2(start), seconds: round2(slots.get(file)?.total ?? 0), parts: (slots.get(file)?.parts ?? []).map((p) => ({ ...(p.id && { id: p.id }), lane: p.lane, name: nameOf(p), from: round2(p.from), to: round2(p.to), ...(p.id && edits[p.id] && { 'by hand': Object.keys(edits[p.id]) }) })) }
    })
  })
  // The Scenes that are still to come (#118), while the film is made: after the last one on the Timeline.
  run.where(() => {
    const { slot, sceneTime } = pages.at(tr.time)
    return { scene: slot.file, sceneTime }
  })
  select.watch(() => {
    const parts = hand.list()
    run.about(aboutOf(select.what(), { ...project, parts, lanes: parts.map((_, at) => whole.find((p) => hand.at(p) === at)?.lane) }))
  })
  const showPlan = wirePlan(run, () => [...pages.files(), pages.layout.duration], (plan) => {
    planned = plan
    const list = toCome(plan, pages.files(), pages.layout.duration)
    tl.toCome(list)
    return list
  }, () => (nameScene(), showStrips(), scenes.render(), notes.renderList(), controls.draw()))
  // The film is done: it plays from its start, once, unless the user is at work in it.
  const WORKS = 15_000 // ms after the last press of a key or the mouse
  const READY = 45_000 // ms it waits at most for the pictures that Play needs
  for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, () => (touched = moved = Date.now()), { capture: true, passive: true })
  window.addEventListener('pointermove', () => (moved = Date.now()), { capture: true, passive: true })
  const playOnce = async () => {
    const [view, end] = [run.view(), run.view()?.end]
    if (end?.kind !== 'done' || end.about !== 'film' || sessionStorage.getItem('film-played') === String(end.at)) return
    sessionStorage.setItem('film-played', String(end.at))
    if (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }))
    await pages.settled() // a save that came meanwhile too
    const busy = () => Date.now() - touched < WORKS || run.writing() || !may.lead() || projectError || [...document.querySelectorAll('dialog[open], .pop')].some((el) => el.checkVisibility())
    if (busy() || run.view() !== view) return
    await Promise.race([ahead.ready(), new Promise((r) => setTimeout(r, READY))]) // so that it is smooth
    if (busy() || run.view() !== view) return
    tr.seek(0)
    tr.play()
    showing = Date.now()
  }
  forceLanes = tl.forceParts
  run.onChange(() => (void showPlan(), void playOnce(), filmBuild(run)))
  filmBuild(run)
  void filmOpen.catch(() => {}).then(() => (void showPlan(), playOnce()))
  const templates = wireTemplatesTab({
    scenes: pages.files,
    redraw: (style) => (isOurs() ? run.ask(ASKS.redraw) : copyPrompt(restylePrompt({ project: dir, ...paths, scenes: pages.files(), style }))),
    changed: () => (void files.refresh(), queueSave('style/style.md')), // any Scene may load a file of the Style
  })
  wireSaveTemplate({
    size: project.size,
    fps: project.fps,
    scenes: () => pages.layout.rows().map(({ file, error }, i) => {
      const { page: { frame }, parts } = slots.get(file)!
      return { file, error, thumb: thumbOf(i), loaded: loadedBy(frame), colors: (parts ?? []).flatMap((p) => (p.lane === 'light' && p.color ? [p.color] : [])) }
    }),
    free: exportFree,
    busy: (on) => (tr.pause(), holdForTemplate(on)),
    write: (missing) => (isOurs() ? run.ask(ASKS.look) : copyPrompt(stylePrompt({ project: dir, ...paths, scenes: pages.files(), missing }))),
    saved: () => templates.reread(),
  })
  const listed = wireExport({
    size: project.size,
    fps: project.fps,
    range: tl.range.now,
    frames: () => pages.layout.frames,
    pause: () => tr.pause(),
    begins() {
      preview(null) // a drag going on is not in the film
      carried.end()
      tr.pause()
      scenes.lock()
    },
    turn: pages.turn,
    async ready() {
      await Promise.race([pages.there(), new Promise((r) => setTimeout(r, 3000))]) // a join may still draw, or a Scene that never ends
      await over.there() // its page opens with the first thing put there
      const audio = await exportSounds().catch(errorText)
      if (typeof audio === 'string') return audio
      return projectError ? brokenSays('export') : { name: project.name, audio, strips: pages.states(), design: project.size, effects: project.effects, over: over.items().length > 0 } // a broken one has a Scene list that is not the one on screen
    },
    shown(file) {
      const slot = pageOf(file)
      if (!slot || slot.error || slot.total === undefined) return null
      if (file !== OVER) pages.lend(slot)
      return drawable(slot.page.frame, slot.total)
    },
    ended() {
      scenes.lock()
      tr.seek(tr.time) // the viewer shows the transport's Frame again
    },
  })
  await Promise.all([filmOpen, listed])
  exportOff(false)
}

const may = stageUse(exporting, () => onStage)
let onStage: OnStage // set as a Project opens

const titleOf = (page: string) => page.replace(/^.*\//, '').replace(/\.html$/, '').replace(/[-_]+/g, ' ')
const projectFix = (error: string): Fix | undefined => error === NEWER ? undefined : ({ plain: 'Something in your film is broken, so it cannot be shown as it is now.', ask: brokenAsk('project.json', error) })
onOurs(menusChanged)
let copyFailed = () => {} // takes that off the header's line
// Connect and the fix prompt: a failed copy says why in the header's message line, beside the other "could not"
// messages, and the next good copy clears it (only it, never an Export message).
const copyPrompt = (text: string) =>
  kapecut.clipboard.write(text).then(
    () => {
      toast('Prompt copied')
      copyFailed()
      return true
    },
    (e) => ((copyFailed = sayInHeader(`Could not copy the prompt: ${errorText(e)}`)), false),
  )
/** The Project files a Scene page has loaded, by its own record. */
function loadedBy(frame: HTMLIFrameElement) {
  const all = frame.contentWindow?.performance.getEntriesByType('resource') ?? []
  return all.map((e) => new URL(e.name).pathname).filter((p) => p.startsWith('/project/')).map((p) => decodeURIComponent(p.slice('/project/'.length)))
}

/** A canvas drawn on in 2D has its picture until the next draw. */
function keepsPicture(canvas: HTMLCanvasElement) {
  try {
    return !!canvas.getContext('2d')
  } catch {
    return false // it draws through an OffscreenCanvas
  }
}

function wireTransport(fps: number, render: (t: number) => unknown, audio: ReturnType<typeof createAudio>, start: number, loop: () => { start: number; end: number } | undefined, onStart: () => void, onStill: (t: number) => number, { past, stopped }: { past: (t: number) => number; stopped: () => void }) {
  const scrub = $('scrub') as HTMLInputElement
  const play = $('play')
  const [time, total, frameNo, state] = ['time', 'total', 'frame-no', 'play-state'].map($)
  scrub.step = String(1 / fps)
  // All of it in words, also where the row has no room for them
  $('clock').addEventListener('pointerenter', () => ($('clock').title = `${time.textContent} ${total.textContent}, Frame ${frameNo.textContent!.replace(/\D+/, '')}, ${state.textContent}. ${$('spec').textContent}\n${$('scene-name').title}, ${$('scene-count').textContent}${[...$('on-screen').children].map((part) => `\n${part.textContent}`).join('')}`))
  const showPlaying = (on: boolean) => {
    play.classList.toggle('playing', on)
    play.setAttribute('aria-label', on ? 'Pause' : 'Play')
    state.classList.toggle('playing', on)
    // No longer than Playing: the title row is full in the tall window.
    state.textContent = !on ? 'Paused' : tr.sounds ? 'Playing' : `${tr.speed > 0 ? 'Fast' : 'Back'} ${Math.abs(tr.speed)}x`
  }
  const fail = (t: number, e: unknown) => {
    tr.pause()
    showPlaying(false) // an async failure lands after draw already set the icon
    if (!(e instanceof SceneThrew)) showError(`Drawing ${t.toFixed(2)}s failed: ${errorText(e)}`, 'Error')
  }
  let wasSpeed = 0
  const tr = createTransport({
    fps,
    total: 0,
    start,
    loop,
    onStart,
    onStill,
    // A suspended context's clock stands still, so scheduling now would start the sound late: wait, then join in.
    onPlay: (t) => (audio.context.state === 'suspended' ? void audio.context.resume().then(() => tr.sounds && audio.play(tr.time)) : audio.play(t)),
    onStop: () => (audio.stop(), stopped()),
    past,
    heard: audio.heard,
    draw(t) {
      // A Scene that throws stops playback instead of leaving it stuck on Pause.
      try {
        Promise.resolve(render(t)).catch((e) => fail(t, e))
      } catch (e) {
        fail(t, e)
      }
      scrub.max = String(tr.end)
      scrub.value = String(t)
      time.textContent = `${t.toFixed(2)}s`
      total.textContent = `/ ${tr.end.toFixed(2)}s`
      frameNo.textContent = `F ${tr.frame}`
      showPlaying(tr.playing)
      if (tr.speed !== wasSpeed) menusChanged()
      wasSpeed = tr.speed
    },
  })
  const toggle = () => (tr.toggle(), tr.seek(tr.time)) // seek refreshes the play icon
  play.addEventListener('click', toggle)
  $('back').addEventListener('click', () => tr.step(-1))
  $('fwd').addEventListener('click', () => tr.step(1))
  scrub.addEventListener('input', () => (tr.pause(), tr.seek(Number(scrub.value))))
  const enabled = may.work
  const shuttle = (way: 1 | -1) => (tr.shuttle(way), tr.seek(tr.time))
  /** What the next press does. speed: that way. */
  const faster = (way: string, speed: number) => (speed <= 0 ? way : speed < MAX_SPEED ? `${way} at ${2 * speed}x` : `${way}, ${MAX_SPEED}x is the fastest`)
  provide({
    play: { run: toggle, enabled, label: () => (tr.playing ? 'Pause' : 'Play'), takesKey: (e) => !(e.target as Element).closest?.('.error') }, // an error's own button takes Space
    'play-back': { run: () => shuttle(-1), enabled, label: () => faster('Play backward', -tr.speed) },
    stop: { run: () => (tr.pause(), tr.seek(tr.time)), enabled: () => tr.playing },
    'play-forward': { run: () => shuttle(1), enabled, label: () => faster('Play forward', tr.speed) },
    'previous-frame': { run: () => tr.step(-1), enabled },
    'next-frame': { run: () => tr.step(1), enabled },
  })
  return tr
}


// Set-up state (GLOSSARY): the film has no Scenes yet. The Library works; Scenes, Timeline, Export, Note and Pencil wait
// for the Agent. begun: what the user was asked first; without it the first screen of a new Project comes up. brief: what they
// told it since: a Project goes on at the second screen, for the way it was begun (#115, #119), until an Agent works on it.
/**
 * How the film will go (#118), from the plan the AI wrote, while the film is made. show: puts what is still to come on the Timeline and gives it back. What
 * this returns reads the plan again. renamed: the plan has other words for the clips.
 */
function wirePlan(run: RunOf, there: () => unknown[], show: (plan: Plan) => { n: number }[], renamed = () => {}) {
  let shown = ''
  let asked = 0
  const tell = (plan: Plan) => {
    const now = JSON.stringify([plan, there(), run.making()])
    if (now === shown) return
    shown = now
    const comes = show(plan)
    tellings.scenes(plan.length ? plan.map((s) => s.file ?? '') : there().filter((s) => typeof s === 'string'))
    run.progress(() => (comes.length ? `Clip ${comes[0].n} of ${plan.length} comes next` : ''))
  }
  const again = async () => {
    const turn = ++asked
    if (!run.making()) tell([]) // at once: only the names wait for the file
    const read = readPlan(await fetch(projectUrl(PLAN), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null))
    if (turn !== asked) return // a newer one tells it: the user may have closed the film while this one read
    if (nameClips(read)) renamed()
    if (run.making()) tell(read)
  }
  void again()
  return again
}

function showSetUp(dir: string, run: RunOf, live: ReturnType<typeof wireLive>, begun?: Start, brief?: Brief | null) {
  const code = wireCode(projectUrl)
  live.pen(code) // the first Scene is seen being written too, and its Parts
  const first = wireFirst(30, code.caret)
  const unsaved = wireUnsaved(first.board)
  live.unsaved(unsaved)
  first.onLaid(unsaved.laid)
  sounds.use(new AudioContext()) // what is set down there is heard as in the editor
  void sounds.ready()
  addEventListener('pagehide', () => sessionStorage.setItem(FIRST_CLIPS, JSON.stringify([...unsaved.things().values()])))
  showName(begun?.name ?? folderName(dir), ' · set up')
  stage.insertAdjacentHTML(
    'beforeend',
    '<div class="set-up"><h2 tabindex="-1">Drop your files in.<br><b>Your AI builds the rest.</b></h2><p>Put pictures, PDFs and audio in the folder. Then click &ldquo;Connect my AI program&rdquo; and paste into that program what it copied.</p></div>',
  )
  // Once KapeCut runs the user's AI: that instead. How it goes stands under it (agent/run-ui.ts).
  const showRun = () => {
    if (!run.view()) return
    stage.querySelector('.set-up h2')!.textContent = run.working() ? 'Making your film.' : 'No film yet.'
    stage.querySelector('.set-up p')!.textContent = run.working() ? 'The first part shows here in a few minutes. You can do something else meanwhile.' : 'What you wrote is still there.'
    $('scenes-waiting').textContent = 'Each part of your film shows here once it is made.'
    $('tl-waiting').textContent = 'The Timeline fills with the first part of your film.'
  }
  for (const id of ['scenes-waiting', 'timeline', 'tl-waiting', 'note-tools']) $(id).hidden = false
  for (const id of ['tl-body', 'zoom']) $(id).hidden = true
  for (const id of ['note', 'pen']) ($(id) as HTMLButtonElement).disabled = true
  const files = wireFiles({ dir, scenes: () => [], audio: () => [], place: () => {}, put: (list) => run.working() ? say('Your AI is at work on this film. Press Stop first') : void putting.own(list) })
  const putting = wirePutIn({ cut: () => ({ index: 0, time: 0 }), say: teller(), done: () => reopen() })
  const showPlan = wirePlan(run, () => [], (plan) => {
    const list = toCome(plan, [], 0)
    const there = first.toCome(list)
    showFirst($('to-come-first'), there ? [] : list)
    $('tl-waiting').hidden = there || !!list.length
    return list
  })
  onSaved('film', ({ file, what, by }) => {
    if (what === 'project') {
      if (by === 'ai') sessionStorage.setItem(FIRST_SCENE, dir)
      return reopen()
    }
    if (what === 'plan') void showPlan()
    void files.refresh(file)
  })
  const chosen = stage.querySelector('.set-up')!.appendChild(Object.assign(document.createElement('p'), { className: 'chosen', hidden: true }))
  // The style screen comes next, unless the Project has its Style; what it picks shows under the Stage's text.
  const styleLine = stage.querySelector('.set-up')!.appendChild(Object.assign(document.createElement('p'), { className: 'eyebrow', hidden: true }))
  const styled = (style: Style | null) => {
    styleLine.hidden = !style
    styleLine.textContent = style ? `Look: ${style.name ?? 'your own'}` : ''
    void files.refresh()
  }
  const templates = wireTemplatesTab({ scenes: () => [], redraw: () => {}, changed: styled })
  let way = brief?.way ?? (begun ? 'scratch' : null)
  const wall = wireStyleScreen((style) => {
    styled(style)
    void templates.refresh()
    if (way === 'scratch' && !run.view()) void follows.open('scratch', true) // the look is one of the things said there
  }, () => ((way = 'follow'), follows.open('follow')))
  // By hand (ADR 0031): the same empty editor, with the two ways to begin side by side: say it, or put clips in.
  const addFiles = Object.assign(document.createElement('button'), { className: 'primary', innerHTML: icon('add') + 'Add files' })
  const sayIt = Object.assign(document.createElement('button'), { className: 'primary', textContent: 'Make my film' })
  sayIt.addEventListener('click', () => ((way = 'scratch'), setOurs(true), showWay(), void follows.open('scratch')))
  const card = (title: string, text: string, button: HTMLElement) => {
    const el = Object.assign(document.createElement('section'), { className: 'begin-card' })
    el.append(Object.assign(document.createElement('h3'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: text }), button)
    return el
  }
  const begins = Object.assign(document.createElement('div'), { className: 'begin', hidden: true })
  begins.append(card('Say it', 'Write what it is about. Your AI makes the film, and you change what you like.', sayIt), card('Your own clips', 'Drop clips and photos here, or add them. Then cut, move and write on them.', addFiles))
  addFiles.addEventListener('click', () => void kapecut.footage.pick('footage').then((picked) => picked && putting.disk(picked), (e) => say(errorText(e))))
  for (const place of [stage, $('timeline')]) {
    const mine = (e: DragEvent) => way === 'hand' && !run.working() && !!e.dataTransfer?.types.some((t) => t === OWN_FILES_TYPE || t === 'Files')
    place.addEventListener('dragover', (e) => mine(e) && (e.preventDefault(), $('timeline').classList.add('dropping')))
    place.addEventListener('dragleave', (e) => place.contains(e.relatedTarget as Node | null) || $('timeline').classList.remove('dropping'))
    place.addEventListener('drop', (e) => {
      $('timeline').classList.remove('dropping')
      const [own, dropped] = [e.dataTransfer?.getData(OWN_FILES_TYPE), [...(e.dataTransfer?.files ?? [])]]
      if (!mine(e) || (!own && !dropped.length)) return
      e.preventDefault()
      e.stopPropagation() // the window would only copy them in
      void (own ? putting.own(JSON.parse(own)) : putting.disk(dropped))
    })
  }
  stage.querySelector('.set-up')!.append(begins)
  const showWay = () => {
    begins.hidden = way !== 'hand' || run.working()
    const text = stage.querySelector<HTMLElement>('.set-up p')!
    text.hidden = !begins.hidden
    if (begins.hidden) return
    stage.querySelector('.set-up h2')!.textContent = 'What film do you want to make?'
    $('scenes-waiting').textContent = 'Each clip and photo you put in shows here.'
    $('tl-waiting').replaceChildren(...['Words you put over the film', 'Clips and photos, one after another: drop them here', 'Music and sounds'].map((text) => Object.assign(document.createElement('span'), { textContent: text })))
  }
  let last = FIRST // the answers on the first screen
  const showChosen = (start: Start) => {
    last = asChoice(start)
    projectState = 'started'
    setShape(start.size)
    const change = Object.assign(document.createElement('button'), { textContent: 'Change' })
    change.setAttribute('aria-label', 'Change where you post it and the size')
    change.addEventListener('click', () => asks.open(last))
    chosen.replaceChildren(saysOf(last), change)
    chosen.hidden = false
  }
  const asks = wireNewProject(async ({ platforms, shape }, picked) => {
    showChosen({ size: shapeOf(shape).size, platforms: [...platforms] })
    way = picked
    setOurs(picked !== 'agent')
    showWay()
    if (way === 'follow' || way === 'scratch') {
      await follows.open(way)
      return way === 'scratch' && wallAsked ? newFromTemplate() : undefined
    }
    await kapecut.brief.set({ way }).catch((e) => console.error('[kapecut] How the Project was begun could not be saved:', e))
    await kapecut.brands.begin().catch((e) => say(errorText(e)))
    ;(way === 'hand' ? addFiles : $('connect')).focus()
  })
  const toEditor = async () => styled(await kapecut.templates.style().catch(() => null))
  const started = () => (stage.querySelector<HTMLElement>('.set-up h2')!.focus(), toEditor())
  const studies = wireStudy({ back: () => follows.open('follow'), start: run.start, started })
  const follows = wireFollow({ back: () => asks.open(last), study: studies.begin, start: run.start, started, look: () => wall.open() })
  provide({ voice: { run: () => void follows.voice(), enabled: () => follows.showing() } })
  newFromTemplate = async () => {
    if (run.working()) return void sayInHeader('Your AI is at work on this film. Press Stop first')
    if (asks.showing()) await asks.start('scratch')
    if (asks.showing()) return // it says why not
    if (studies.working()) return void sayInHeader('KapeCut is studying your video. Press Stop first')
    if (follows.showing() || studies.showing()) way = 'scratch', follows.hide(), studies.hide()
    await wall.open()
  }
  run.onChange(() => (showRun(), showWay(), void showPlan(), filmBuild(run)))
  filmBuild(run)
  run.onByHand(async () => {
    way = 'hand'
    await kapecut.brief.set({ way }).catch((e) => console.error('[kapecut] How the Project goes on could not be saved:', e))
    await toEditor()
    showWay()
    addFiles.focus()
  })
  showRun()
  showWay()
  if (begun) {
    showChosen(begun)
    if (run.view() || way === 'agent' || way === 'hand') void toEditor() // they are past the questions
    else if (way !== 'follow') void follows.open('scratch')
    // A video that was studied, or half: there it goes on.
    else void studies.open().then((there) => void (there || follows.open('follow')))
    if (wallAsked) void newFromTemplate()
  }
  // A folder with a Style was begun in an older KapeCut: it goes on where it was.
  else void kapecut.templates.style().catch(() => null).then((style) => (style ? styled(style) : asks.open()))
  // A project.json written while the page read the folder sent its event before anyone listened: look once more.
  const before = JSON.stringify(begun)
  void readProject(dir).then((now) => now === SET_UP || !now || (before && 'begun' in now && JSON.stringify(now.begun) === before) || location.reload(), () => location.reload())
}

// Switching Projects reloads the page from main, so every open starts from a clean page. wall: it then shows the Templates.
const WALL = 'wall-asked'
const wallAsked = !!sessionStorage.getItem(WALL)
sessionStorage.removeItem(WALL)
async function switchProject(open: () => Promise<string | undefined>, wall = false, busy = 'Cancel the Export before opening another Project') {
  if (!may.work()) return void sayInHeader(busy)
  if (open !== kapecut.project.close && !getsReady.lets()) return
  sessionStorage[wall ? 'setItem' : 'removeItem'](WALL, '1')
  const problem = await open().catch(errorText)
  if (problem) sayInHeader(problem)
}
const chooseProject = () => switchProject(kapecut.project.choose)
const newProject = () => switchProject(kapecut.project.create)
// A video starts from a Template in a folder without Scenes: the open one, or one asked for, which then shows the wall by
// itself. showSetUp puts the wall here.
let newFromTemplate: () => unknown = () => switchProject(kapecut.project.choose, true)
window.addEventListener('dragover', (e) => e.preventDefault()) // without it a drop navigates the window to the file
// A drop anywhere: one folder opens as a Project, files are copied into the open one, a video with its voice (a message says what happened).
window.addEventListener('drop', async (e) => {
  e.preventDefault()
  const files = [...(e.dataTransfer?.files ?? [])]
  if (!files.length) return
  if (!checked) return void ($('setup-status').textContent = 'Install what is missing first, then drop it again')
  if (!getsReady.lets()) return
  const message = await kapecut.project.drop(files, may.work()).catch(errorText)
  if (message) say(message)
})

// Settings' list; File > Recent Projects draws its own from recentNow.
const recentButtons = (recent: string[]) =>
  recent.map((dir) => {
    const item = Object.assign(document.createElement('button'), { innerHTML: icon('history'), title: dir })
    item.append(folderName(dir))
    item.addEventListener('click', () => switchProject(() => kapecut.project.openRecent(dir)))
    return item
  })
let recentNow: string[] | undefined // the list as it is now, so Settings, if it starts later, draws no stale one
const showRecentLists = (recent: string[]) => {
  recentNow = recent
  menusChanged()
  showSettingsRecent(recentButtons(recent))
}
// The warning: the folder stays on disk, and an open Project stays open. Main checks dir is on the list.
const confirmRemove = $('remove-recent') as HTMLDialogElement
const [okRemove, cancelRemove] = ['remove-recent-ok', 'remove-recent-cancel'].map($) as HTMLButtonElement[]
let removing = ''
function askRemove(dir: string, name = folderName(dir)) {
  if (document.querySelector('dialog[open]')) return
  removing = dir
  $('remove-recent-text').textContent = `Remove ${name} from the list?`
  $('remove-recent-status').textContent = ''
  confirmRemove.showModal()
}
cancelRemove.addEventListener('click', () => confirmRemove.close())
okRemove.addEventListener('click', async () => {
  lockConfirm(confirmRemove, true)
  try {
    showRecentLists(await kapecut.project.removeRecent(removing))
    confirmRemove.close()
    await home.refresh()
  } catch (e) {
    $('remove-recent-status').textContent = errorText(e) // still open: Remove can be tried again
  } finally {
    lockConfirm(confirmRemove, false)
  }
})
// Nothing opens until the Setup window's checks pass (#89): Open folder, drops and recent Projects wait for it.
let checked = false
wireVideoTools()
wireCaptions()
wireWhatsNew(() => checked)
const ready = wireSetup().then(() => {
  checked = true
  const enabled = may.work
  const items = () => (recentNow ?? []).map((dir) => ({ arg: dir, label: folderName(dir) }))
  provide({
    'new-project': { run: newProject, enabled, refused: newProject },
    'new-from-template': { run: () => newFromTemplate(), enabled },
    'open-folder': { run: chooseProject, enabled, refused: chooseProject }, // switchProject says why not
    recent: { run: (dir) => switchProject(() => kapecut.project.openRecent(dir!)), enabled, items },
    'remove-recent': { run: (dir) => askRemove(dir!), items },
  })
})
const home = wireHome({ ready, create: newProject, choose: chooseProject, open: (dir) => switchProject(() => kapecut.project.openRecent(dir)), close: () => switchProject(kapecut.project.close, false, 'Cancel the Export before you leave the film'), remove: askRemove })
// Before the checks are done, so nobody looks at an empty editor first.
const opened = kapecut.project.state()
const getsReady = wireReady(opened.then(({ current }) => !current))
$('ready-again').addEventListener('click', () => (($('settings-panel') as HTMLDialogElement).close(), getsReady.again()))
void opened.then(async ({ current, opens }) => void (current || opens || (await home.show()))).catch((e) => console.error('[kapecut] Home could not be shown:', e))
const state = ready.then(() => kapecut.project.state())
void state.then(refreshSkills, () => {}) // not sooner: a film that opens with the app is open only once the checks have passed
// Settings works even when the Project state cannot be read: the encoder status matters most then.
const settingsNow = ready.then(() => kapecut.settings.get())
void Promise.all([state.catch(() => ({ recent: [] })), settingsNow]).then(([{ recent }, settings]) =>
  wireSettings(recentButtons(recentNow ?? recent), settings),
).catch((e) => console.error('[kapecut] Settings could not start:', e)) // it stays disabled; the console says why
// The Guide (#27) on its own, so a Settings failure never keeps it shut.
void Promise.all([settingsNow, getsReady.shut]).then(([s]) => wireGuide(s.guideSeen)).catch((e) => console.error('[kapecut] Guide could not start:', e))
state
  .then(async ({ current, recent, session, skill, opened }) => {
    recentNow ??= recent
    menusChanged()
    const project = await readProject(current).catch((e) => {
      showError(errorText(e), 'Project error')
      onSaved('film', ({ what }) => what === 'project' && reopen())
      // A fix saved while the page read it sent its event before anyone listened: read once more, reopen if it changed.
      void readProject(current).then(() => location.reload(), () => {})
    })
    // Something an Agent has to know of: more than which way in it was.
    // Read for each prompt: the switch in Settings counts from the next one
    const buildsLive = () => kapecut.settings.get().then((s) => !s.liveBuildOff, () => true)
    const told = () => kapecut.brief.get().then((b) => !!b && (b.way === 'follow' || !!b.notes.trim()), () => false)
    const kept = await settingsNow.catch(() => null)
    sounds.wire(kept)
    // Notes in front stay: the user reads or writes there, and the log's tab shows that something happens (panels.css)
    tellings.wire(() => {}) // before the Crew, whose cursor says the same
    const live = wireLive(opened, !kept?.cursorsOff)
    if (current) {
      home.offer()
      void wireAgentStatus(opened) // shows Connect once it knows which face it has
      projectState = project === SET_UP ? 'set-up' : !project ? 'error' : 'begun' in project ? 'started' : 'ready'
      // The Style is read at the click: the user or the Agent may have changed its folder. Unreadable, the rest still copies.
      const connect = async () => copyPrompt(connectPrompt({ project: current, session, skill, state: projectState, style: await kapecut.templates.style().catch(() => null), told: await told(), live: await buildsLive() }))
      $('connect').addEventListener('click', connect)
      provide({ connect: { run: connect, label: () => (isConnected() ? 'AI program connected, copy again' : 'Connect my AI program') } })
    }
    if (project) $('main').classList.add('open') // the panels around the Stage
    // Begun on KapeCut's own screens; one the user makes with an Agent of their own keeps the prompts to copy.
    const way = current ? await kapecut.brief.get().then((b) => b?.way, () => undefined) : undefined
    // A folder without Scenes is asked how to begin, unless it has a Style: that one was begun with an Agent in an older KapeCut.
    setOurs(!current || (way ? way !== 'agent' : project === SET_UP ? !(await kapecut.templates.style().catch(() => null)) : !!project && 'begun' in project))
    const run = wireRun({ prompt: async () => filmPrompt({ project: current!, skill, live: await buildsLive() }), film: () => projectState === 'ready' || (!!current && projectState === 'error'), broken: () => projectState === 'error' }) // a broken one is there too
    askAi = run.ask
    if (projectState === 'ready') provide({ voice: { run: async () => { if (await pickVoice(true)) await run.ask(SPEAK) } } })
    if (current) await run.ready.catch((e) => console.error('[kapecut] What your AI did could not be read:', e))
    if (current && project) wireReference(async ({ kind }) => copyPrompt(referencePrompt({ project: current, session, skill, kind, style: await kapecut.templates.style().catch(() => null), told: await told(), live: await buildsLive() })))
    // The editor, which answers main for the AI, is not there for a broken film: say so at once, or the AI is kept waiting for minutes. Once it can be read the page reloads, and that one answers.
    if (project === undefined)
      kapecut.agent.onFilm(async (ask) => {
        const why = await readProject(current).then(() => null, errorText)
        if (why === null) return new Promise<never>(() => {})
        return ask.kind === 'list' ? [] : [{ file: 'project.json', total: null, frames: 0, faults: [{ kind: 'broken', scene: 'project.json', why }], notes: [], jumps: [], picture: null }]
      })
    if (project === undefined) void readProject(current).catch((e) => showError(errorText(e), 'Project error', projectFix(errorText(e)))) // now that it is known who mends it
    if (project === SET_UP) return showSetUp(current!, run, live)
    if (project && 'begun' in project) return showSetUp(current!, run, live, project.begun, await kapecut.brief.get().catch(() => null))
    if (project) setFilmBrand(await kapecut.project.brand().catch(() => null)) // before any page asks for its fonts
    if (project) return openProject(current!, project, { session, skill }, live, run).catch((e) => showError(errorText(e), 'Project error'))
    if (project === null) {
      if (await home.show().catch(() => false)) return
      showError('Start a new video. Open a Project folder, or drop one on the window, to go on with one you have.', 'No Project')
      const fresh = Object.assign(document.createElement('button'), { className: 'primary', innerHTML: icon('add') + 'New project' })
      fresh.addEventListener('click', newProject)
      const open = Object.assign(document.createElement('button'), { className: 'primary other', innerHTML: icon('folder-open') + 'Open folder' })
      open.addEventListener('click', chooseProject)
      const warning = Object.assign(document.createElement('p'), { className: 'model-warning', textContent: $('connect-warning').textContent }) // its one copy, in index.html
      stage.querySelector('.error')!.append(fresh, open, warning)
    }
  })
  .catch((e) => showError(errorText(e), 'Project error'))
