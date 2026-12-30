import { NO_SCENES, parseProject, parseStart, projectUrl, scaleSize, type Audio, type Project, type SceneEntry, type Size, type Start } from './viewer/project'
import { filmBeats, type Beat } from './viewer/events'
import { filmParts, fullColour, partsOn, type FilmPart, type Part } from './viewer/parts'
import { createEdits, editKey, merge, valuesAt, type EditChanges, type Edits, type SceneEdits } from './viewer/edits'
import { askedOutside, openScene, ownValues, partTimes, sceneBeats, sceneParts, setEdits, type SceneWindow } from './viewer/scene'
import { createTransport, MAX_SPEED } from './viewer/transport'
import { frameAt } from './viewer/project-time'
import { createSmooth } from './viewer/smooth'
import { createAhead } from './viewer/ahead'
import type { AheadAsk } from './viewer/ahead-job'
import { smallCopy } from './viewer/small'
import type { Frames } from './timeline/range'
import { createMixer, joinSteps, type Mix } from './viewer/joins'
import { sceneLayout, type SceneState } from './viewer/scene-layout'
import { fileOf, stripOf } from './viewer/strips'
import { createAudio, loadLanes, secondsOf, type Lane, type PlacedLane } from './viewer/audio'
import { asVoice, decodePart, fillVoices } from './viewer/voices'
import { isVoiceOf, placedSounds } from './viewer/sounds'
import { canEncodeVideo, exportVideo } from './export/export-video'
import { DEFAULT_RESOLUTION, exportResolutions, type ExportResolution } from './export/resolution'
import { wireNotes } from './notes/notes-ui'
import { wireFiles } from './files/files-ui'
import { fileKind } from './files/kind'
import { kapecut, type Editable, type ExportSound } from './bridge'
import { $, errorText, lockConfirm, toast } from './dom'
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
import { wireGuide } from './guide/guide-ui'
import { fillIcons, icon } from './icons'
import { wireSetup } from './setup/setup-ui'
import { ffmpegDetail } from './setup/setup'
import { captionParts, readWords, WORDS, type CaptionPart, type Words } from './captions/captions'
import { wireCaptions } from './captions/captions-ui'
import { toolsWait, waitTools, wireVideoTools } from './video-tools/video-tools-ui'
import { wireFootage } from './footage/footage-ui'
import { nearest, openVideo } from './video/kc-video'
import { menusChanged, provide } from './menus/commands'
import { wireMenus } from './menus/menus-ui'
import { askName } from './menus/rename-project'
import { inTurn } from './menus/turn'
import { wireUndo } from './menus/undo-ui'
import { wireScenes } from './scenes/scenes-ui'
import { wireHandLost } from './timeline/hand-lost-ui'
import { wirePartEdits } from './timeline/part-edits'
import { pointTimes } from './timeline/point-edits'
import { wireSelect } from './timeline/select-ui'
import { wireTimeline } from './timeline/timeline-ui'
import { wireCode } from './code/code-ui'
import { wireCrew } from './crew/crew-ui'
import { sounds } from './crew/sound-ui'
import { wireLive } from './crew/live-ui'
import { wireStyleScreen } from './style/style-screen'
import { wireSaveTemplate } from './style/save-template'
import { wireTemplatesTab } from './style/templates-tab'
import { wireReference } from './style/reference-ui'
import { wireTabs } from './panels/tabs'
import { asChoice, FIRST, saysOf, shapeOf } from './new-project/choice'
import type { Brief } from './new-project/brief'
import { wireFollow } from './new-project/follow-ui'
import { wireNewProject } from './new-project/new-project-ui'
import { wireStudy } from './new-project/study-ui'
import { wireNow } from './now/now-ui'
import { goesPast } from './stage/spill'
import { wireStageEdit } from './stage/stage-edit'
import { wireShow, type Before } from './crew/show-ui'
import { wireUnsaved } from './crew/unsaved-ui'
import type { Thing } from './crew/show'
import { momentFor } from './crew/tour'
import { wireHistory } from './replay/history'
import { wireReplay } from './replay/replay-ui'
import { filmNow } from './replay/story'
import type { Style } from './style/template'
import { wireZone } from './zone/zone-ui'

fillIcons()
wireMenus()
wireCrew()
const panels = wireTabs()
// What a drop or File > Add files says is in the Library, which the Templates tab may be over.
new MutationObserver(() => $('files-status').textContent && panels.show('files')).observe($('files-status'), { childList: true })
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
const PROJECT_TMP = /^(project|edits)\.json\..*\.tmp$/ // temp files of a write of either, before its rename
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
const reopenOn = (file: string) => file === 'project.json' && (reopens || ((reopens = true), location.replace(location.href)), true)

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

function showName(name: string, detail = '') {
  document.title = `${name} - KapeCut`
  $('project').replaceChildren(name, Object.assign(document.createElement('span'), { textContent: detail })) // the detail dimmed
}

// A Scene's page, one however many Strips it has. total: unknown until it first opens. drawError: its renderAt threw, kept
// until a draw passes (error: it failed to open). thumbs: its pictures by Scene time, '' for one that could not be taken. last: one of them, shown until
// a new one is there. given: the hand edits they
// were taken with. drawn: the Scene time its canvas shows, and the edits it is drawn with; undefined when that is not known. asked: which draw was the last. v: another number each time its page is opened.
type Slot = { file: string; frame: HTMLIFrameElement; total?: number; error?: string; drawError?: string; thumbs?: Map<number, string>; last?: string; given?: string; drawn?: { at: number; given: string }; asked?: object; v: number; parts?: Part[]; beats?: Beat[]; skipped?: string[] }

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
  let laid = project.scenes // the Strips the page has laid out: project.scenes, but for the moment between an edit of them and its sync()
  let projectError: string | undefined // project.json broke after opening; the last good Scene order keeps playing
  // shortcut: every Scene page stays loaded, so the next one is always preloaded; keep only current + next if long Projects use too much memory.
  const slots = new Map<string, Slot>()
  let layout = sceneLayout([], project.fps)
  let film: FilmPart[] = [] // every Part in Project time, new after each reload
  let shown: Slot | undefined // the Scene page on screen
  let begun = false // the film opened: from here somebody is at work, and a picture may not hold up the cursors
  let same = false // the next draw is the one a reload ends with
  let peeking: { scene: number; file: string; sceneTime: number } | null = null // what a trim's drag has the Stage show instead
  const lengths = new Map<string, number>() // of every Scene that opened, also once it left the film
  let drawing: Promise<unknown> = Promise.resolve() // the last draw, done or not
  let alone: Promise<unknown> = Promise.resolve() // the last one of a single Scene
  let draws = 0 // bumped per draw, so a slow async draw never shows its page over a later one
  let opens = 0
  const win = (slot: Slot) => slot.frame.contentWindow as unknown as SceneWindow
  // The values the user changed by hand (ADR 0015). A Scene asks for its own as it opens; its page here or in an Export.
  const handEdits = createEdits()
  // What was heard in the clips and voice recordings (#120), which the Scenes get as Parts of their own.
  let words: Words = {}
  const captionsOf = (file: string): CaptionPart[] => captionParts({ file, audio: project.audio, words, size: project.size, platforms: project.platforms ?? [], captions: project.captions, strips: layout.strips() })
  const giveEdits = (href: string) => {
    const { pathname } = new URL(href)
    if (!pathname.startsWith('/project/')) return
    const file = decodeURIComponent(pathname.slice('/project/'.length))
    return { size: project.size, edits: handEdits.of(file), captions: captionsOf(file) }
  }
  /** Every draw of a Scene's page in the viewer goes through here, so a reload can tell a picture that is there already. */
  const draw = (slot: Slot, at: number): unknown => {
    slot.drawn = undefined
    const is = { at, given: givenNow(slot) }
    const mine = (slot.asked = {})
    const later = win(slot).renderAt?.(at)
    if (!later) slot.drawn = is
    else void Promise.resolve(later).then(() => slot.asked === mine && (slot.drawn = is), () => {}) // unless it was asked for something else meanwhile
    return later
  }
  /** Hands an open Scene its edits as they are now, and reads its Parts again. */
  const applyEdits = (slot: Slot) => {
    if (slot.error || slot.total === undefined) return
    slot.skipped = setEdits(win(slot), handEdits.of(slot.file), captionsOf(slot.file))
    const [edits, own] = [handEdits.of(slot.file), ownValues(win(slot))]
    const isEdited = (id: string) => Object.hasOwn(edits, id) && Object.hasOwn(own, id) && Object.keys(edits[id]).some((name) => name in own[id])
    slot.parts = sceneParts(win(slot), slot.total, project.size).map((p) => {
      if (!p.id || !isEdited(p.id)) return p
      const moves = pointTimes(merge(own[p.id], edits[p.id], { total: slot.total!, size: project.size }))
      return { ...p, edited: true as const, ...(moves.length && { moves }) }
    })
  }
  const givenNow = (slot: Slot) => JSON.stringify([handEdits.of(slot.file), captionsOf(slot.file)])
  /** Shows the hand edits as they are now everywhere, on the Frame on screen: the Stage, the clips and what follows the Parts. */
  const showEdits = () => {
    carried.redrawn() // with the user's own values
    for (const slot of slots.values()) applyEdits(slot)
    if (tr.reloading) return // it ends with all of this
    setFilm()
    tl.parts(film)
    void Promise.resolve(render(tr.time)).catch(() => {}) // the Stage says what a Scene threw
  }
  /** A Part's values with these edits of its Scene, points and all. */
  const givenOf = (slot: Slot | undefined, id: string, edits: SceneEdits) => {
    const own = slot?.total === undefined || slot.error ? undefined : ownValues(win(slot))[id]
    return own && merge(own, edits[id] ?? {}, { total: slot!.total!, size: project.size })
  }
  const setFilm = () => {
    film = filmParts(layout, (file) => slots.get(file)!.parts ?? [], project.fps)
    around.set(film)
    zone.draw()
    stageEdit.draw()
    lookPast()
  }
  /** Shows values that are not saved yet, over the saved ones, on the Frame on screen; null takes them off. False during an Export, which has what is saved. */
  const preview = (next: Edits | null) => {
    if (next && (exporting || exportQueued)) return false
    handEdits.preview(next)
    showEdits()
    if (!next && [...slots.values()].some((s) => s.given !== undefined && s.given !== givenNow(s))) void queueSave('edits.json') // a picture was taken mid-drag
    return true
  }
  Object.assign(window, { kapecutVideo: (url: string) => openVideo(url, nearest(project.fps)) }) // what a Scene's /kc-video.js calls (ADR 0007, 0017)
  Object.assign(window, { kapecutEdits: Object.assign(giveEdits, { preview }) })
  // The way in for every edit of a Part (#102): shown at once, then written into edits.json by main, which gives it to Undo by
  // its name. The file is read again after the last write, as main may have refused one. hold: as in saveEdit.
  let [handWrites, handMade] = [0, 0]
  let handSaid = '' // why one was not made; the next that is made clears it
  const sayHand = (text: string) => files.say((handSaid = text))
  const saveHandEdit = async (name: string, given: EditChanges, hold?: string) => {
    if (projectError) return preview(null), sayHand(brokenSays('try again'))
    live.hand()
    // A value that is the Scene's own again is no change by hand.
    const changes = Object.fromEntries(Object.entries(given).map(([file, parts]) => {
      const slot = [...slots.values()].find((s) => editKey(s.file) === file)
      const own = slot ? ownValues(win(slot)) : {}
      return [file, Object.fromEntries(Object.entries(parts).map(([id, values]) => [id, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === own[id]?.[k as keyof typeof values] ? null : v]))]))]
    })) as EditChanges
    handEdits.change(changes)
    showEdits()
    handMade++
    handWrites++
    try {
      await kapecut.project.editParts({ name, changes, hold })
      if (handSaid && $('files-status').textContent === handSaid) sayHand('')
    } catch (e) {
      sayHand(errorText(e))
    } finally {
      if (!--handWrites) void queueSave('edits.json')
    }
  }
  /** The captions may be others now: the words, the voices, where the film is posted or how they look changed. */
  const showCaptions = async () => {
    showEdits()
    for (const slot of slots.values()) if (slot.given !== undefined && slot.given !== givenNow(slot)) return void queueSave('edits.json') // takes the small pictures again
  }
  const readWordsFile = async () => {
    const res = await fetch(`/project/${WORDS}`, { cache: 'no-store' }).catch(() => null)
    words = res?.ok ? readWords(await res.text()) : {}
  }
  kapecut.captions.onHeard(() => void readWordsFile().then(showCaptions))
  let editsBroken: string[] = []
  const readEditsFile = async () => {
    const made = handMade
    const res = await fetch('/project/edits.json', { cache: 'no-store' })
    const text = res.ok ? await res.text() : ''
    if (handWrites || made !== handMade) return // older than what the page has, asked after the last wait; it is read again after the last write
    editsBroken = res.ok || res.status === 404 ? handEdits.read(text) : ['edits.json could not be read. Save it again'] // the last good ones stay
  }
  // Said in the Library's line, and only when it is news: every reload comes by here.
  let editsSaid = ''
  const sayEdits = () => {
    // A corrected caption waits without a word while the captions are off, or its words are cut away.
    const lost = handEdits.left([...slots.values()].map((s) => ({ file: s.file, ids: s.error ? undefined : (s.parts ?? []).flatMap((p) => p.id ?? []) }))).filter((l) => !l.startsWith('"says-'))
    const skipped = [...slots.values()].flatMap((s) => (s.skipped ?? []).map((line) => `${s.file}: ${line}`))
    const all = [...editsBroken, ...(skipped.length ? [`Some of your changes were skipped. ${skipped.join('. ')}`] : []), ...(lost.length ? [`Kept, but their Part is gone: ${lost.join(', ')}`] : [])]
    const line = all.join('. ').slice(0, 600)
    if (line === editsSaid) return
    if (line || $('files-status').textContent === editsSaid) files.say(line)
    editsSaid = line
  }
  // The Scene's output canvas (ADR 0001), as the DOM element, so it can be drawn from. null when the page has none.
  const canvasOf = (slot: Slot) => win(slot).document.getElementById('c') as unknown as HTMLCanvasElement | null
  const slotAt = (t: number) => {
    const at = layout.locate(t)
    return { ...at, slot: slots.get(at.file)! }
  }
  // The slots are the adapter: they feed each Scene's length or error into the layout, once per Strip.
  const statesOf = (scenes: SceneEntry[]): SceneState[] => scenes.map((entry) => ({ ...stripOf(entry), total: slots.get(fileOf(entry))?.total, error: slots.get(fileOf(entry))?.error }))
  const states = () => statesOf(laid)
  const retime = () => (layout = sceneLayout(states(), project.fps))
  const pages = () => [...new Set(laid.map(fileOf))]
  const lastSeen = new Map<string, string>() // the picture of a page that left the film, for the Scenes grid
  const thumbOf = (i: number) => {
    const slot = slots.get(fileOf(laid[i]))
    return slot?.error ? undefined : (slot?.thumbs?.get(layout.middle(i)) ?? slot?.last)
  }
  // The picture of a join, over the pages while it plays (#107). mixing: the one being drawn, and since when; next: the time asked for meanwhile, the newest.
  const mixer = createMixer()
  const joined = $('stage-join') as HTMLCanvasElement
  Object.assign(joined, { width: project.size.w, height: project.size.h })
  let mixing: { since: number } | undefined
  const MIX_LIMIT = 15_000 // ms, as for a Scene to open: one that never answers must not keep the Stage
  /** What is being drawn is of no use any more: its pages are replaced, or it never ends. */
  const dropMix = () => {
    mixing = next = undefined
    alone = Promise.resolve()
  }
  let next: number | undefined
  const smooth = createSmooth(project.fps, (a, b) => files.say(`${a === b ? `${a} drawn twice` : `${a} and ${b} drawn`} at once is more than this computer can do in time, so their join is not smooth here. The Export has every Frame of it`))
  const show = (slot: Slot) => {
    joined.hidden = true
    soft = undefined
    shown?.frame.classList.remove('current')
    slot.frame.classList.add('current')
    shown = slot
  }

  /** Matches the Scene pages to project.json: drops removed Scenes, adds new ones. Returns the new ones. */
  const sync = () => {
    laid = project.scenes
    for (const [file, slot] of slots) {
      if (pages().includes(file)) continue
      const thumb = [...(slot.thumbs?.values() ?? [])].find(Boolean)
      if (thumb) lastSeen.set(file, thumb)
      slot.frame.remove()
      slots.delete(file)
    }
    if (shown && !slots.has(shown.file)) shown = undefined
    const fresh = pages()
      .filter((f) => !slots.has(f))
      .map((file) => {
        const frame = Object.assign(document.createElement('iframe'), { width: String(project.size.w), height: String(project.size.h) })
        frame.dataset.scene = file
        stage.prepend(frame) // under the error overlay
        fit(project.size, frame)
        const slot: Slot = { file, frame, v: ++opens }
        slots.set(file, slot)
        return slot
      })
    retime()
    return fresh
  }

  // (Re)loads one Scene page and draws Scene time t. ?v= makes each save a fresh fetch. A failure stays with that Scene.
  const load = async (slot: Slot, t: number) => {
    try {
      const src = projectUrl(slot.file)
      const head = await fetch(src, { method: 'HEAD' })
      if (!head.ok) throw new Error(`Scene file ${slot.file} ${head.status === 404 ? 'not found in the Project' : 'could not be read'}`)
      const loaded = new Promise((r) => slot.frame.addEventListener('load', r, { once: true }))
      slot.drawn = slot.asked = undefined
      slot.v = ++opens // what was drawn of it before is old from here
      const given = givenNow(slot) // it asks for them as it opens
      slot.frame.src = `${src}?v=${Date.now()}`
      await loaded
      // The canvas is the Scene's output (ADR 0001): show it alone at 0,0, as Export does, whatever the page's own CSS.
      slot.frame.contentDocument?.head.insertAdjacentHTML(
        'beforeend',
        '<style>html,body{margin:0!important;overflow:hidden!important}#c{display:block}</style>',
      )
      const w = win(slot)
      const total = (slot.total = (await openScene(w, project.size, t)).total)
      if (!slot.asked) slot.drawn = { at: Math.min(t, total), given }
      lengths.set(slot.file, total)
      slot.beats = sceneBeats(w, total)
      slot.error = slot.drawError = slot.thumbs = undefined
      applyEdits(slot) // again: a drag may have gone on while it opened
    } catch (e) {
      slot.error = `${slot.file}: ${errorText(e)}`
      slot.thumbs = slot.parts = slot.beats = slot.skipped = undefined // no picture, Parts or beats the Scene no longer draws
    }
  }

  /** Small pictures of an open Scene at these times, '' for one that could not be taken. The page is left on the last of them: by then all are
   *  taken, and what they resolve to is still being made. */
  const smallAt = async (slot: Slot, times: readonly number[]) => {
    const taken: Promise<string>[] = []
    for (const at of times) {
      try {
        await draw(slot, at)
        const canvas = canvasOf(slot)
        taken.push(canvas ? smallCopy(canvas) : Promise.resolve(''))
      } catch {
        taken.push(Promise.resolve(''))
      }
    }
    return taken.map((picture) => picture.catch(() => ''))
  }
  /** Once the graphics card has drawn what this Scene's canvas was given: its script is done long before. A second at most. */
  const there = async (slot: Slot) => {
    const canvas = canvasOf(slot)
    if (canvas) await Promise.race([smallCopy(canvas), new Promise((r) => setTimeout(r, 1000))])
  }
  /** The same from a page of its own, as small as they are: a Scene can take the graphics card half a second for one at full size, which stops the
   *  cursors too. One at a time. null: this Scene cannot be opened small, or its picture says nothing (it threw). */
  const SMALL_LATE = 15_000 // ms
  const SMALL = 384 // px, the longest side: twice what is kept, so its edges stay smooth
  let smallOnes: Promise<unknown> = Promise.resolve()
  const smallApart = (slot: Slot, times: readonly number[], wanted: () => boolean): Promise<string[] | null> => {
    const taken = smallOnes.then(async () => {
      if (!wanted()) return null
      const scale = SMALL / Math.max(project.size.w, project.size.h)
      const { w, h } = scaleSize(project.size, scale)
      const frame = Object.assign(document.createElement('iframe'), { className: 'export', width: String(w), height: String(h) })
      try {
        await there(slot) // a page that asks for a canvas while the card is busy waits for it, and the whole editor with it
        document.body.append(frame)
        const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }))
        frame.src = `${projectUrl(slot.file)}?scale=${scale}&v=${Date.now()}`
        await loaded
        const page = frame.contentWindow as unknown as SceneWindow
        const canvas = () => page.document.getElementById('c') as unknown as HTMLCanvasElement
        const take = async () => {
          await openScene(page, project.size, times[0], scale)
          const taken = [smallCopy(canvas())]
          for (const at of times.slice(1)) taken.push((await page.renderAt!(at), smallCopy(canvas())))
          return Promise.all(taken)
        }
        const made = await Promise.race([take(), new Promise<null>((r) => setTimeout(r, SMALL_LATE, null))]) // the next ones wait for this
        return made?.every(Boolean) ? made : null
      } catch {
        return null
      } finally {
        frame.remove()
      }
    })
    smallOnes = taken
    return taken
  }
  /** Pictures that came in go where they are shown. During a reload that is done at its end. */
  const showThumbs = () => {
    if (tr.reloading) return
    const all = laid.map((_, i) => thumbOf(i))
    tl.thumbs(all)
    scenes.thumbs(all)
  }
  const FIRST_LATE = 2000 // ms
  // Has the pictures taken that a Scene's Strips have not got yet. Once the film is open nothing waits for them: until they are there the last one shows.
  const takeThumbs = async (slot: Slot, t: number) => {
    if (slot.error || slot.total === undefined) return
    const had = slot.thumbs
    slot.thumbs = new Map(laid.flatMap((entry, i) => (fileOf(entry) === slot.file ? [[layout.middle(i), had?.get(layout.middle(i))] as [number, string]] : [])))
    const missing = [...slot.thumbs.keys()].filter((at) => slot.thumbs!.get(at) === undefined)
    if (!missing.length) return
    slot.given = givenNow(slot)
    const { thumbs } = slot
    const wanted = () => slot.thumbs === thumbs // else the Scene was saved again, and others are on their way
    const put = (made: string[]) => {
      if (!wanted()) return
      missing.forEach((at, i) => thumbs.set(at, made[i]))
      slot.last = made.find(Boolean)
      showThumbs()
    }
    // A Strip's thumbnail is the middle of what it shows, drawn by the Scene itself, then back to the Frame on screen. With
    // a sync renderAt all of it runs before the next paint (awaits are microtasks), so no flash and a WebGL buffer is still there.
    // shortcut: an async renderAt can flash the middle Frame on screen; capture off screen if a real Scene shows it.
    // A failed capture (tainted canvas) costs only the thumbnail: the Scene itself plays and exports.
    const here = async (t: number) => {
      const taken = await smallAt(slot, missing)
      try {
        const now = slotAt(t)
        if (now.slot === slot) await draw(slot, now.sceneTime) // one that is not on screen is drawn again before it shows
      } catch {} // the next draw says so, on the Stage
      await Promise.race([Promise.all(taken).then(put), new Promise((r) => setTimeout(r, FIRST_LATE))]) // a film opens with its pictures, unless they take long
    }
    if (!begun) return here(t)
    void smallApart(slot, missing, wanted).then((apart) => {
      if (apart) return put(apart)
      // In turn with the reloads and an Export, as it draws in the Scene's own page.
      queue = queue.catch(() => {}).then(async () => {
        await drawing
        if (wanted() && !slot.error && !exporting && !replay.covers()) await here(tr.time)
      })
    })
  }

  const showSceneError = (scene: string, error: string) =>
    showError(error, 'Scene error', { plain: `“${titleOf(scene)}” does not play.`, ask: brokenAsk(scene, error), prompt: sceneFixPrompt({ project: dir, ...paths, scene, error }) })
  /** Draws the two moments of a join as one picture, one at a time: a time asked for meanwhile is drawn once this one is done. */
  const drawMix = async (mix: Mix, t: number, me: number, scene: Slot): Promise<unknown> => {
    let on = scene
    let at = 0
    const mine = (mixing = { since: performance.now() })
    const going = () => {
      if (mixing !== mine) throw new Error('dropped')
    }
    try {
      await alone // an async Scene may still draw what it was asked for before
      const picture = await mixer(mix, (file) => {
        going()
        on = slots.get(file)!
        const [slot, canvas] = [on, canvasOf(on)]
        if (!canvas) throw new Error(`${file} has no canvas`)
        return { canvas, renderAt: async (time) => (await draw(slot, (at = time)), going()) }
      })
      mixing = undefined
      // One that is late still shows while the next is on its way, or a slow Scene would show nothing of its join.
      if ((me === draws || next !== undefined) && scene.frame.isConnected && !exporting) {
        joined.getContext('2d')!.drawImage(picture, 0, 0)
        soft = undefined
        if (scene.drawError ?? slots.get(mix.out.file)?.drawError ?? slots.get(mix.in.file)?.drawError) {
          for (const { file } of [mix.out, mix.in]) if (slots.has(file)) slots.get(file)!.drawError = undefined
          if (!projectError) stage.querySelector('.error')?.remove()
        }
        if (shown !== scene) show(scene)
        joined.hidden = false
        if (tr.sounds && !ahead.draws(mix.out.file) && !ahead.draws(mix.in.file)) smooth.drew(frameAt(t, project.fps), mix)
        else smooth.left()
      }
    } catch (e) {
      if (mixing !== mine) return
      mixing = undefined
      if (me === draws && next === undefined && on.frame.isConnected) {
        on.drawError = `${on.file}: renderAt(${at.toFixed(2)}) failed: ${errorText(askedOutside(win(on)) ?? e)}`
        if (!projectError) showSceneError(on.file, on.drawError)
        show(scene)
        throw new SceneThrew()
      }
    }
    const later = next
    next = undefined
    if (later !== undefined) return render(later)
  }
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
    film: () => layout,
    frames: () => layout.frames,
    moments: (f) => {
      const t = f / project.fps
      const mix = layout.mixAt(t)
      if (mix) return joinSteps(mix.join, mix.p).map(({ side }) => ({ scene: layout.locate(t).scene, file: mix[side].file, at: mix[side].sceneTime }))
      const { scene, file, sceneTime } = layout.locate(t)
      return file === undefined ? [] : [{ scene, file, at: sceneTime }]
    },
    state: (file) => {
      const slot = slots.get(file)
      if (!slot || slot.error || slot.total === undefined) return
      return { v: slot.v, given: JSON.stringify({ edits: handEdits.of(file), captions: captionsOf(file), ground: getComputedStyle(stage).backgroundColor }) }
    },
    now: () => {
      const loop = tl.range.loop()
      return { frame: replay.covers() ? 0 : tr.frame, speed: tr.speed, loop: loop && { from: frameAt(loop.start, project.fps), to: frameAt(loop.end, project.fps) } }
    },
    piece: (): number | null => {
      if (exporting || exportQueued || viewerPaused || looking || tr.reloading) return null
      if (replay.running() && !tr.playing) return AT_WORK // the film plays right after
      // Pictures play whatever the card does, so the more there are before a heavier Scene the better. A light Scene draws itself meanwhile.
      if (tr.playing) return ahead.draws(layout.locate(tr.time).file ?? '') || ahead.reserve(tr.frame, tr.speed < 0 ? -1 : 1, RESERVE) < RESERVE ? WHOLE : WITH_PLAY
      if (run.working() || carried.carrying() || Date.now() - touched < 1000) return AT_WORK
      return Date.now() - moved < 1000 ? WITH_PLAY : WHOLE
    },
    ask: ({ given, ...what }) => kapecut.ahead.draw({ ...what, ...asPicture(given, what.quick ? QUICK_ONE : SMALL_ONE) }),
    kept: ({ file, given }) => kapecut.ahead.kept({ file, ...asPicture(given) }),
    keep: (bytes) => new Blob([bytes], { type: 'image/jpeg' }),
    close: () => void kapecut.ahead.close(),
  })
  const softMixer = createMixer()
  let soft: { one: Read } | undefined // the Stage shows one of those pictures
  let own = 0 // bumped each time a Scene draws itself: a picture on its way is not wanted any more
  const WAITS = 1000 // ms
  let pictured = 0 // how often the Stage had another picture of the film
  let lastNew = 0 // when the Stage last had another picture, or began to play
  const SLOW = 60 // ms the graphics card takes for a Frame of a heavy Scene, at least
  const timed = new Map<number, 'now' | 'slow'>() // by the page (Slot.v): one is being drawn, or took that long
  /** One that nobody knows yet, as the film was just opened or saved, plays by itself, one Frame after the other: a few of a heavy one at once would keep the card for seconds from the window that is to draw it. */
  const timeIt = async (slot: Slot) => {
    const { v } = slot
    const from = performance.now()
    timed.set(v, 'now')
    await there(slot).catch(() => {})
    if (performance.now() - from > SLOW) timed.set(v, 'slow')
    else timed.delete(v)
  }
  type Read = { from: Blob[]; pictures?: ImageBitmap[]; there: Promise<unknown> }
  const reads = new Map<number, Read>() // by Frame: the one that is due and the two after it, as reading one takes a slow computer longer than a Frame lasts
  const read = (frame: number, from: Blob[]): Read => {
    const has = reads.get(frame)
    if (has && has.from.every((b, i) => b === from[i])) return has // else it was drawn again since
    const one: Read = { from, there: Promise.all(from.map((b) => createImageBitmap(b))).then((all) => (one.pictures = all), () => {}) }
    reads.set(frame, one)
    return one
  }
  const letGo = (keep: (frame: number) => boolean) => {
    for (const [frame, { there }] of reads)
      if (!keep(frame)) (reads.delete(frame), void there.then((all) => (all as ImageBitmap[] | undefined)?.forEach((p) => p.close())))
  }
  /** Frame f from the pictures drawn ahead, or the last one before it. False: there is none, so the Scenes draw. */
  const showKept = (f: number, slot: Slot): boolean => {
    const way = tr.speed < 0 ? -1 : 1
    const [found, ...after] = ahead.near(f, way, 2)
    // Drawing itself, a heavy Scene would only keep back the pictures that are on their way.
    if (!found) return (timed.get(slot.v) === 'now' || ahead.comes(f, timed.get(slot.v) === 'slow')) && performance.now() - lastNew < WAITS
    const { frame } = found
    const one = read(frame, found.pictures)
    for (const { frame, pictures } of after) read(frame, pictures)
    letGo((n) => n === frame || after.some((a) => a.frame === n))
    if (soft?.one === one && shown === slot) return true
    const was = own
    const put = async () => {
      const mix = layout.mixAt(frame / project.fps)
      let n = 0 // the mixer asks for them in the order of joinSteps, as they were kept
      const side = { renderAt: () => void (side.canvas = one.pictures![n++]), canvas: one.pictures![0] }
      const picture = mix ? await softMixer(mix, () => side) : one.pictures![0]
      // Not once the film stands still or a Scene drew itself: that is what counts then.
      if (was !== own || !tr.playing || !slot.frame.isConnected || soft?.one === one) return
      joined.getContext('2d')!.drawImage(picture, 0, 0, joined.width, joined.height)
      if (shown !== slot) show(slot)
      joined.hidden = false
      soft = { one }
      pictured++
      lastNew = performance.now()
    }
    void (one.pictures ? put() : one.there.then(() => (one.pictures && reads.get(frame) === one ? put() : undefined))).catch(() => {}) // the next Frame has another
    return true
  }
  /** What stood on the Stage while it played is what it stops at, drawn by the Scene itself. */
  const still = (t: number) => {
    if (!soft) return t
    const was = draws
    setTimeout(() => soft && !tr.playing && !tr.reloading && was === draws && tr.seek(tr.time)) // whoever stopped it did not ask for a picture
    return frameAt(t, project.fps) / project.fps
  }
  // Draws Project time t. At a cut the next Scene page shows only once it has drawn, so no blank Frame shows.
  const render = (t: number): unknown => {
    const held = peeking && slots.get(peeking.file)
    const { slot, sceneTime, scene } = held ? { ...peeking!, slot: held } : slotAt(t)
    tl.at(t, scene)
    const me = ++draws
    const ends = same
    same = false
    scenes.mark(scene)
    $('scene-name').textContent = slot.file
    $('scene-count').textContent = `${scene + 1} of ${laid.length}`
    if (!replay.running()) code.at(slot.file, sceneTime) // a replay shows the code it types over the panel
    around.at(t, scene, sceneTime)
    stageEdit.draw()
    if (!tr.playing) lookPast()
    notes.draw()
    zone.at(frameAt(t, project.fps))
    const problem = slot.error ?? slot.drawError
    if (projectError) showError(projectError, 'Project error', projectFix(projectError))
    else if (problem) showSceneError(slot.file, problem)
    else stage.querySelector('.error')?.remove()
    if (slot.error) return show(slot)
    if (replay.covers()) return ahead.look() // pictures of the film hide it (#79), and what it plays next is drawn
    if (exporting) return // an Export may be drawing the viewer's own pages, so only the labels move
    ahead.look()
    if (tr.playing && !held && !problem && showKept(frameAt(t, project.fps), slot)) return smooth.left()
    own++
    letGo(() => false)
    lastNew = performance.now()
    if (mixing && performance.now() - mixing.since < MIX_LIMIT) return void (next = t)
    if (mixing) dropMix()
    const mix = held ? undefined : layout.mixAt(t)
    if (mix) {
      const done = drawMix(mix, t, me, slot)
      drawing = done.catch(() => {})
      return done
    }
    smooth.left()
    // Only a throw from the Scene's own renderAt is a Scene error, at the Scene time it was given. Only the newest draw
    // decides it: an older one landing late says nothing about the Frame on screen.
    const failed = (e: unknown) => {
      if (me === draws) {
        slot.drawError = `${slot.file}: renderAt(${sceneTime.toFixed(2)}) failed: ${errorText(askedOutside(win(slot)) ?? e)}`
        if (!projectError) showSceneError(slot.file, slot.drawError)
        if (slot.frame.isConnected) show(slot) // the error over its own Scene, not the one before
      }
      throw new SceneThrew()
    }
    const passed = () => {
      if (me !== draws) return
      pictured++
      joined.hidden = true
      soft = undefined
      if (!slot.drawError) return
      slot.drawError = undefined
      if (!projectError) stage.querySelector('.error')?.remove()
    }
    let drawn: unknown
    try {
      // A reload ends with a draw of the Frame on screen. A Scene can take the graphics card half a second for it, which stops every window: never for the same picture.
      drawn = ends && slot === shown && slot.drawn?.at === sceneTime && slot.drawn.given === givenNow(slot) ? undefined : draw(slot, sceneTime)
    } catch (e) {
      failed(e)
    }
    const done = Promise.resolve(drawn).then(passed, failed)
    drawing = alone = done.catch(() => {})
    if (tr.playing && !timed.has(slot.v) && !ahead.knows(slot.file)) void timeIt(slot)
    if (slot === shown) return done
    return done.then(() => me === draws && slot.frame.isConnected && show(slot))
  }

  const showProject = () => showName(project.name, ` · ${project.fps} fps`)
  showProject()
  const listed = listResolutions(project) // a new Design size or fps reloads the page, so once per open
  for (const id of ['clock', 'transport']) $(id).hidden = false
  $('tl-title').hidden = true // the time takes its place
  setShape(project.size)
  $('spec').textContent = `${project.size.w} x ${project.size.h}, ${project.fps} fps`
  const code = wireCode(projectUrl)
  live.pen(code)
  live.follow({
    film: () => ({ scenes: pages(), audio: project.audio.map((a) => a.file) }),
    code: code.touched,
    rows: () => layout.rows(),
    timeOf: (scene, sceneTime) => layout.noteTime({ scene, sceneTime }),
    parts: () => film,
    clip: (part) => tl.clipBox(part),
    stage: () => ({ scene: shown?.file, size: project.size }),
    playing: () => tr.playing,
    go: (scene) => {
      const i = laid.findIndex((s) => fileOf(s) === scene && !stripOf(s).off)
      const row = layout.rows()[i]
      if (!row || exporting || viewerPaused || replay.running() || layout.locate(tr.time).file === scene) return
      tr.seek(momentFor(film.filter((p) => p.scene === i).map((p, n) => ({ ...p, key: String(n) })), row.start + (row.end - row.start) * 0.5, project.fps))
    },
    touring: () => carried.touring(),
    carrying: () => carried.carrying(),
    stay: () => carried.stay(),
  })
  $('note-tools').hidden = false
  $('timeline').hidden = false
  new ResizeObserver(() => (slots.forEach((s) => fit(project.size, s.frame)), fit(project.size, joined))).observe(well)
  const audio = createAudio(new AudioContext()) // one per page: switching Projects reloads the page
  sounds.use(audio.context)
  const tr = wireTransport(project.fps, render, audio, takeTime(dir), () => (replay.running() ? undefined : tl.range.loop()), () => (carried.end(), live.giveWay()), still) // a replay plays the whole film. The Crew gives way to any (ADR 0022)
  const hand = wirePartEdits({
    fps: project.fps,
    film: () => film,
    times: (part) => partTimes(win(slots.get(part.file)!), part.id!),
    clock: (i) => layout.clock(i),
    strips: (file) => laid.filter((s) => editKey(fileOf(s)) === file && !stripOf(s).off).length,
    voiced: (file, id) => project.audio.some((a) => a.part === id && isVoiceOf(a, file)),
    values: (file, id) => givenOf([...slots.values()].find((s) => editKey(s.file) === file), id, handEdits.saved(file)),
    here: (file) => {
      const at = layout.locate(tr.time)
      if (at.file === undefined || editKey(at.file) !== file) return
      return { time: at.sceneTime, near: (0.49 * (layout.clock(at.scene)?.speed ?? 1)) / project.fps }
    },
    seek: (t) => (tr.pause(), tr.seek(t)),
    saved: handEdits.saved,
    show: preview,
    save: (name, changes, hold) => void saveHandEdit(name, changes, hold),
    paused: () => viewerPaused,
    say: sayHand,
  })
  const select = wireSelect({
    fps: project.fps,
    film: () => project,
    parts: hand,
    rows: (scenes = project.scenes) => {
      const states = statesOf(scenes).map((s) => ({ ...s, total: s.total ?? lengths.get(s.file) }))
      return sceneLayout(states, project.fps).rows().map((r, i) => ({ ...r, total: states[i].total }))
    },
    time: () => tr.time,
    seek: (t) => (tr.pause(), tr.seek(t)),
    duration: (file) => lengthOfSound(file),
    placed: (sound) => placedSounds([sound], layout.strips(), lengthOfSound),
    edit: (name, change, hold, seek) => void saveEdit(name, change, hold, seek),
    paused: () => viewerPaused,
    busy: () => notes.busy(),
    say: (text) => files.say(text),
    reveal: (i) => tl.reveal(i),
    solo: (places) => {
      audio.setSolo(places)
      if (tr.sounds) audio.play(tr.time)
    },
  })
  const tl = wireTimeline(project.fps, tr, { list: () => project.audio, edit: (name, audio, hold) => void saveEdit(name, { audio }, hold), placed: (sound) => placedSounds([sound], layout.strips(), lengthOfSound) }, {
    list: () => project.markers ?? [],
    edit: (name, markers, hold) => void saveEdit(name, { markers }, hold),
  }, select, {
    scenes: () => project.scenes,
    total: (file) => slots.get(file)?.total,
    follows: () => !!project.soundFollows,
    cuts: () => layout.cuts(),
    peek: (at) => {
      peeking = at
      if (!tr.reloading) void Promise.resolve(render(tr.time)).catch(() => {}) // the Stage says what a Scene threw
    },
    pictures: async (at, times) => {
      peeking = at
      await drawing // a join copies the page as it is drawn (#107)
      const slot = slots.get(at.file)
      const taken = slot && !slot.error && !exporting && !tr.reloading && !replay.covers() ? await smallAt(slot, times) : []
      if (tr.reloading) return Promise.all(taken)
      try {
        await render(tr.time) // what `peeking` says by now: the drag may be over
      } catch {} // the Stage says what a Scene threw
      return Promise.all(taken)
    },
    pause: () => tr.pause(),
  }, hand, dir)
  // The picked Part (#103): its controls in the Motion panel, and its frame on the Stage. Both change it through `hand`.
  const ownOf = (part: FilmPart) => (part.id && slots.has(part.file) ? ownValues(win(slots.get(part.file)!))[part.id] : undefined)
  const allOf = (part: FilmPart) => (part.id ? givenOf(slots.get(part.file), part.id, handEdits.of(part.file)) : undefined)
  const valuesOf = (part: FilmPart) => {
    const [values, at] = [allOf(part), peeking ?? layout.locate(tr.time)]
    return values && valuesAt(values, at.file === part.file ? at.sceneTime - values.from! : 0)
  }
  const isPicked = (part: FilmPart) => !!part.id && select.has('part', hand.at(part))
  const around = wireNow(project.fps, project.size.h > project.size.w, isPicked, {
    size: project.size,
    hand,
    values: valuesOf,
    given: allOf,
    own: ownOf,
    colours: () => [...new Set(film.flatMap((p) => (p.color ? [fullColour(p.color)] : [])))],
    goTo: (part) => (tr.pause(), tr.seek(Math.floor((part.firstFrame + part.endFrame) / 2) / project.fps)),
  })
  const stageEdit = wireStageEdit({
    size: project.size,
    hand,
    select,
    parts: () => {
      const { scene } = layout.locate(tr.time)
      if (layout.mixAt(tr.time)?.join.kind === 'push') return [] // it moves the picture from under them (#107)
      return partsOn(film, frameAt(tr.time, project.fps)).filter((p) => p.scene === scene)
    },
    values: valuesOf,
    given: allOf,
    fps: project.fps,
    snaps: (e) => tl.snapping.catches(e),
    free: () => zone.free(),
    playing: () => tr.playing || !!peeking,
    pause: () => tr.pause(),
    busy: () => notes.busy(),
    chose: () => panels.show('motion'),
  })
  provide({
    'part-edit': {
      run: () => (panels.show('motion'), around.edit()),
      enabled: () => select.now().part.length === 1,
      refused: () => files.say('Click one Part on the Timeline or the Stage first, then try again'),
    },
  })
  // Whether the words of the picked Part still fit is looked up on its own page, a moment after they last changed.
  let looked = ''
  let lookSoon: ReturnType<typeof setTimeout> | undefined
  const lookPast = () => {
    const [part, more] = [...new Map(film.filter(isPicked).map((p) => [`${p.file} ${p.id}`, p])).values()]
    const values = part && !more ? allOf(part) : undefined
    const key = values?.text === undefined ? '' : JSON.stringify([part.file, part.id, values])
    if (key === looked) return
    clearTimeout(lookSoon)
    const tell = (past: boolean) => ((looked = key), stageEdit.past(past ? part : undefined), around.past(past ? part : undefined))
    if (!key || !handEdits.of(part.file)[part.id!]) return tell(false) // as its Scene has it
    lookSoon = setTimeout(async () => {
      await drawing // a join copies the page as it is drawn (#107)
      if (key === looked) return
      const slot = slots.get(part.file)
      const canvas = slot && canvasOf(slot)
      if (!slot || !canvas || slot.error || slot.drawError || peeking || tr.playing || tr.reloading || viewerPaused || exporting || replay.running()) return
      // Only a Scene that waits while it draws is seen at it: the picture that was there covers it meanwhile.
      const cover = () => {
        if (slot !== shown) return () => {}
        const copy = Object.assign(document.createElement('canvas'), { className: 'stage-copy', width: canvas.width, height: canvas.height })
        copy.getContext('2d')!.drawImage(canvas, 0, 0)
        slot.frame.after(copy)
        return () => copy.remove()
      }
      const past = await goesPast(win(slot), canvas, { id: part.id!, edits: handEdits.of(part.file), size: project.size, total: slot.total!, cover })
      applyEdits(slot) // what they are by now
      await Promise.resolve(render(tr.time)).catch(() => {})
      const [now] = film.filter(isPicked)
      if (now && JSON.stringify([now.file, now.id, allOf(now)]) === key) tell(past)
    }, 120)
  }
  select.watch(() => (around.again(), lookPast()))
  // A Note finds its Frame by Scene + Scene time, so it stays put when Claude re-orders the Scenes; a span by its start.
  const notes = wireNotes({
    dir,
    size: project.size,
    fps: project.fps,
    here: (t = tr.time) => {
      const { slot, sceneTime } = slotAt(t)
      return { scene: slot.file, sceneTime, time: t, frame: frameAt(t, project.fps) }
    },
    canvas: () => {
      const { slot } = slotAt(tr.time)
      if (!joined.hidden && !soft) return joined // what the user marks is the two at once
      return slot.error ? null : canvasOf(slot)
    },
    loading: () => (tr.reloading ? untilDrawn() : undefined),
    layout: () => layout,
    frame: () => tr.frame,
    pause: () => (tr.pause(), soft && tr.seek(tr.time)), // it takes the picture at once
    paused: () => viewerPaused,
    seek: (t) => (tr.pause(), tr.seek(t)),
    show: () => panels.show('notes'),
    prefer: () => panels.prefer('notes'),
    changed: tl.layoutNotes,
    turned: () => stageEdit.draw(),
    fix: (open) => (isOurs() ? run.ask(ASKS.notes) : copyPrompt(fixPrompt({ project: dir, ...paths, open }))),
  })
  tl.showNotes(notes)
  // Before this page's own listeners for saves, so a save ends a replay first.
  const oneSize = new Set<string>()
  // How the film is made, a save at a time, for its Replay build (ADR 0026)
  const pageText = (file: string) => fetch(projectUrl(file), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
  const making = wireHistory({
    begun: sessionStorage.getItem(FIRST_SCENE) === dir,
    film: () => ([...slots.values()].some((s) => s.error || s.total === undefined) ? null : filmNow(layout.rows(), film, (p) => (p.id ? givenOf(slots.get(p.file), p.id, handEdits.saved(p.file)) : undefined), project.audio)),
    page: pageText,
    read: kapecut.project.history,
    write: (history) => kapecut.project.keepHistory(dir, history),
  })
  const replay = wireReplay({
    tr,
    size: project.size,
    fps: project.fps,
    film: () => ({ duration: layout.duration, scenes: layout.rows(), parts: film, joins: layout.cuts().flatMap(({ scene, join }) => (join ? [{ scene, kind: join.kind }] : [])), beats: filmBeats(layout, (file) => slots.get(file)!.beats ?? []) }),
    values: allOf,
    story: making.story,
    lanes: () => placedLanes(),
    clip: tl.clipBox,
    ready: () => !projectError && !viewerPaused,
    loaded: () => untilDrawn(),
    showAll: tl.showAll,
    keepTabs: panels.keep,
    front: panels.show,
    urlOf: projectUrl,
    // By the window that draws ahead (ADR 0025), so a heavy Scene never holds up the Crew. sharp: as large as the window. None of them is kept (quick).
    picture: async (t, sharp) => {
      const { file, sceneTime } = layout.locate(t)
      const slot = file === undefined ? undefined : slots.get(file)
      if (!slot || slot.error || slot.total === undefined || file === undefined) return null
      const { w, h } = project.size
      const wide = Math.min(innerWidth, (innerHeight * w) / h) * Math.min(2, devicePixelRatio || 1)
      const small = Math.min(1, sharp ? wide / w : Math.sqrt(SMALL_ONE / (w * h)))
      const ask = (scale: number) => kapecut.ahead.draw({
        file, v: slot.v, at: sceneTime, piece: AT_WORK, quick: true, size: project.size, fps: project.fps, scale,
        given: { edits: handEdits.of(file), captions: captionsOf(file), ground: getComputedStyle(stage).backgroundColor },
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
    rows: () => layout.rows().map((r, i) => ({ ...r, from: laid[i] ? stripOf(laid[i]).from : undefined, thumb: thumbOf(i) })),
    parts: () => film,
    values: (part) => (part.moves ? undefined : allOf(part)),
    laid: tl.laid,
    standing: () => {
      if (tr.playing || peeking || exporting || exportQueued || projectError || replay.running() || !layout.frames || layout.mixAt(tr.time)) return null
      const { scene, slot } = slotAt(tr.time)
      return slot && !slot.error && !slot.drawError && slot.total !== undefined ? { scene, time: tr.time } : null
    },
    overlay: (edits) => {
      const { slot, sceneTime } = slotAt(tr.time)
      if (tr.reloading || !slot || slot.error || slot !== shown) return !edits
      if (!edits && slot.drawn?.at === sceneTime) return true // nothing was laid over it: a hand's edits forget what is drawn
      const own = handEdits.of(slot.file)
      slot.drawn = slot.asked = undefined
      setEdits(win(slot), edits ? { ...own, ...Object.fromEntries(Object.entries(edits).map(([id, now]) => [id, { ...own[id], ...now }])) } : own)
      if (!edits) return void Promise.resolve(render(tr.time)).catch(() => {}), true // the Stage says what a Scene threw
      try {
        return !win(slot).renderAt!(sceneTime) // one that draws later cannot follow a hand
      } catch {
        return false
      }
    },
    follows: live.follows,
    time: () => tr.time,
    go: (t) => (tr.playing || exporting || replay.running() || tr.seek(t), drawing.then(() => shown && there(shown))),
    enters: live.enters,
    page: pageText,
    unsaved: () => unsaved.things(),
    cover: () => {
      const { slot, sceneTime } = slotAt(tr.time)
      const canvas = slot === shown && (soft ? joined : canvasOf(slot))
      if (!canvas) return () => {}
      try {
        if (!soft && !keepsPicture(canvas) && draw(slot, sceneTime)) return () => {} // a WebGL picture is there only right after it was drawn
        const copy = Object.assign(document.createElement('canvas'), { className: 'stage-copy', width: canvas.width, height: canvas.height })
        copy.getContext('2d')!.drawImage(canvas, 0, 0)
        slot.frame.after(copy)
        return () => copy.remove()
      } catch {
        return () => {}
      }
    },
  })
  // The Parts of a page are on the Timeline as they are written, before it is saved (ADR 0022).
  const unsaved = wireUnsaved({
    spot(file, seconds) {
      const i = laid.findIndex((s) => fileOf(s) === file && !stripOf(s).off)
      const row = layout.rows()[i]
      if (row) return { scene: i, from: row.start, to: row.end }
      const list = toCome(planned, pages(), layout.duration)
      const next = list.find((c) => c.file === file)
      const from = next?.from ?? layout.duration
      return { scene: laid.length + (next ? list.indexOf(next) : 0), from, to: next?.to ?? from + (seconds ?? 5) }
    },
    film: () => film,
    set: (list) => tl.unsaved(list, !tr.reloading),
    clips: tl.unsavedClips,
    clip: tl.partBox,
    picture(part) {
      const [{ slot, sceneTime }, r] = [slotAt(tr.time), $('stage').getBoundingClientRect()]
      if (!part.box || slot?.file !== part.file || sceneTime < part.from || sceneTime >= part.to || !r.width) return
      const k = r.width / project.size.w
      return { x: Math.min(r.right - 12, r.left + (part.box.x + part.box.w * 0.9) * k), y: Math.min(r.bottom - 16, r.top + (part.box.y + part.box.h * 0.8) * k) }
    },
    look(part) {
      if (!live.follows() || tr.playing || exporting || viewerPaused || replay.running() || !Number.isFinite(part.firstFrame)) return
      tr.seek(momentFor([{ key: '', lane: part.lane, label: part.label, start: part.start, end: part.end }], tr.time, project.fps))
    },
    busy: () => carried.carrying() || tr.playing || replay.running(),
    pen: code.caret,
  })
  live.unsaved(unsaved)
  tl.onLaid(() => (unsaved.laid(), carried.laid()))
  for (const id of ['timeline', 'stage']) $(id).addEventListener('pointerdown', carried.touched, { capture: true })
  const zone = wireZone({
    size: project.size,
    platforms: () => project.platforms ?? [],
    pick: (platforms) => void saveEdit('Change platforms', { platforms }),
    // One that goes along a path is marked where it is now, not all it goes over.
    film: () => film.map((p) => {
      const v = p.moves && p.box && valuesOf(p)
      if (!v) return p
      const [left, top, right, bottom] = [Math.max(0, v.x!), Math.max(0, v.y!), Math.min(project.size.w, v.x! + v.w!), Math.min(project.size.h, v.y! + v.h!)]
      return { ...p, box: right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : undefined }
    }),
  })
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
  const lengthOfSound = (file: string) => secondsOf(decoded.find((l) => l.file === file))
  /** The sounds as they are heard now: a clip's voice wherever the Strips show it (ADR 0017). */
  const placedLanes = () => placedSounds(decoded, layout.strips(), lengthOfSound) as PlacedLane[]
  let fullPending = false
  let audioReady: Promise<void> = Promise.resolve() // the newest load
  const loadAudio = (keep = false) => (audioReady = decodeAudio(keep))
  /** The Audio files as the Export gets them, each with the length the app plays it at, so a piece and its fades end alike. */
  const exportSounds = async () => {
    await audioReady
    return project.audio.map((a) => ({ ...a, length: lengthOfSound(a.file) }))
  }
  let isThere = () => {}
  const filmThere = new Promise<void>((done) => (isThere = done)) // every Scene did, or could not: until then nothing else takes the page's time
  let filling: Promise<unknown> = Promise.resolve()
  /** Has every voice decoded where it is heard now, one call after the other. True: some of it was not yet. */
  const fill = () => {
    const mine = filling.then(() => fillVoices(placedLanes(), (file, { rate }, span) => decodePart(audio.context, projectUrl(file), rate, span), async (file) => (await loadLanes(audio.context, [{ file, start: 0, volume: 1 }], projectUrl))[0].buffer))
    filling = mine.catch(() => {})
    return mine
  }
  /** Puts the sounds where they are now. A voice that is heard at other seconds joins in once those are decoded. */
  const placeSounds = async () => {
    audio.setLanes(placedLanes(), select.solo())
    if (!(await fill())) return
    audio.setLanes(placedLanes(), select.solo())
    if (tr.sounds) audio.play(tr.time)
  }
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
    if (!keep) fullPending = false
    for (const l of fresh) have.set(l.file, l)
    // Only the sound itself is shared: two entries of one file have each their own cut and fades.
    const lanes = (decoded = list.map((a) => ({ ...a, buffer: have.get(a.file)!.buffer, voice: have.get(a.file)!.voice, error: have.get(a.file)!.error })))
    await filmThere
    if (me !== audioLoads) return
    tl.lanes(lanes)
    await fill()
    if (me !== audioLoads) return
    audio.setLanes(placedLanes(), select.solo())
    if (tr.sounds) audio.play(tr.time) // decoded while playing: join in at the Frame on screen
    mute.hidden = !lanes.length
    menusChanged()
  }
  const isAudio = (file: string) => project.audio.some((a) => a.file === file)
  void loadAudio()
  // The Scene pages in the folder that no Strip shows. Every Scene has a renderAt (ADR 0001), a page without one is some other file.
  // The Style's own examples are not the film's. Each page is read once, and again when it was saved.
  const isScene = new Map<string, Promise<boolean>>()
  const findSpare = async (listed: string[]) => {
    const found = listed.filter((f) => /\.html?$/i.test(f) && !f.startsWith('style/') && !pages().includes(f))
    const read = (f: string) => {
      const is: Promise<boolean> = fetch(projectUrl(f), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.statusText)))).then((page) => /\brenderAt\b/.test(page))
        .catch(() => (isScene.get(f) === is && isScene.delete(f), false)) // not known: asked again next time
      isScene.set(f, is)
    }
    for (const f of found) if (!isScene.has(f)) read(f)
    const are = await Promise.all(found.map((f) => isScene.get(f)!))
    return found.filter((f, i) => are[i] && !pages().includes(f))
  }
  const files = wireFiles({
    dir,
    scenes: pages,
    audio: () => project.audio.map((a) => a.file),
    place: (file) => inTurn(() => place(file)),
    spare: { find: findSpare, show: (list) => scenes.spare(list.map((file) => ({ file, thumb: lastSeen.get(file) }))) },
  })
  const place = (file: string) => select.addSound(file, frameAt(tr.time, project.fps) / project.fps)
  // The first Frame of the Scene before (-1) or after (1) the one on screen; undefined past either end.
  const sceneStart = (by: number) => {
    const rows = layout.rows()
    let i = layout.locate(tr.time).scene + by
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
  // A re-read keeps the page's own values when an edit was being written or was made while it read: the disk it read may
  // hold an older edit. It then reads once more after the last write (behind), for what else had changed.
  let writes = 0
  let edits = 0
  let behind = false
  const saveEdit = async (name: string, change: Editable, hold?: string, seek?: number) => {
    if (projectError) return files.say(brokenSays('try again')) // main would refuse it too
    live.hand()
    carried.end()
    const from = Object.fromEntries(Object.keys(change).map((k) => [k, project[k as keyof Editable]])) as Editable
    delete from.name // where the file has none the page shows the folder's
    project = { ...project, ...change }
    if (change.name) showProject()
    showFollows()
    if (change.audio) (void loadAudio(true), void files.refresh())
    if (change.audio || change.platforms) void showCaptions()
    // In the queue, as an open Scene page must not go while a reload waits for it.
    if (change.scenes) queue = queue.catch(() => {}).then(() => reload(sync())).then(() => (seek !== undefined && tr.seek(seek), files.refresh())).catch((e) => showError(errorText(e), 'Project error'))
    edits++
    writes++
    try {
      if (await kapecut.project.edit({ name, from, to: change, hold })) queueSave('project.json') // changed on disk meanwhile: take it whole
    } catch (e) {
      files.say(errorText(e))
      queueSave('project.json') // the list on disk comes back
    } finally {
      writes--
      if (!writes && behind) ((behind = false), queueSave('project.json'))
    }
  }

  let planned: Plan = [] // how the film will go, while it is made
  let reloaded: Promise<unknown> = Promise.resolve() // the newest reload, and the Frame it ends with
  // Reloads the given Scene pages and keeps the Project time; the Scene on screen reopens at its own Scene time.
  const reload = (list: Slot[], before?: Before) => {
    replay.stop()
    if (!before) carried.end()
    const loaded = tr.reload(async (t) => {
      dropMix()
      try {
        const { slot, sceneTime } = slotAt(t)
        await Promise.all(list.map((s) => load(s, s === slot ? sceneTime : 0)))
        retime() // what each Strip shows now, which its picture is of
        // A voice with a place of its own in the film says something else in a Scene that moved, or was cut or slowed down.
        for (const slot of slots.values()) {
          if (slot.error || slot.total === undefined || slot.given === givenNow(slot)) continue
          applyEdits(slot)
          if (slot.given !== undefined) slot.thumbs = undefined
        }
        await Promise.all([...slots.values()].map((s) => takeThumbs(s, t)))
        begun = true
      } finally {
        retime() // even after a throw: the list, Notes and Timeline show the lengths and errors the Scenes have now
        void placeSounds() // the voices of clips go where their pictures are now
        setFilm()
        scenes.render() // even after a throw: a stale list would seek by an old Scene index
        sayEdits()
        menusChanged()
        notes.renderList() // new Scene lengths and order: flags and labels
        if (planned.length) tl.toCome(toCome(planned, pages(), layout.duration)) // a Scene that came in takes its place, so the Timeline keeps its scale
        unsaved.saved()
        tl.scenes(
          layout.rows().map((r, i) => ({ ...r, thumb: thumbOf(i), error: !!r.error })),
          layout.duration,
          film,
          filmBeats(layout, (file) => slots.get(file)!.beats ?? []),
        )
        if (before) carried.after(before)
        making.saw()
        same = true
      }
      return { total: layout.duration }
    })
    reloaded = loaded.catch(() => {}).then(() => drawing)
    return loaded
  }
  const untilDrawn = async () => {
    do await reloaded
    while (tr.reloading) // another save came right after
  }

  const scenes = wireScenes({
    fps: project.fps,
    rows: () => layout.rows().map((r, i) => ({ ...r, thumb: thumbOf(i) })),
    order: () => project.scenes,
    current: () => layout.locate(tr.time).scene,
    time: () => tr.time,
    seek: (t) => (tr.pause(), tr.seek(t)),
    paused: () => viewerPaused,
    broken: () => !!projectError,
    notes,
    changed: () => queueSave('project.json'),
    putIn: (file) => inTurn(() => select.putIn(file)),
    turnOn: (i, file) => tl.turnOn(i, file),
    trashed: () => void files.refresh(),
  })

  const reread = () => (void queueSave('edits.json'), queueSave('project.json'))
  wireUndo({ paused: () => viewerPaused, inTurn: scenes.inTurn, changed: () => (live.hand(), reread()), say: files.say })
  wireHandLost({ inTurn: scenes.inTurn, changed: reread, say: files.say })

  // The first Scene of a film the user's AI made: the Crew sets it down (#118). The page reloaded for it.
  const first = sessionStorage.getItem(FIRST_SCENE) === dir && live.cursors()
  // The page is new, so what had the focus is gone: on the film, from where Tab goes on (#122).
  if (sessionStorage.getItem(FIRST_SCENE) === dir && document.activeElement === document.body) $('stage-well').focus()
  sessionStorage.removeItem(FIRST_SCENE)
  let queue = Promise.all([readEditsFile(), readWordsFile()]).then(() => reload(sync(), first ? carried.nothing(firstThings()) : undefined))
  void queue.then(() => carried.read(pages()), () => {}) // what each page draws now, to tell what a save changes
  void queue.then(notes.resume, () => {}) // a queue that failed says so itself
  void queue.then(isThere, isThere)
  void filmThere.then(() => (document.documentElement.dataset.there = ''))
  // One reload at a time; saves landing meanwhile collapse into one pass over every file saved.
  const saved = new Set<string>()
  let byOthers = false // some of them were not KapeCut's own
  let showing = 0 // when the finished film began to play by itself
  const applySaves = async () => {
    const changed = [...saved]
    const before = byOthers && live.cursors() ? carried.before() : undefined
    if (byOthers) making.is(['looks', 'fixes'].includes(run.view()?.doing ?? '') ? 'check' : 'ai')
    byOthers = false
    const order = JSON.stringify(project.scenes)
    saved.clear()
    if (changed.includes('project.json')) {
      try {
        const [writing, made] = [writes, edits]
        const next = (await readProject(dir))!
        if (next === SET_UP) throw new Error(`No project.json in ${folderName(dir)}`) // deleted: the last good Project keeps playing
        if ('begun' in next) throw new Error(NO_SCENES)
        // shortcut: a new Design size or fps reopens the page; rebuild in place if that turns out common.
        if (next.size.w !== project.size.w || next.size.h !== project.size.h || next.fps !== project.fps) return keepTime(dir, tr.time), location.reload()
        const busy = writing || writes || made !== edits
        project = busy ? { ...next, name: project.name, audio: project.audio, platforms: project.platforms, markers: project.markers, scenes: project.scenes, soundFollows: project.soundFollows } : next
        showFollows()
        if (busy && writes) behind = true
        else if (busy) queueSave('project.json')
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
    const fresh = sync()
    const others = changed.filter((f) => f !== 'project.json' && f !== 'edits.json')
    if (changed.includes('edits.json') || changed.includes('project.json')) {
      if (changed.includes('edits.json')) await readEditsFile()
      for (const slot of slots.values()) {
        if (slot.error || slot.total === undefined || others.includes(slot.file)) continue // it opens below
        applyEdits(slot)
        if (slot.given === givenNow(slot)) continue
        slot.thumbs = undefined
        await takeThumbs(slot, tr.time)
      }
    }
    if (changed.includes('project.json') || others.some(isAudio)) void loadAudio(!others.some(isAudio))
    // A saved file no Scene is named after (a script, an image) may be used by any Scene. Dotfiles and .git
    // (editor swap files, git) are not, nor is one no page ever asked for (below). Folders never arrive: watchProject drops them.
    const shared = others.some((f) => !slots.has(f) && !isAudio(f) && !/(^|\/)\./.test(f))
    // Nothing new to open: a film that plays goes on (a marker put in while it plays has project.json read again).
    const { speed } = tr
    const first = tr.playing && showing > touched // the film's first showing: what the AI saved last ends it for nobody but a user at work
    const goesOn = tr.playing && !shared && !fresh.length && !others.some((f) => slots.has(f)) && JSON.stringify(project.scenes) === order
    if (before) await carried.read(others.filter((f) => slots.has(f)))
    await reload(shared ? [...slots.values()] : [...new Set([...fresh, ...others.filter((f) => slots.has(f)).map((f) => slots.get(f)!)])], before)
    if ((goesOn || (first && showing > touched && !exporting)) && !viewerPaused) tr.play(speed)
  }
  const queueSave = (file: string) => {
    if (encoding && !encoding.savesWaiting) showProgress(Object.assign(encoding, { savesWaiting: true }))
    if (!saved.size) queue = queue.catch(() => {}).then(applySaves).catch((e) => showError(errorText(e), 'Project error'))
    saved.add(file)
    return queue
  }
  kapecut.onFileSaved((file, own, _copied, asked) => {
    // Notes never change a Scene. Main sends notes.json only when someone else (Claude) wrote it.
    if (file === 'notes.json') return void notes.reload().then((done) => live.saved(file, done))
    if (/^notes(\.json\.|\/note-\d+\.png)/.test(file)) return // the Notes' pictures, and temp files of a notes.json write
    if (PROJECT_TMP.test(file)) return // the Agent's too: what it renames them to is what counts
    isScene.delete(file) // here, as a newer save may overtake this refresh before it looks for Scenes
    void files.refresh(file) // a file added, changed or deleted
    // A deleted Scene's page leaving: its own project.json reload drops it, so reloading it now would flash its error.
    // An Export's MP4 (own too) still reloads, as a Scene may draw it.
    if (own && fileKind(file) !== 'video') return
    if (fileKind(file) === 'audio' && !isAudio(file)) return // a sound file off the Timeline: only the Library shows it
    if (file === PLAN) return void showPlan()
    if (!asked && !slots.has(file) && !isAudio(file) && file !== 'project.json' && file !== 'edits.json') return // what the AI keeps for itself: no Scene is any different
    byOthers ||= !own
    queueSave(file).then(() => showPlan())
  })
  // The check draws in a window of its own and says as a Scene's turn comes.
  kapecut.agent.onLook((at) => (tellings.check(at), live.checks(at)))
  // Main asks for the AI, which cannot see its own film (#118): what is saved by then, and never in the middle of an Export.
  kapecut.agent.onFilm(async (ask, stopped, look) => {
    byOthers = true // what is new by then is the AI's: the Crew goes on with what it carries
    await queueSave('project.json')
    while ((exporting || exportQueued) && !stopped()) await new Promise((r) => setTimeout(r, 500))
    if (projectError) return [{ file: 'project.json', total: null, frames: 0, faults: [{ kind: 'broken', scene: 'project.json', why: projectError }], notes: [], jumps: [], picture: null }]
    if (ask.kind === 'look') {
      const given = Object.fromEntries([...new Set(project.scenes.map(fileOf))].map((file) => [editKey(file), { edits: handEdits.saved(file), captions: captionsOf(file) }]))
      const lengths = Object.fromEntries(project.audio.map(({ file }) => [file, lengthOfSound(file)]).filter(([, s]) => s !== undefined)) as Record<string, number>
      looking = true
      return look({ size: project.size, fps: project.fps, platforms: project.platforms ?? [], scenes: project.scenes, audio: project.audio, given, lengths }).finally(() => (looking = false))
    }
    return layout.rows().map(({ file, start }): FilmList[number] => {
      const edits = handEdits.saved(file)
      const said = new Map(captionsOf(file).map((c) => [c.id, c.text]))
      const nameOf = (p: Part) => (p.id && said.has(p.id) ? (edits[p.id]?.text ?? said.get(p.id)!) : p.label) // all of a caption: a word in it may have to be corrected
      return { scene: file, from: round2(start), seconds: round2(slots.get(file)?.total ?? 0), parts: (slots.get(file)?.parts ?? []).map((p) => ({ ...(p.id && { id: p.id }), lane: p.lane, name: nameOf(p), from: round2(p.from), to: round2(p.to), ...(p.id && edits[p.id] && { 'by hand': Object.keys(edits[p.id]) }) })) }
    })
  })
  // The Scenes that are still to come (#118), while the film is made: after the last one on the Timeline.
  run.where(() => {
    const { slot, sceneTime } = slotAt(tr.time)
    return { scene: slot.file, sceneTime }
  })
  const showPlan = wirePlan(run, () => [...pages(), layout.duration], (plan) => {
    planned = plan
    const list = toCome(plan, pages(), layout.duration)
    tl.toCome(list)
    return list
  })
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
    for (let was; was !== queue; ) await (was = queue).catch(() => {}) // a save that came meanwhile too
    const busy = () => Date.now() - touched < WORKS || run.writing() || tr.playing || exporting || exportQueued || viewerPaused || projectError || [...document.querySelectorAll('dialog[open], .pop')].some((el) => el.checkVisibility())
    if (busy() || run.view() !== view) return
    await Promise.race([ahead.ready(), new Promise((r) => setTimeout(r, READY))]) // so that it is smooth
    if (busy() || run.view() !== view) return
    tr.seek(0)
    tr.play()
    showing = Date.now()
  }
  run.onChange(() => (void showPlan(), void playOnce()))
  void queue.catch(() => {}).then(() => (void showPlan(), playOnce()))
  const templates = wireTemplatesTab({
    scenes: pages,
    redraw: (style) => (isOurs() ? run.ask(ASKS.redraw) : copyPrompt(restylePrompt({ project: dir, ...paths, scenes: pages(), style }))),
    changed: () => (void files.refresh(), queueSave('style/style.md')), // any Scene may load a file of the Style
  })
  wireSaveTemplate({
    size: project.size,
    fps: project.fps,
    scenes: () => layout.rows().map(({ file, error }, i) => {
      const { frame, parts } = slots.get(file)!
      return { file, error, thumb: thumbOf(i), loaded: loadedBy(frame), colors: (parts ?? []).flatMap((p) => (p.lane === 'light' && p.color ? [p.color] : [])) }
    }),
    free: () => !exporting && !exportButton.disabled,
    open: (files, url, signal) => openForExport(project.size, files, { ...project.size, scale: 1 }, signal, url),
    busy: (on) => ((exportQueued = exportButton.disabled = on), tr.pause(), pauseViewer(on)),
    write: (missing) => (isOurs() ? run.ask(ASKS.look) : copyPrompt(stylePrompt({ project: dir, ...paths, scenes: pages(), missing }))),
    saved: () => templates.reread(),
  })
  exportButton.onclick = () => {
    if (exporting) {
      exporting.abort()
      kapecut.export.abort().catch(() => {}) // also stops ffmpeg if the remux has started; the export's own catch reports
      return
    }
    const range = tl.range.now()
    if (!range || range.to - range.from === layout.frames) return startExport()
    tr.pause()
    const at = (frame: number) => `${(frame / project.fps).toFixed(2)}s`
    $('export-what-text').textContent = `The range, ${at(range.from)} to ${at(range.to)} (${range.to - range.from} Frames), or the whole film, ${at(layout.frames)}?`
    $('export-range').onclick = () => (what.close(), startExport(range))
    what.showModal()
  }
  const what = $('export-what') as HTMLDialogElement
  $('export-what-cancel').onclick = () => what.close()
  $('export-film').onclick = () => (what.close(), startExport())
  const startExport = (range?: Frames) => {
    if (document.activeElement !== exportButton) (document.activeElement as HTMLElement | null)?.blur() // a field of the Motion panel keeps what was typed in it
    preview(null) // and a drag going on is not in the film
    carried.end()
    exportOff(true)
    exportQueued = true
    tr.pause()
    pauseViewer(true)
    scenes.lock()
    // In the reload queue, so a save waits for the Export instead of swapping the Scene page under it.
    queue = queue
      .catch(() => {})
      .then(() => Promise.race([drawing, new Promise((r) => setTimeout(r, 3000))])) // and so may a join, or a Scene that never ends
      .then(async () => {
        const audio = await exportSounds()
        exportQueued = false // exportProject sets exporting from here, or refuses
        if (projectError) return refuse(brokenSays('export')) // its Scene list is not the one on screen
        const resolution = resolutions.find((r) => r.label === picker.value)
        if (!resolution) return refuse('Pick an Export resolution')
        return exportProject(
          { ...project, audio },
          states(),
          (file) => {
            const slot = slots.get(file)!
            slot.drawn = slot.asked = undefined // it may draw in this page itself
            return slot.frame
          },
          resolution,
          range,
        )
      })
      .finally(() => (pauseViewer(false), scenes.lock(), tr.seek(tr.time))) // the viewer shows the transport's Frame again
  }
  await Promise.all([queue, listed])
  exportOff(false)
}

const picker = $('resolution') as HTMLSelectElement
let resolutions: ExportResolution[] = []
// Every Export resolution, 1080p picked; one this machine cannot encode is listed greyed out with the reason.
async function listResolutions(project: Project) {
  resolutions = await exportResolutions(project.size, project.fps, canEncodeVideo)
  picker.replaceChildren(
    ...resolutions.map((r) =>
      Object.assign(document.createElement('option'), {
        value: r.label,
        textContent: `${r.label}${r.unsupported ? ` · ${r.unsupported}` : ''}`,
        title: `${r.w}x${r.h}`,
        disabled: !!r.unsupported,
      }),
    ),
  )
  const usable = resolutions.filter((r) => !r.unsupported)
  // None usable: the default stays picked, greyed out, and preflight says why on Export.
  picker.value = (usable.find((r) => r.label === DEFAULT_RESOLUTION) ?? usable[0])?.label ?? DEFAULT_RESOLUTION
  picker.disabled = false
  menusChanged()
}
picker.addEventListener('change', menusChanged)

const exportButton = $('export') as HTMLButtonElement
/** Off for a moment, a button loses the focus: it comes back with it, so Cancel is there for the keyboard (#122). */
let exportHeld = false
const exportOff = (off: boolean) => {
  if (off) exportHeld ||= document.activeElement === exportButton
  exportButton.disabled = off
  if (off) return
  if (exportHeld && document.activeElement === document.body) exportButton.focus()
  exportHeld = false
}
new MutationObserver(menusChanged).observe(exportButton, { attributeFilter: ['disabled'] })
const exportLabel = $('export-label')
const exportStatus = $('export-status')
// Fills the Export button while Frames encode: a transform, so the bar never re-lays out the header.
const exportProgress = $('export-progress')
// Done is the one status in amber, whichever code wrote the text before or after it.
const EXPORTED = 'Exported '
const GONE = 'That file is gone. Export it again'
let besideSaid = '' // why the last film is not in the file the user picked, as the Library's line has it
const exportShow = $('export-show') as HTMLButtonElement
exportShow.textContent = document.documentElement.dataset.platform === 'darwin' ? 'Show in Finder' : 'Show in folder'
new MutationObserver(() => {
  const text = exportStatus.textContent ?? ''
  const done = text.startsWith(EXPORTED)
  exportStatus.classList.toggle('done', done)
  exportStatus.classList.toggle('eyebrow', !done) // a sentence with a name in it, not a small label
  exportStatus.classList.toggle('failed', text.startsWith('Export failed') || text === GONE)
  if (!done) exportStatus.title = ''
  if (!done && document.activeElement === exportShow) {
    // It goes away with the focus on it: Export has it next, once it is on again.
    exportShow.blur()
    if (exportButton.disabled) exportHeld = true
    else exportButton.focus()
  }
  exportShow.hidden = !done
}).observe(exportStatus, { childList: true })
exportShow.addEventListener('click', () =>
  kapecut.export.show().then(
    (there) => there || (exportStatus.textContent = GONE),
    (e) => (exportStatus.textContent = `Could not open the folder: ${errorText(e)}`),
  ),
)

const titleOf = (page: string) => page.replace(/^.*\//, '').replace(/\.html$/, '').replace(/[-_]+/g, ' ')
const projectFix = (error: string): Fix => ({ plain: 'Something in your film is broken, so it cannot be shown as it is now.', ask: brokenAsk('project.json', error) })
onOurs(menusChanged)
const COPY_FAILED = 'Could not copy the prompt: '
// Connect and the fix prompt: a failed copy says why in the header's message line, beside the other "could not"
// messages, and the next good copy clears it (only it, never an Export message).
const copyPrompt = (text: string) =>
  kapecut.clipboard.write(text).then(
    () => {
      toast('Prompt copied')
      if (exportStatus.textContent?.startsWith(COPY_FAILED)) exportStatus.textContent = ''
      return true
    },
    (e) => ((exportStatus.textContent = COPY_FAILED + errorText(e)), false),
  )
let exporting: AbortController | null = null
// Export clicked but still waiting in the reload queue (a Scene reload ahead of it): a Project switch is refused already.
let exportQueued = false
// The picker is locked while an Export runs: the resolution was read when it started.
function setExporting<C extends AbortController | null>(ctl: C) {
  picker.disabled = !!ctl
  $('export-paused').hidden = !ctl // render() draws nothing from here (#123), so the stage says why
  exporting = ctl
  menusChanged()
  return ctl
}
// From the Export click until it ends or is refused (#123): play, step, their keys and new Notes are off. Seeks still
// move the playhead and labels. The click's seek redraws the playhead's Frame after.
let viewerPaused = false
function pauseViewer(on: boolean) {
  viewerPaused = on
  // Full speed even when hidden or minimised, from the click: the queued Scene reloads and the reopen run in it too (#51).
  kapecut.export.setRunning(on).catch((e) => console.warn('[kapecut] Could not set the window\'s full speed for the Export:', e)) // main's begin refuses it then
  for (const id of ['play', 'back', 'fwd', 'note', 'pen']) ($(id) as HTMLButtonElement).disabled = on
  menusChanged()
}
const refuse = (why: string) => void ((exportOff(false)), (exportStatus.textContent = why))
provide({
  export: { run: () => exportButton.click(), enabled: () => !exporting && !exportButton.disabled },
  'cancel-export': { run: () => exportButton.click(), enabled: () => !!exporting && !exportButton.disabled },
  'export-size': {
    run: (size) => ((picker.value = size!), menusChanged()),
    enabled: () => !picker.disabled,
    items: () => resolutions.map((r) => ({ arg: r.label, label: `${r.label}${r.unsupported ? ` · ${r.unsupported}` : ''}`, enabled: !r.unsupported, checked: r.label === picker.value })),
  },
})
// Set while Frames encode. A save that lands then waits in the reload queue; the status says so, or it looks lost.
let encoding: { done: number; savesWaiting: boolean } | null = null
const showProgress = (e: typeof encoding) => {
  if (!e) return
  exportProgress.style.transform = `scaleX(${e.done})`
  exportStatus.textContent = `Exporting ${Math.floor(e.done * 100)}%${e.savesWaiting ? ' · saves apply after Export' : ''}`
}

// By Scene file. total: the length the page itself reports.
type ExportPages = { scenes: Map<string, { canvas: HTMLCanvasElement; renderAt: (t: number) => unknown; total: number }>; close: () => void }

// A Scene page's output canvas and renderAt (ADR 0001), or null when it has lost either.
function drawable(frame: HTMLIFrameElement, total: number) {
  const canvas = frame.contentDocument?.querySelector<HTMLCanvasElement>('canvas#c')
  const renderAt = (frame.contentWindow as unknown as SceneWindow | null)?.renderAt
  return canvas && typeof renderAt === 'function' ? { canvas, renderAt, total } : null
}

/**
 * Exports the film as one MP4 at the given Export resolution. strips: as the viewer lays them out. frameOf: the viewer's
 * page for a Scene. One that is off is not needed, so it may be broken. range: only these Frames.
 */
async function exportProject(project: Omit<Project, 'audio'> & { name: string; audio: ExportSound[] }, strips: SceneState[], frameOf: (file: string) => HTMLIFrameElement, resolution: ExportResolution, range?: Frames) {
  const list = [...new Map(strips.filter((s) => !s.off).map((s) => [s.file, s])).values()] // each Scene once
  const broken = list.find((s) => s.error || s.total === undefined || !drawable(frameOf(s.file), s.total))
  if (broken) return refuse(`Scene ${broken.file} is not open. Fix its Scene error, save, then Export`)
  exportOff(true) // no second Export while the checks and the save dialog are open
  const ctl = setExporting(new AbortController()) // from here a Project switch is refused, the checks and save dialog included
  let path: string | null = null
  let pages: ExportPages | undefined
  let layout = sceneLayout(strips, project.fps)
  // Each clip's voice where these Strips show it (ADR 0017): main only gets sounds in Project time.
  const sounds = () => placedSounds(project.audio, layout.strips(), (file) => project.audio.find((a) => a.file === file)?.length)
  try {
    if (!toolsWait()) await kapecut.media() // gone since KapeCut opened: then it fetches them, and this waits too
    if (toolsWait()) {
      exportLabel.textContent = 'Cancel'
      exportOff(false)
      await waitTools((text) => (exportStatus.textContent = text), ctl.signal)
      exportLabel.textContent = 'Export'
      exportOff(true)
    }
    if (await preflight(project, sounds(), resolution)) {
      // At the Design size the viewer's own pages draw the Export, as they already are; any other size opens each Scene
      // again at ?scale=. Either way every page is open before the first Frame, so a save never lands mid-file.
      if (resolution.scale === 1) pages = { scenes: new Map(list.map((s) => [s.file, drawable(frameOf(s.file), s.total!)!])), close: () => {} }
      else {
        exportStatus.textContent = `Opening Scenes at ${resolution.w}x${resolution.h}`
        exportLabel.textContent = 'Cancel' // a Scene may take up to 15 s to open
        exportOff(false)
        pages = await openForExport(project.size, list.map((s) => s.file), resolution, ctl.signal)
        exportLabel.textContent = 'Export'
        exportOff(true)
        // Clears only its own line: a refusal shown meanwhile (a Project switch) stays.
        if (exportStatus.textContent?.startsWith('Opening Scenes')) exportStatus.textContent = ''
      }
      // Checked before the save dialog, so the user never picks a file for nothing. The lengths are the pages' own.
      layout = sceneLayout(strips.map((s) => ({ ...s, total: pages!.scenes.get(s.file)?.total })), project.fps)
      if (!list.length) throw new Error('Every Scene is turned off, so there is nothing to export')
      if (!layout.frames) throw new Error('The video has no length. Set window.TOTAL in a Scene, save, then Export')
      if (range && range.from >= layout.frames) throw new Error('The range is past the end of the film')
      const seconds = range && { start: range.from / project.fps, end: Math.min(range.to, layout.frames) / project.fps }
      path = await kapecut.export.begin(project.name.replace(/[\\/:*?"<>|]/g, '-') + (range ? ' range.mp4' : '.mp4'), sounds(), seconds) // a name Windows accepts
    }
  } catch (e) {
    exportStatus.textContent = ctl.signal.aborted ? 'Export cancelled' : `Export failed: ${errorText(e)}`
  } finally {
    exportOff(false)
    if (!path) {
      setExporting(null)
      exportLabel.textContent = 'Export'
      pages?.close()
    }
  }
  if (!path || !pages) return
  exportLabel.textContent = 'Cancel'
  try {
    encoding = { done: 0, savesWaiting: false }
    exportProgress.style.transform = 'scaleX(0)'
    exportProgress.hidden = false
    document.body.toggleAttribute('data-exporting', true)
    await exportVideo({
      layout,
      page: (file) => pages!.scenes.get(file)!,
      fps: project.fps,
      range,
      sink: kapecut.export,
      signal: ctl.signal,
      onProgress: (done) => showProgress(encoding && Object.assign(encoding, { done })),
    })
    encoding = null
    ctl.signal.throwIfAborted()
    exportStatus.textContent = 'Finishing MP4'
    const [picked, at] = [path, await kapecut.export.finish()]
    const nameOf = (file: string) => file.replace(/^.*[\\/]/, '')
    const why = at === picked ? '' : `${nameOf(picked)} is locked or open in another app, so your new film is beside it as ${nameOf(at)}`
    exportStatus.textContent = EXPORTED + nameOf(at)
    exportStatus.title = at
    if (why || $('files-status').textContent === besideSaid) $('files-status').textContent = besideSaid = why
    exportShow.setAttribute('aria-description', at)
  } catch (e) {
    await kapecut.export.abort().catch(() => {}) // the status below matters more than a leftover temp file
    exportStatus.textContent = ctl.signal.aborted ? 'Export cancelled' : `Export failed: ${errorText(e)}`
  } finally {
    encoding = null
    exportProgress.hidden = true
    document.body.toggleAttribute('data-exporting', false)
    setExporting(null)
    exportLabel.textContent = 'Export'
    pages.close()
  }
}

/** Says why an Export cannot start, or returns true. */
async function preflight(project: Pick<Project, 'fps'>, sounds: Audio[], resolution: ExportResolution) {
  const say = (text: string) => ((exportStatus.textContent = text), false)
  const media = await kapecut.media()
  if (!media.ffmpeg || !media.ffprobe) return say('The video tools are missing or too old. Get the newest ones, then restart KapeCut')
  await kapecut.export.check(sounds)
  if (!(await canEncodeVideo(resolution.w, resolution.h, project.fps))) return say(`This computer cannot make a video of ${resolution.w}x${resolution.h} at ${project.fps} fps. Pick a smaller size beside Export`)
  return true
}

/**
 * Opens each Scene again, one after another, in a hidden page of its own at ?scale=, so the Export draws every Frame at
 * the Export resolution rather than upscaling. Each page reads its Scene file as it is now. close() removes them.
 * shortcut: every Scene has two pages while exporting (WebGL Scenes hold two contexts each; Chromium keeps about 16);
 * open one at a time during the encode if long WebGL Projects lose contexts, once saves can be held back for it.
 * url: where a page is, when it is not the film's own (a Template being saved, #85).
 */
async function openForExport(size: Size, files: string[], resolution: Size & { scale: number }, signal: AbortSignal, url = projectUrl): Promise<ExportPages> {
  const frames: HTMLIFrameElement[] = []
  const close = () => frames.forEach((f) => f.remove())
  // Cancel stops the wait at once; a page still opening is removed and its own timeout settles unseen.
  const cancelled = new Promise<never>((_, fail) => signal.addEventListener('abort', () => fail(new Error('Export cancelled')), { once: true }))
  const open = async () => {
    const scenes: ExportPages['scenes'] = new Map()
    for (const file of files) {
      signal.throwIfAborted()
      const frame = Object.assign(document.createElement('iframe'), { className: 'export', width: String(resolution.w), height: String(resolution.h) })
      frame.dataset.export = file
      frames.push(frame)
      document.body.append(frame)
      const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }))
      frame.src = `${url(file)}?scale=${resolution.scale}&v=${Date.now()}` // ?v=: never a cached copy from before a save
      await loaded
      // One at a time, so each Scene gets openScene's whole 15 s however many there are.
      const { total } = await openScene(frame.contentWindow as unknown as SceneWindow, size, 0, resolution.scale).catch((e) =>
        Promise.reject(new Error(`${file}: ${errorText(e)}`)),
      )
      const scene = drawable(frame, total)
      if (!scene) throw new Error(`${file}: Scene lost its canvas#c or renderAt`)
      scenes.set(file, scene)
    }
    return scenes
  }
  try {
    return { scenes: await Promise.race([open(), cancelled]), close }
  } catch (e) {
    close()
    throw e
  }
}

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

/** A Scene's renderAt threw: render has shown its Scene error already. */
class SceneThrew extends Error {}

function wireTransport(fps: number, render: (t: number) => unknown, audio: ReturnType<typeof createAudio>, start: number, loop: () => { start: number; end: number } | undefined, onStart: () => void, onStill: (t: number) => number) {
  const scrub = $('scrub') as HTMLInputElement
  const play = $('play')
  const [time, total, frameNo, state] = ['time', 'total', 'frame-no', 'play-state'].map($)
  scrub.step = String(1 / fps)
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
    onStop: () => audio.stop(),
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
  const enabled = () => !viewerPaused // an Export runs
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
 * this returns reads the plan again.
 */
function wirePlan(run: RunOf, there: () => unknown[], show: (plan: Plan) => { n: number }[]) {
  let shown = ''
  let asked = 0
  const again = async () => {
    const turn = ++asked
    const plan = run.making() ? readPlan(await fetch(projectUrl(PLAN), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) : []
    if (turn !== asked) return // a newer one tells it: the user may have closed the film while this one read
    const now = JSON.stringify([plan, there(), run.making()])
    if (now === shown) return
    shown = now
    const comes = show(plan)
    tellings.scenes(plan.length ? plan.map((s) => s.file ?? '') : there().filter((s) => typeof s === 'string'))
    run.progress(() => (comes.length ? `Scene ${comes[0].n} of ${plan.length} comes next` : ''))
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
  $('files-empty').textContent = 'Nothing here yet. Add your files: photos, logo, music, clips. Press + or drop them on the window.'
  const files = wireFiles({ dir, scenes: () => [], audio: () => [], place: () => files.say($('tl-waiting').textContent ?? '') })
  kapecut.onFileSaved((file, own) => {
    if (file === 'project.json' && !own) sessionStorage.setItem(FIRST_SCENE, dir)
  })
  const showPlan = wirePlan(run, () => [], (plan) => {
    const list = toCome(plan, [], 0)
    const there = first.toCome(list)
    showFirst($('to-come-first'), there ? [] : list)
    $('tl-waiting').hidden = there || !!list.length
    return list
  })
  kapecut.onFileSaved((file) => (file === PLAN && void showPlan()) || reopenOn(file) || PROJECT_TMP.test(file) || void files.refresh(file))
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
    if (way !== 'agent') {
      await follows.open(way)
      return way === 'scratch' && wallAsked ? newFromTemplate() : undefined
    }
    await kapecut.brief.set({ way }).catch((e) => console.error('[kapecut] How the Project was begun could not be saved:', e))
    $('connect').focus()
  })
  const toEditor = async () => styled(await kapecut.templates.style().catch(() => null))
  const started = () => (stage.querySelector<HTMLElement>('.set-up h2')!.focus(), toEditor())
  const studies = wireStudy({ back: () => follows.open('follow'), start: run.start, started })
  const follows = wireFollow({ back: () => asks.open(last), study: studies.begin, start: run.start, started, look: () => wall.open() })
  newFromTemplate = async () => {
    if (run.working()) return void (exportStatus.textContent = 'Your AI is at work on this film. Press Stop first')
    if (asks.showing()) await asks.start('scratch')
    if (asks.showing()) return // it says why not
    if (studies.working()) return void (exportStatus.textContent = 'KapeCut is studying your video. Press Stop first')
    if (follows.showing() || studies.showing()) way = 'scratch', follows.hide(), studies.hide()
    await wall.open()
  }
  run.onChange(() => (showRun(), void showPlan()))
  showRun()
  if (begun) {
    showChosen(begun)
    if (run.view() || way === 'agent') void toEditor() // they are past the questions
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
async function switchProject(open: () => Promise<string | undefined>, wall = false) {
  if (exporting || exportQueued) return void (exportStatus.textContent = 'Cancel the Export before opening another Project')
  sessionStorage[wall ? 'setItem' : 'removeItem'](WALL, '1')
  const problem = await open().catch(errorText)
  if (problem) exportStatus.textContent = problem
}
const chooseProject = () => switchProject(kapecut.project.choose)
const newProject = () => switchProject(kapecut.project.create)
// A video starts from a Template in a folder without Scenes: the open one, or one asked for, which then shows the wall by
// itself. showSetUp puts the wall here.
let newFromTemplate: () => unknown = () => switchProject(kapecut.project.choose, true)
window.addEventListener('dragover', (e) => e.preventDefault()) // without it a drop navigates the window to the file
// A drop anywhere: one folder opens as a Project, files are copied into the open one, a video with its voice (the Library says what happened).
window.addEventListener('drop', async (e) => {
  e.preventDefault()
  const files = [...(e.dataTransfer?.files ?? [])]
  if (!files.length) return
  if (!checked) return void ($('setup-status').textContent = 'Install what is missing first, then drop it again')
  const message = await kapecut.project.drop(files, !exporting && !exportQueued).catch(errorText)
  if (message) ($('files').hidden || !$('pick').hidden ? exportStatus : $('files-status')).textContent = message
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
function askRemove(dir: string) {
  if (document.querySelector('dialog[open]')) return
  removing = dir
  $('remove-recent-text').textContent = `Remove ${folderName(dir)} from the list?`
  $('remove-recent-status').textContent = ''
  confirmRemove.showModal()
}
cancelRemove.addEventListener('click', () => confirmRemove.close())
okRemove.addEventListener('click', async () => {
  lockConfirm(confirmRemove, true)
  try {
    showRecentLists(await kapecut.project.removeRecent(removing))
    confirmRemove.close()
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
const ready = wireSetup().then(() => {
  checked = true
  const enabled = () => !exporting && !exportQueued
  const items = () => (recentNow ?? []).map((dir) => ({ arg: dir, label: folderName(dir) }))
  provide({
    'new-project': { run: newProject, enabled, refused: newProject },
    'new-from-template': { run: () => newFromTemplate(), enabled },
    'open-folder': { run: chooseProject, enabled, refused: chooseProject }, // switchProject says why not
    recent: { run: (dir) => switchProject(() => kapecut.project.openRecent(dir!)), enabled, items },
    'remove-recent': { run: (dir) => askRemove(dir!), items },
  })
})
const state = ready.then(() => kapecut.project.state())
// Settings works even when the Project state cannot be read: the encoder status matters most then.
const settingsNow = ready.then(() => kapecut.settings.get())
void Promise.all([state.catch(() => ({ recent: [] })), settingsNow]).then(([{ recent }, settings]) =>
  wireSettings(recentButtons(recentNow ?? recent), settings),
).catch((e) => console.error('[kapecut] Settings could not start:', e)) // it stays disabled; the console says why
// The Guide (#27) on its own, so a Settings failure never keeps it shut.
void settingsNow.then((s) => wireGuide(s.guideSeen)).catch((e) => console.error('[kapecut] Guide could not start:', e))
state
  .then(async ({ current, recent, session, skill, opened }) => {
    recentNow ??= recent
    menusChanged()
    const project = await readProject(current).catch((e) => {
      showError(errorText(e), 'Project error')
      kapecut.onFileSaved(reopenOn)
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
    tellings.wire(() => $('notes').matches('.tabbed:not(.behind)') || panels.show('crew-log')) // before the Crew, whose cursor says the same
    const live = wireLive(opened, !kept?.cursorsOff)
    if (current) {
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
    if (project) return openProject(current!, project, { session, skill }, live, run).catch((e) => showError(errorText(e), 'Project error'))
    if (project === null) {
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
