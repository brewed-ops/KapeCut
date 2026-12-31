import { kapecut, type ExportSound } from '../bridge'
import { $, errorText } from '../dom'
import { menusChanged, provide } from '../menus/commands'
import type { Exporting } from '../stage/stage-use'
import type { Frames } from '../timeline/range'
import { toolsWait, waitTools } from '../video-tools/video-tools-ui'
import type { OverFilm } from '../viewer/effects'
import type { Size } from '../viewer/project'
import { OVER, OVER_PAGE } from '../over/over'
import { projectUrl } from '../viewer/project'
import type { SceneState } from '../viewer/scene-layout'
import { runExport, type ExportEnd, type ExportStep } from './export-run'
import { canEncodeVideo } from './export-video'
import { exportOff, sayInHeader } from './header-line'
import { openScenes, type OpenScene } from './open-scenes'
import { DEFAULT_RESOLUTION, exportResolutions, type ExportResolution } from './resolution'

const button = $('export') as HTMLButtonElement
const label = $('export-label')
// Fills the Export button while Frames encode: a transform, so the bar never re-lays out the header.
const bar = $('export-progress')
const picker = $('resolution') as HTMLSelectElement
const show = $('export-show')
show.textContent = document.documentElement.dataset.platform === 'darwin' ? 'Show in Finder' : 'Show in folder'
show.addEventListener('click', () =>
  kapecut.export.show().then(
    (there) => there || sayInHeader('That file is gone. Export it again', { failed: true }),
    (e) => sayInHeader(`Could not open the folder: ${errorText(e)}`),
  ),
)

let held = false // from the Export click until it ends, or while a Template is saved
let running: AbortController | undefined // an Export, from its checks on
let now: ExportStep | ExportEnd = { is: 'unpicked' }
let savesWait = false // a save landed while Frames encode, and waits for its turn: the line says so, or it looks lost
let passing = () => {} // takes off what only stood there for its step
let besideSaid = '' // why the last film is not in the file the user picked, as the Library's line has it

export const exporting = (): Exporting => (running ? 'draws' : held ? 'waits' : undefined)

/** From the Export click until it ends or is refused (#123): play, step, their keys and new Notes are off. Seeks still move the playhead and labels. */
function hold(on: boolean) {
  held = on
  // Full speed even when hidden or minimised, from the click: the queued Scene reloads and the reopen run in it too (#51).
  kapecut.export.setRunning(on).catch((e) => console.warn('[kapecut] Could not set the window\'s full speed for the Export:', e)) // main's begin refuses it then
  for (const id of ['play', 'back', 'fwd', 'note', 'pen']) ($(id) as HTMLButtonElement).disabled = on
  menusChanged()
}
/** A Template is being saved: no Export meanwhile, and all else waits as for one. */
export const holdForTemplate = (on: boolean) => ((button.disabled = on), hold(on))
/** An Export can begin: a film is open, and nothing has it. */
export const exportFree = () => !running && !button.disabled
/** A save has to wait. */
export function saveWaits() {
  if (now.is !== 'draws' || savesWait) return
  savesWait = true
  sayDrawn(now.done)
}

const sayDrawn = (done: number) => {
  bar.style.transform = `scaleX(${done})`
  if (done || savesWait) sayInHeader(`Exporting ${Math.floor(done * 100)}%${savesWait ? ' · saves apply after Export' : ''}`)
}
const nameOf = (file: string) => file.replace(/^.*[\\/]/, '')

/** Draws where the Export is. A text that came from somewhere else stays until the Export has something to say. */
function draw(step: ExportStep | ExportEnd, { w, h }: Partial<Size> = {}) {
  const was = now.is
  now = step
  if (step.is === 'draws' && was === 'draws') return sayDrawn(step.done)
  const encodes = step.is === 'draws' || step.is === 'finishes'
  picker.disabled = !!running // the resolution was read when it started
  $('export-paused').hidden = !running // the pages draw nothing on the Stage meanwhile (#123), so it says why
  label.textContent = encodes || step.is === 'waits' || step.is === 'opens' ? 'Cancel' : 'Export' // a Scene may take up to 15 s to open
  exportOff(step.is === 'checks' || step.is === 'asks') // no second Export while the checks and the save dialog are open
  bar.hidden = !encodes
  document.body.toggleAttribute('data-exporting', encodes)
  menusChanged()
  passing()
  passing = () => {}
  if (step.is === 'waits') passing = sayInHeader(step.why)
  else if (step.is === 'opens') passing = sayInHeader(`Opening Scenes at ${w}x${h}`)
  else if (step.is === 'draws') (savesWait = false), sayDrawn(step.done)
  else if (step.is === 'finishes') sayInHeader('Finishing MP4')
  else if (step.is === 'refused') sayInHeader(step.why)
  else if (step.is === 'cancelled') sayInHeader('Export cancelled')
  else if (step.is === 'failed') sayInHeader(`Export failed: ${step.why}`, { failed: true })
  else if (step.is === 'done') {
    sayInHeader(`Exported ${nameOf(step.file)}`, { file: step.file })
    const why = step.file === step.picked ? '' : `${nameOf(step.picked)} is locked or open in another app, so your new film is beside it as ${nameOf(step.file)}`
    if (why || $('files-status').textContent === besideSaid) $('files-status').textContent = besideSaid = why
  }
}

let resolutions: ExportResolution[] = []
const named = (r: ExportResolution) => `${r.label}${r.unsupported ? ` · ${r.unsupported}` : ''}`
// Every Export resolution, 1080p picked; one this machine cannot encode is listed greyed out with the reason.
async function listResolutions(size: Size, fps: number) {
  resolutions = await exportResolutions(size, fps, canEncodeVideo)
  picker.replaceChildren(...resolutions.map((r) => Object.assign(document.createElement('option'), { value: r.label, textContent: named(r), title: `${r.w}x${r.h}`, disabled: !!r.unsupported })))
  const usable = resolutions.filter((r) => !r.unsupported)
  // None usable: the default stays picked, greyed out, and the Export says why.
  picker.value = (usable.find((r) => r.label === DEFAULT_RESOLUTION) ?? usable[0])?.label ?? DEFAULT_RESOLUTION
  picker.disabled = false
  menusChanged()
}
picker.addEventListener('change', menusChanged)
new MutationObserver(menusChanged).observe(button, { attributeFilter: ['disabled'] })
provide({
  export: { run: () => button.click(), enabled: exportFree },
  'cancel-export': { run: () => button.click(), enabled: () => !!running && !button.disabled },
  'export-size': {
    run: (size) => ((picker.value = size!), menusChanged()),
    enabled: () => !picker.disabled,
    items: () => resolutions.map((r) => ({ arg: r.label, label: named(r), enabled: !r.unsupported, checked: r.label === picker.value })),
  },
})

/** The video tools, fetched first if they went since KapeCut opened (#121). */
async function tools(say: (why: string) => void, signal: AbortSignal) {
  if (!toolsWait()) await kapecut.media()
  if (toolsWait()) await waitTools(say, signal)
  const { ffmpeg, ffprobe } = await kapecut.media()
  return !!ffmpeg && !!ffprobe
}

type Film = {
  size: Size
  fps: number
  /** What the user marked of it. */
  range(): Frames | undefined
  /** How long it is, in Frames. */
  frames(): number
  pause(): void
  /** An Export was clicked: from here the film stands still, and what is not saved is not in it. */
  begins(): void
  /** Does the job in its turn, so a save waits for the Export instead of swapping the Scene page under it. */
  turn(job: () => Promise<void>): unknown
  /** The film to export, once it is all there; or why it cannot be. */
  ready(): Promise<{ name: string; audio: ExportSound[]; strips: SceneState[]; design: Size; effects?: OverFilm[]; over?: boolean } | string>
  /** The editor's own page of a Scene, for the Export to draw on. */
  shown(file: string): OpenScene | null
  /** It is over, however it went, and the editor has its pages again. */
  ended(): void
}
/** The Export button for the open film. Resolves once the resolutions are listed; the button is still off then. */
export function wireExport(film: Film) {
  const start = (range?: Frames) => {
    if (document.activeElement !== button) (document.activeElement as HTMLElement | null)?.blur() // a field of the Motion panel keeps what was typed in it
    exportOff(true)
    hold(true)
    film.begins()
    void film.turn(async () => {
      let end: ExportEnd
      try {
        const ready = await film.ready()
        const size = resolutions.find((r) => r.label === picker.value)
        if (typeof ready === 'string') end = { is: 'refused', why: ready }
        else if (!size) end = { is: 'refused', why: 'Pick an Export resolution' }
        else {
          const run = new AbortController()
          end = await runExport({
            film: { ...ready, fps: film.fps }, range, size, tools, writer: kapecut.export, signal: run.signal,
            shown: film.shown,
            open: (files, signal) => openScenes(film.size, files, size, signal, (file) => (file === OVER ? OVER_PAGE : projectUrl(file))),
            step: (now) => ((running = run), draw(now, size)), // from here another Project is refused, the checks and the save dialog included
          })
        }
      } catch (e) {
        end = { is: 'failed', why: errorText(e) }
      }
      running = undefined
      draw(end)
      hold(false)
      film.ended()
    })
  }
  const what = $('export-what') as HTMLDialogElement
  button.onclick = () => {
    if (running) return running.abort()
    const range = film.range()
    if (!range || range.to - range.from === film.frames()) return start()
    film.pause()
    const at = (frame: number) => `${(frame / film.fps).toFixed(2)}s`
    $('export-what-text').textContent = `The range, ${at(range.from)} to ${at(range.to)} (${range.to - range.from} Frames), or the whole film, ${at(film.frames())}?`
    $('export-range').onclick = () => (what.close(), start(range))
    what.showModal()
  }
  $('export-what-cancel').onclick = () => what.close()
  $('export-film').onclick = () => (what.close(), start())
  return listResolutions(film.size, film.fps) // a new Design size or fps reloads the page, so once per open
}
