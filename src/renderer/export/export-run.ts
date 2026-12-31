import type { Bridge, ExportSound } from '../bridge'
import { errorText } from '../dom'
import type { Frames } from '../timeline/range'
import { OVER } from '../over/over'
import type { OverFilm } from '../viewer/effects'
import { createPainter, needsCard, NO_CARD } from '../viewer/joins'
import type { Size } from '../viewer/project'
import { sceneLayout, type SceneState } from '../viewer/scene-layout'
import { placedSounds } from '../viewer/sounds'
import { canEncodeVideo, exportVideo } from './export-video'
import type { OpenScene, OpenScenes } from './open-scenes'

/** How an Export ended. unpicked: the user closed the save dialog. done: file is what it wrote, picked what the user chose, another when that was locked. */
export type ExportEnd = { is: 'done'; file: string; picked: string } | { is: 'refused' | 'failed'; why: string } | { is: 'cancelled' | 'unpicked' }
/** Where an Export is. waits: for the video tools, `why` says it in words. asks: the save dialog is open. done: how much of the film, 0 to 1. */
export type ExportStep = { is: 'checks' | 'opens' | 'asks' | 'finishes' } | { is: 'waits'; why: string } | { is: 'draws'; done: number }

/** Where the film goes: main's file. */
export type Writer = Pick<Bridge['export'], 'check' | 'begin' | 'write' | 'finish' | 'abort'>

type Options = {
  /** strips: as the viewer lays them out. design: its size. effects: those over stretches of it. over: something lies over the film (ADR 0031), which has a page like a Scene's. audio: each sound with the length the app plays it at, so a piece and its fades end alike. */
  film: { name: string; fps: number; audio: ExportSound[]; strips: SceneState[]; design: Size; effects?: OverFilm[]; over?: boolean }
  /** Only these Frames of it. */
  range?: Frames
  size: Size & { scale: number }
  writer: Writer
  /** Waits until the video tools are there, and says so meanwhile. False: they are not, and will not come. */
  tools(say: (why: string) => void, signal: AbortSignal): Promise<boolean>
  /** The editor's own page of a Scene, null when it is not open. They draw an Export at the Design size, as they already are. */
  shown(file: string): OpenScene | null
  /** Opens the Scenes again, at another size. All are open before the first Frame, so a save never lands mid-file. */
  open(files: string[], signal: AbortSignal): Promise<OpenScenes>
  /** Cancels it. The writer is told too. */
  signal: AbortSignal
  /** Told of each step; not of one that is refused before it begins. */
  step(now: ExportStep): void
}

/** Exports the film as one MP4. Never throws. By the time it answers nothing half-written is left and the pages it opened are closed. */
export async function runExport({ film: { name, fps, audio, strips, design, effects, over }, range, size, writer, tools, shown, open, signal, step }: Options): Promise<ExportEnd> {
  const files = [...new Set(strips.filter((s) => !s.off).map((s) => s.file))] // one that is off is not needed, so it may be broken
  const own = new Map([...files, ...(over ? [OVER] : [])].map((file) => [file, shown(file)] as const))
  for (const [file, scene] of own) if (!scene) return { is: 'refused', why: file === OVER ? 'What lies over the film cannot be shown. Look at the message on the Stage, then Export' : `Scene ${file} is not open. Fix its Scene error, save, then Export` }
  if (needsCard(strips, effects)) {
    const painter = createPainter()
    if (!painter) return { is: 'refused', why: `${NO_CARD}, so the film cannot be exported with them` } // never another film than the one it plays
    painter.close()
  }
  // Each clip's voice where these Strips show it (ADR 0017): main only gets sounds in Project time.
  const soundsOn = (layout: ReturnType<typeof sceneLayout>) => placedSounds(audio, layout.strips(), (file) => audio.find((a) => a.file === file)?.length)
  const drop = () => writer.abort().catch(() => {}) // how it ended matters more than a leftover temp file
  signal.addEventListener('abort', drop, { once: true }) // also stops ffmpeg, if the film is being finished
  let pages: OpenScenes | undefined
  let picked: string | null = null
  try {
    step({ is: 'checks' })
    if (!(await tools((why) => step(why ? { is: 'waits', why } : { is: 'checks' }), signal))) return { is: 'refused', why: 'The video tools are missing or too old. Get the newest ones, then restart KapeCut' }
    await writer.check(soundsOn(sceneLayout(strips, fps)))
    if (!(await canEncodeVideo(size.w, size.h, fps))) return { is: 'refused', why: `This computer cannot make a video of ${size.w}x${size.h} at ${fps} fps. Pick a smaller size beside Export` }
    if (size.scale === 1) pages = { scenes: own as OpenScenes['scenes'], close() {} }
    else {
      step({ is: 'opens' })
      pages = await open([...own.keys()], signal)
    }
    const { scenes } = pages
    // Checked before the save dialog, so the user never picks a file for nothing. The lengths are the pages' own.
    const layout = sceneLayout(strips.map((s) => ({ ...s, total: scenes.get(s.file)?.total })), fps, effects)
    if (!files.length) throw new Error('Every Scene is turned off, so there is nothing to export')
    if (!layout.frames) throw new Error('The video has no length. Set window.TOTAL in a Scene, save, then Export')
    if (range && range.from >= layout.frames) throw new Error('The range is past the end of the film')
    step({ is: 'asks' })
    const seconds = range && { start: range.from / fps, end: Math.min(range.to, layout.frames) / fps }
    picked = await writer.begin(name.replace(/[\\/:*?"<>|]/g, '-') + (range ? ' range.mp4' : '.mp4'), soundsOn(layout), seconds) // a name Windows accepts
    if (!picked) return { is: 'unpicked' }
    step({ is: 'draws', done: 0 })
    await exportVideo({ layout, page: (file) => scenes.get(file)!, over: scenes.get(OVER), fps, film: design, range, sink: writer, signal, onProgress: (done) => step({ is: 'draws', done }) })
    signal.throwIfAborted()
    step({ is: 'finishes' })
    return { is: 'done', file: await writer.finish(), picked }
  } catch (e) {
    if (picked) await drop()
    return signal.aborted ? { is: 'cancelled' } : { is: 'failed', why: errorText(e) }
  } finally {
    signal.removeEventListener('abort', drop)
    pages?.close()
  }
}
