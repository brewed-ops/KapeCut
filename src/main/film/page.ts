import type { WebContents } from 'electron'
import { FAULTS, type Fault, type FilmList, type Look, type PageAsk, type Seen } from '../../renderer/agent/film'
import type { LookAt, LookJob } from '../../renderer/agent/look-job'
import { handle, tell } from '../app-sender'
import { drawMoments, lookIn, type SceneError } from './look-window'
import type { CutSilences, See, SeenClip } from '../hands/hands'
import { editKey } from '../../renderer/viewer/edits'
import { readEvents } from '../../renderer/viewer/events'
import { projectUrl, type Size } from '../../renderer/viewer/project'

const SIDE = 540 // px, the shorter side of a picture of one Scene
const ANSWERS = 6000 // ms the page gets to hand over what it knows of a Scene: before the first one is in the film there is nobody to ask
const LONGEST = { look: 8 * 60_000, list: 20_000, silences: 170_000 } // ms, without those an Export takes: the page waits for it

/**
 * What main asks the page about the film (#118): to have it checked, or to list what is in it. The page knows what is saved and what the user set by hand,
 * and hands that to a window that draws it (look-window.ts). A page that
 * loads meanwhile (the first Scene came in) is given what still waits.
 */
export function askPage(page: WebContents, stop: () => AbortSignal | undefined, exporting: () => boolean) {
  let count = 0
  const waiting = new Map<number, { ask: PageAsk; done: (answer: unknown) => void; stop: AbortSignal; again?: AbortController; take?: (job: Omit<LookJob, 'look'>) => void }>()
  let errors: SceneError[] = []
  handle('film:waiting', () => [...waiting].map(([id, { ask }]) => ({ id, ask })))
  page.on('destroyed', () => waiting.forEach((w) => w.again?.abort())) // else KapeCut stays open for a window nobody sees
  handle('film:answer', (_e, id: unknown, answer: unknown) => waiting.get(Number(id))?.done(answer))
  handle('film:look', (_e, id: unknown, job) => {
    const asked = waiting.get(Number(id))
    if (asked?.ask.kind !== 'look') return null
    if (asked.take) return asked.take(job as Omit<LookJob, 'look'>), null
    asked.again?.abort() // the page loaded again and asks anew: one check at a time
    asked.again = new AbortController()
    errors = []
    const at = (where: LookAt) => tell(page, 'agent:look', where)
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
      tell(page, 'film:ask', id, what)
    })
    clearInterval(clock)
    over.abort()
    waiting.delete(id)
    if (late.aborted) tell(page, 'film:drop', id)
    return answer
  }
  /** What the page knows of the film, without a check of it. A film whose project.json is broken: why. */
  const jobOf = () =>
    new Promise<Omit<LookJob, 'look'> | { why: string } | null>((done) => {
      if (page.isDestroyed()) return done(null)
      const id = ++count
      const over = (job: Omit<LookJob, 'look'> | { why: string } | null) => {
        clearTimeout(late)
        if (!waiting.delete(id)) return
        tell(page, 'film:drop', id)
        done(job)
      }
      const late = setTimeout(over, ANSWERS, null)
      const what: PageAsk = { kind: 'look', look: { jumps: [], pictures: false } }
      waiting.set(id, { ask: what, stop: new AbortController().signal, take: over, done: (answer) => over(readSeen(answer)?.[0]?.faults[0] ?? null) })
      tell(page, 'film:ask', id, what)
    })
  /** One Scene as it is saved now, in the film or not in it yet. size: of the film, when the page cannot say. */
  const see = async (file: string, times: number[], size: () => Promise<Size | null>, stop: AbortSignal): ReturnType<See> => {
    if (exporting()) return null
    const known = await jobOf()
    if (known && 'why' in known) return { total: null, pictures: [], wrong: [known.why] }
    const film = known?.size ?? (await size())
    if (!film || stop.aborted) return null
    const key = editKey(file)
    const job: LookJob = { fps: 30, platforms: [], audio: [], lengths: {}, ...known, size: film, look: { jumps: [], pictures: false }, strips: [{ file }], effects: [], over: { items: [], edits: {} }, given: { [key]: known?.given[key] ?? { edits: {}, captions: [] } } }
    const wrong: SceneError[] = []
    let seen: Seen[] | null = null
    const pictures = (await lookIn(job, stop, () => {}, (e) => wrong.length < 50 && wrong.push(e), async (page, answer) => {
      seen = readSeen(answer)
      if (!seen?.[0] || seen[0].total === null || seen[0].faults.some((f) => f.kind === 'broken')) return []
      const url = `${projectUrl(file)}?look=${Date.now()}`
      return page.executeJavaScript(`(${drawMoments})(${JSON.stringify({ url, ...film, times, side: SIDE })})`).catch((e) => (wrong.push({ file, text: String(e).slice(0, 300) }), []))
    })) as { time: number; jpeg: string }[] | null
    if (!pictures || !seen) return null
    const [clip] = withErrors(seen, wrong)
    const drawn = pictures.flatMap((p): SeenClip['pictures'] => (typeof p?.time === 'number' && typeof p.jpeg === 'string' && p.jpeg.length < 2 ** 23 ? [{ time: p.time, jpeg: Buffer.from(p.jpeg, 'base64') }] : []))
    return { total: clip.total, pictures: drawn, wrong: [...clip.faults.map((f) => f.why), ...clip.notes] }
  }
  /** Has the page cut the pauses of a clip, by the same rule as its button (#135, ADR 0040). */
  const silences: CutSilences = async (file, step) => {
    const said = await ask({ kind: 'silences', file, step })
    return typeof said === 'string' ? said : null
  }
  return {
    see,
    silences,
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
    ...(typeof s?.total === 'number' && Array.isArray(s.beats) && { beats: readEvents(s.beats, s.total) }),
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
