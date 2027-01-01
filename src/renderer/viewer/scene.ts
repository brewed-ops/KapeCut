import { type SceneEdits } from './edits'
import { readEvents, type Beat } from './events'
import { plainLine, readParts, type Part } from './parts'
import { scaleSize, type Size } from './project'

/** The parts of a Scene page's window we use (ADR 0001). */
export type SceneWindow = {
  document: { getElementById(id: string): HTMLElement | null; fonts?: { ready: Promise<unknown> } }
  ready?: Promise<unknown>
  TOTAL?: number
  renderAt?: (t: number) => unknown
  rest?: () => void // gives back what it holds to draw, until the next renderAt: pages KapeCut made for a clip or a photo have it (ADR 0045)
  PARTS?: unknown // ADR 0009
  EVENTS?: unknown // ADR 0001
  ReportingObserver?: typeof ReportingObserver
  kcParts?: { live?: { set(edits: SceneEdits): void; captions?(parts: object[]): void; problems: unknown; own: unknown } } // ADR 0015: there once the Scene gave it its Parts
}

/** The canvas a Scene draws on (ADR 0001), null when its page has none, or something else by that name. Asked anew each time: a page may put in another. */
export function canvasIn(document: SceneWindow['document']): HTMLCanvasElement | null {
  const c = document.getElementById('c')
  return c?.localName === 'canvas' ? (c as HTMLCanvasElement) : null // by name: a page's elements are of its own window's classes
}
export const NO_CANVAS = 'Scene has no <canvas id="c">'

const TIMEOUT_MS = 15_000

/** Why a Scene that asked for something on the internet does not work, undefined when it did not (ADR 0024). The browser keeps what it refused for whoever asks later. */
export function askedOutside(win: SceneWindow): Error | undefined {
  try {
    if (!win.ReportingObserver) return
    const refused = new win.ReportingObserver(() => {}, { types: ['csp-violation'], buffered: true })
    refused.observe()
    const from = refused.takeRecords().map((r) => String((r.body as { blockedURL?: unknown } | null)?.blockedURL ?? '')).filter((url) => /^(https?|wss?):/.test(url))
    refused.disconnect()
    if (from.length) return new Error(`This Scene needs something from the internet (${plainLine([...new Set(from.map((url) => new URL(url).host))].join(', '), 120)}). KapeCut opens only files that are in the Project. Save it in the Project folder and have the Scene use that file.`)
  } catch {} // the Scene put something else in its place
}

/** Waits for the Scene, checks its canvas against the Design size at the page's ?scale=, draws Scene time t. Gives up after 15 s. */
export async function openScene(win: SceneWindow, size: Size, t = 0, scale = 1): Promise<{ total: number }> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, fail) => {
    timer = setTimeout(
      () => fail(new Error(`Scene never became ready or never finished drawing (waited ${TIMEOUT_MS / 1000}s)`)),
      TIMEOUT_MS,
    )
  })
  try {
    const opened = await Promise.race([show(win, size, t, scale), timeout]).catch((e) => Promise.reject(askedOutside(win) ?? e))
    const outside = askedOutside(win)
    if (outside) throw outside
    return opened
  } finally {
    clearTimeout(timer)
  }
}

/** The Parts of a Scene that opened, `total` s long. Whatever its list holds or throws, only its Parts are lost (ADR 0009). */
export function sceneParts(win: SceneWindow, total: number, size: Size): Part[] {
  try {
    return readParts(win.PARTS, { total, size, ids: !!win.kcParts?.live }).parts
  } catch {
    return [] // reading window.PARTS itself threw
  }
}

/** The values a Scene itself gives each Part that can be edited, by id (ADR 0015). */
export function ownValues(win: SceneWindow): SceneEdits {
  try {
    return structuredClone((win.kcParts?.live?.own ?? {}) as SceneEdits)
  } catch {
    return {}
  }
}

/** When a Part that can be edited starts and ends, edits included: as the Scene has it, also outside the Scene. */
export function partTimes(win: SceneWindow, id: string): { from: number; to: number } | undefined {
  try {
    const { from, to } = (win.PARTS as { id?: unknown; from: unknown; to: unknown }[]).find((p) => p.id === id)!
    if (typeof from === 'number' && typeof to === 'number' && from < to) return { from, to }
  } catch {}
}

/**
 * Gives an open Scene the user's edits, and its captions when they are given, all of them; its next renderAt and window.PARTS have them. Returns what it skipped,
 * a line each. A Scene that takes no values (ADR 0015) stays as it is.
 */
export function setEdits(win: SceneWindow, edits: SceneEdits, captions?: object[]): string[] {
  try {
    const live = win.kcParts?.live
    if (captions) live?.captions?.(captions)
    live?.set(edits)
    return Array.from((live?.problems ?? []) as string[]).slice(0, 200).map((line) => plainLine(line, 200)).filter(Boolean)
  } catch {
    return [] // the Scene put something else in its place
  }
}

/** The beats of a Scene that opened, `total` s long, on the same terms. */
export function sceneBeats(win: SceneWindow, total: number): Beat[] {
  try {
    return readEvents(win.EVENTS, total)
  } catch {
    return [] // reading window.EVENTS itself threw
  }
}

async function show(win: SceneWindow, size: Size, t: number, scale: number) {
  // A Scene without window.ready still gets its fonts loaded before the first Frame.
  await (win.ready ?? win.document.fonts?.ready)
  // Checked after ready: a Scene may define renderAt during its own setup.
  if (typeof win.renderAt !== 'function') throw new Error('Scene has no window.renderAt(t)')
  const c = canvasIn(win.document)
  if (!c) throw new Error(NO_CANVAS)
  const want = scaleSize(size, scale)
  if (c.width !== want.w || c.height !== want.h)
    throw new Error(
      scale === 1
        ? `Scene canvas is ${c.width}x${c.height}, Project Design size is ${size.w}x${size.h}`
        : `Scene canvas is ${c.width}x${c.height}, ?scale=${+scale.toFixed(3)} needs ${want.w}x${want.h}: ` +
            `width 2 * Math.round(${size.w} * scale / 2), height 2 * Math.round(${size.h} * scale / 2)`,
    )
  const total = win.TOTAL
  // The Scene's length places every later Scene in Project time, so it is never guessed.
  if (typeof total !== 'number' || !(total >= 0) || total === Infinity) throw new Error('Scene has no window.TOTAL length in seconds')
  await win.renderAt(Math.min(t, total)) // the Scene may have got shorter since the viewer was at t
  return { total }
}
