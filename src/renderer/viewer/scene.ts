import { VALUES, type PartEdit, type SceneEdits } from './edits'
import { readEvents, type Beat } from './events'
import { plainLine, readParts, type Part } from './parts'
import { scaleSize, type Size } from './project'

/** The parts of a Scene page's window we use (ADR 0001). */
export type SceneWindow = {
  document: { getElementById(id: string): { width: number; height: number } | null; fonts?: { ready: Promise<unknown> } }
  ready?: Promise<unknown>
  TOTAL?: number
  renderAt?: (t: number) => unknown
  PARTS?: unknown // ADR 0009
  EVENTS?: unknown // ADR 0001
  kcParts?: { live?: { set(edits: SceneEdits): void; problems: unknown; own: unknown } } // ADR 0015: there once the Scene gave it its Parts
}

const TIMEOUT_MS = 15_000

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
    return await Promise.race([show(win, size, t, scale), timeout])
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

/** A Part's values as they show now: what its Scene gives, with the edits kc-parts.js took over it. Only the ones it gives are there. */
export function partValues(win: SceneWindow, id: string, own: PartEdit, edit: PartEdit = {}): PartEdit {
  const now: Record<string, unknown> = { ...own }
  for (const name of Object.keys(own)) if (Object.hasOwn(edit, name) && VALUES.get(name)?.[0](edit[name as keyof PartEdit])) now[name] = edit[name as keyof PartEdit]
  try {
    // Times and boxes are taken or refused together, which only the Scene knows.
    const part = (win.PARTS as { id?: unknown; from: unknown; to: unknown; box?: object }[]).find((p) => p.id === id)!
    for (const [name, value] of Object.entries({ from: part.from, to: part.to, ...part.box })) if (Object.hasOwn(own, name) && VALUES.get(name)?.[0](value)) now[name] = value
  } catch {}
  return now
}

/**
 * Gives an open Scene the user's edits, all of them; its next renderAt and window.PARTS have them. Returns what it skipped,
 * a line each. A Scene that takes no values (ADR 0015) stays as it is.
 */
export function setEdits(win: SceneWindow, edits: SceneEdits): string[] {
  try {
    const live = win.kcParts?.live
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
  const c = win.document.getElementById('c')
  if (!c) throw new Error('Scene has no <canvas id="c">')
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
