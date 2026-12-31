import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { FAULTS, MAX_ASK, type Ask, type Fault } from '../../renderer/agent/film'
import { hiddenHome } from '../brief'
import { staysUnder } from '../file-under'
import { forgetCopied, markCopied, readToChange, retried, writeAtomic } from '../owned-writes'

// What KapeCut keeps of a film in the making (#118), all in one hidden folder: how far it is (run.json) and what was asked (asks.json), and
// what it hands the AI (prepare.ts, run.ts). The app writes it, but for hand.json.
export const FILM = '.kapecut/film'

/** A path in that folder. Throws when it leads out of the Project. */
export function filmPath(project: string, file: string) {
  hiddenHome(project)
  const path = join(project, FILM, file)
  if (!staysUnder(project, path)) throw new Error(`${FILM} links outside the Project`)
  return path
}
/** Any file of the hidden home, as the app's own work. */
export async function putFile(path: string, data: string | Uint8Array) {
  await mkdir(join(path, '..'), { recursive: true })
  markCopied(path)
  await writeAtomic(path, data).finally(() => forgetCopied(path))
}
export const putJson = (project: string, file: string, data: object) => putFile(filmPath(project, file), `${JSON.stringify(data, null, 1)}\n`)
/** What a file says, null when there is none or it cannot be read. Anyone can write there: each reader checks what it uses. */
export async function readJson(path: string): Promise<unknown> {
  try {
    const text = await retried(() => readFile(path, 'utf8'))
    return text.length < 2 ** 22 ? JSON.parse(text) : null
  } catch {
    return null // none yet, or not readable
  }
}

/** The fields of what readJson gave: none when it is no object. */
export const fieldsOf = (json: unknown) => (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>

/** Whether the film surely has no Scenes yet: a project.json that cannot be read may have some. */
export async function noScenes(project: string) {
  const file = join(project, 'project.json')
  const json = await readJson(file)
  if (json === null) return !existsSync(file)
  const { scenes } = fieldsOf(json)
  return !scenes || (Array.isArray(scenes) && !scenes.length)
}
/** The film's size, null while project.json does not say. */
export async function sizeOf(project: string): Promise<{ w: number; h: number } | null> {
  const { w, h } = fieldsOf(fieldsOf(await readJson(join(project, 'project.json'))).size)
  return typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0 ? { w, h } : null
}
/** The files of the Scenes in the film now, none while project.json cannot be read. */
export async function scenesNow(project: string): Promise<string[]> {
  const list = fieldsOf(await readJson(join(project, 'project.json'))).scenes
  return Array.isArray(list) ? list.map((s) => (typeof s === 'string' ? s : s?.file)).filter((f): f is string => typeof f === 'string') : []
}

/**
 * step: what is to be done next with the whole film: made, looked at, or nothing. left: the user closed it half made, and wants it as it is. changed: a small change was made and
 * not looked at yet. faults: what was wrong when it was last looked at to the end, so what a change broke is known from what was there before.
 */
export type State = { step: 'film' | 'look' | 'done' | 'left'; faults: Fault[]; changed?: boolean }
/** null: no film was begun. Throws when that cannot be read, as a film that is there would be made anew. */
export async function readState(project: string): Promise<State | null> {
  const json = await readToChange(filmPath(project, 'run.json'), 2 ** 22)
  const step = (['film', 'look', 'done', 'left'] as const).find((s) => s === json?.step)
  if (!json || !step) return null
  const faults = (Array.isArray(json.faults) ? json.faults : []).filter((f: Fault) => FAULTS.includes(f?.kind) && typeof f.scene === 'string' && typeof f.why === 'string')
  return { step, faults, ...(json.changed === true && { changed: true }) }
}
export const putState = (project: string, state: State) => putJson(project, 'run.json', { version: 1, ...state })

/** What waits for the AI in a folder that is not open yet, the first of it. */
export async function waitingAsk(project: string): Promise<string | undefined> {
  try {
    const { asks } = fieldsOf(await readJson(filmPath(project, 'asks.json')))
    return Array.isArray(asks) ? asks.find((a) => typeof a?.text === 'string' && a.text && a.state !== 'done')?.text : undefined
  } catch {} // it leads out of the folder: opening it says so
}

const KEPT = 100
/** What was asked for on one Project, oldest first. Throws when that cannot be read, as the next save would lose it. A change that was at work when KapeCut closed waits again. */
export async function openAsks(project: string, changed: (all: Ask[]) => void) {
  const json = existsSync(join(project, FILM)) ? await readToChange(filmPath(project, 'asks.json'), 2 ** 22) : null
  let all: Ask[] = (Array.isArray(json?.asks) ? (json.asks as Ask[]) : []).flatMap((a, i) => {
    if (typeof a?.text !== 'string' || !a.text) return []
    return [{ id: i + 1, text: a.text.slice(0, MAX_ASK), at: Number(a.at) || 0, state: a.state === 'done' ? ('done' as const) : ('waiting' as const), ...(typeof a.answer === 'string' && { answer: a.answer }), ...(typeof a.made?.said === 'string' && { made: { said: a.made.said, fit: Array.isArray(a.made.fit) ? a.made.fit.filter((f) => typeof f === 'string') : [] } }), ...(typeof a.scene === 'string' && { scene: a.scene }), ...(Number.isFinite(a.sceneTime) && { sceneTime: a.sceneTime }), ...(typeof a.picked === 'string' && { picked: a.picked }) }]
  })
  let writing: Promise<unknown> = Promise.resolve()
  const save = () => {
    const now = all
    changed(now)
    writing = writing.catch(() => {}).then(() => putJson(project, 'asks.json', { version: 1, asks: now }))
    return writing
  }
  return {
    all: () => all,
    next: () => all.find((a) => a.state === 'waiting'),
    add(ask: Pick<Ask, 'text' | 'scene' | 'sceneTime' | 'picked'>) {
      const id = Math.max(0, ...all.map((a) => a.id)) + 1
      // The oldest that are done go first: one that waits is never lost.
      const over = all.filter((a) => a.state === 'done').slice(0, Math.max(0, all.length + 1 - KEPT))
      all = [...all.filter((a) => !over.includes(a)), { id, at: Date.now(), state: 'waiting', ...ask }]
      return save()
    },
    change(id: number, to: Partial<Ask>) {
      all = all.map((a) => (a.id === id ? { ...a, ...to } : a))
      return save()
    },
    /** The user takes one back that is not begun yet. */
    drop(id: number) {
      all = all.filter((a) => a.id !== id || a.state !== 'waiting')
      return save()
    },
    /** The user wants the film as it is: what still waits is not made, and stays to be read. */
    leave() {
      all = all.map((a) => (a.state === 'waiting' ? { ...a, state: 'done', answer: a.made ? `${a.made.said} Its voice was not made.`.trim() : 'Not made: you left the film as it was.' } : a))
      return save()
    },
    saved: () => writing.catch(() => {}),
  }
}
export type Asks = Awaited<ReturnType<typeof openAsks>>
