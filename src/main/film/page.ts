import type { WebContents } from 'electron'
import { FAULTS, type Fault, type FilmList, type Look, type PageAsk, type Seen } from '../../renderer/agent/film'
import type { LookAt, LookJob } from '../../renderer/agent/look-job'
import { handle } from '../app-sender'
import { lookIn, type SceneError } from './look-window'

const LONGEST = { look: 8 * 60_000, list: 20_000 } // ms, without those an Export takes: the page waits for it

/**
 * What main asks the page about the film (#118): to have it checked, or to list what is in it. The page knows what is saved and what the user set by hand,
 * and hands that to a window that draws it (look-window.ts). A page that
 * loads meanwhile (the first Scene came in) is given what still waits.
 */
export function askPage(page: WebContents, stop: () => AbortSignal | undefined, exporting: () => boolean) {
  let count = 0
  const waiting = new Map<number, { ask: PageAsk; done: (answer: unknown) => void; stop: AbortSignal; again?: AbortController }>()
  let errors: SceneError[] = []
  handle('film:waiting', () => [...waiting].map(([id, { ask }]) => ({ id, ask })))
  page.on('destroyed', () => waiting.forEach((w) => w.again?.abort())) // else KapeCut stays open for a window nobody sees
  handle('film:answer', (_e, id: unknown, answer: unknown) => waiting.get(Number(id))?.done(answer))
  handle('film:look', (_e, id: unknown, job: LookJob) => {
    const asked = waiting.get(Number(id))
    if (asked?.ask.kind !== 'look') return null
    asked.again?.abort() // the page loaded again and asks anew: one check at a time
    asked.again = new AbortController()
    errors = []
    const at = (where: LookAt) => page.isDestroyed() || page.send('film:at', where)
    return lookIn({ ...job, look: asked.ask.look }, AbortSignal.any([asked.stop, asked.again.signal]), at, (e) => errors.length < 50 && errors.push(e))
  })
  const ask = async (what: PageAsk): Promise<unknown> => {
    const stopped = stop()
    if (page.isDestroyed() || stopped?.aborted) return null // one that is stopped already says so to nobody
    const id = ++count
    const slow = new AbortController()
    let left = LONGEST[what.kind]
    const clock = setInterval(() => exporting() || (left -= 1000) > 0 || slow.abort(), 1000)
    const late = AbortSignal.any([slow.signal, ...(stopped ? [stopped] : [])])
    const over = new AbortController() // answered: no window is left at work on it
    const answer = await new Promise<unknown>((done) => {
      waiting.set(id, { ask: what, done, stop: AbortSignal.any([late, over.signal]) })
      late.addEventListener('abort', () => done(null), { once: true })
      page.send('film:ask', id, what)
    })
    clearInterval(clock)
    over.abort()
    waiting.delete(id)
    if (late.aborted && !page.isDestroyed()) page.send('film:drop', id)
    return answer
  }
  return {
    async look(look: Look): Promise<Seen[] | null> {
      errors = []
      const seen = readSeen(await ask({ kind: 'look', look }))
      if (!seen) console.error('[kapecut] The film could not be looked at')
      return seen && withErrors(seen, errors)
    },
    async list(): Promise<FilmList | null> {
      const list = await ask({ kind: 'list' })
      return Array.isArray(list) ? (list as FilmList) : null // it only goes to the AI, as text
    },
  }
}

/** The page's answer, checked: a Scene shares its origin. */
export function readSeen(json: unknown): Seen[] | null {
  if (!Array.isArray(json)) return null
  const text = (v: unknown) => String(v ?? '').slice(0, 500)
  const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  return json.slice(0, 200).map((s) => ({
    file: text(s?.file),
    total: typeof s?.total === 'number' ? number(s.total) : null,
    frames: number(s?.frames),
    faults: (Array.isArray(s?.faults) ? s.faults : []).slice(0, 30).filter((f: Fault) => FAULTS.includes(f?.kind)).map((f: Fault) => ({ kind: f.kind, scene: text(f.scene), why: text(f.why) })),
    notes: (Array.isArray(s?.notes) ? s.notes : []).slice(0, 10).map(text),
    jumps: (Array.isArray(s?.jumps) ? s.jumps : []).slice(0, 100).map(number),
    picture: s?.picture instanceof Uint8Array && s.picture.length < 2 ** 23 ? s.picture : null,
  }))
}

/** Each Scene that is broken with the words of its own error, and one that logged an error counts as broken. */
export function withErrors(seen: Seen[], errors: SceneError[]): Seen[] {
  const told = new Set<string>()
  return seen.map((s) => {
    const own = [...new Set(errors.filter((e) => e.file === s.file).map((e) => e.text))].slice(0, 3)
    if (!own.length || told.has(s.file)) return s
    told.add(s.file)
    const why = own.join('; ')
    const at = s.faults.findIndex((f) => f.kind === 'broken')
    if (at < 0) return { ...s, faults: [{ kind: 'broken' as const, scene: s.file, why }, ...s.faults] }
    return { ...s, faults: s.faults.map((f, i) => (i === at && !f.why.includes(why) ? { ...f, why: `${f.why}. ${why}` } : f)) }
  })
}
