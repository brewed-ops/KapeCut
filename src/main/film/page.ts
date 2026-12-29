import type { WebContents } from 'electron'
import { FAULTS, type Fault, type FilmList, type Look, type PageAsk, type Seen } from '../../renderer/agent/film'
import { handle } from '../app-sender'

const LONGEST = { look: 8 * 60_000, list: 20_000 } // ms, without those an Export takes: the page waits for it

/**
 * What main asks the page about the film (#118): to draw and check it, or to list what is in it. Only the page can draw a Scene. A page that
 * loads meanwhile (the first Scene came in) is given what still waits.
 */
export function askPage(page: WebContents, stop: () => AbortSignal | undefined, exporting: () => boolean) {
  let count = 0
  const waiting = new Map<number, { ask: PageAsk; done: (answer: unknown) => void }>()
  let errors: { file: string; text: string }[] = []
  handle('film:waiting', () => [...waiting].map(([id, { ask }]) => ({ id, ask })))
  handle('film:answer', (_e, id: unknown, answer: unknown) => waiting.get(Number(id))?.done(answer))
  // An error in a Scene's own script is told to nobody else: the page only sees that the Scene has no renderAt.
  page.on('console-message', ({ level, message, frame }) => {
    const [, file] = /\/project\/([^?]+)\?look=/.exec(frame?.url ?? '') ?? []
    if (level === 'error' && file && errors.length < 50) errors.push({ file: decodeURIComponent(file), text: message.slice(0, 300) })
  })
  const ask = async (what: PageAsk): Promise<unknown> => {
    const stopped = stop()
    if (page.isDestroyed() || stopped?.aborted) return null // one that is stopped already says so to nobody
    const id = ++count
    const slow = new AbortController()
    let left = LONGEST[what.kind]
    const clock = setInterval(() => exporting() || (left -= 1000) > 0 || slow.abort(), 1000)
    const late = AbortSignal.any([slow.signal, ...(stopped ? [stopped] : [])])
    const answer = await new Promise<unknown>((done) => {
      waiting.set(id, { ask: what, done })
      late.addEventListener('abort', () => done(null), { once: true })
      page.send('film:ask', id, what)
    })
    clearInterval(clock)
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
export function withErrors(seen: Seen[], errors: { file: string; text: string }[]): Seen[] {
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
