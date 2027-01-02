import { atKey, type AheadAnswer, type AheadKept } from './ahead-job'

// The film drawn ahead for Play (ADR 0025): a small picture of each Frame of a Scene this computer cannot draw in time. This decides what is drawn next and
// what is kept; a hidden window draws (ahead-page.ts) and main.ts shows. A picture is kept under all it was drawn from, so one that is old is not found.

/** One moment a Frame shows; a join shows two. scene: the Strip's place. at: Scene time. */
export type Moment = { scene: number; file: string; at: number }
/** What a Scene is drawn from now. v: its page, another number each time that is opened again. given: all the page around it gives it. */
type State = { v: number; given: string }

/** What a Frame is shown from. */
type Drawn<Picture> = { frame: number; pictures: Picture[] }

type Options<Picture> = {
  fps: number
  /** Bytes to keep at most. */
  most: number
  /** ms a film has to stay as it is before it is drawn: a drag changes it all the time. */
  settle: number
  /** Another object each time the Strips lie differently. */
  film: () => object
  frames: () => number
  moments: (f: number) => Moment[]
  /** undefined: the Scene is not open. */
  state: (file: string) => State | undefined
  now: () => { frame: number; speed: number; loop?: { from: number; to: number } }
  /** For the window that draws (AheadAsk); null: not now. */
  piece: () => number | null
  /** quick: a smaller picture, which is there sooner. null: it did not answer. */
  ask: (what: { file: string; v: number; given: string; piece: number; quick: boolean } & ({ at: number } | { judge: number[] })) => Promise<AheadAnswer | null>
  /** What is on disk of a Scene as it is now, from when it was drawn before; null: nothing. */
  kept?: (what: { file: string; given: string }) => Promise<AheadKept | null>
  keep: (bytes: Uint8Array<ArrayBuffer>) => Picture
  /** Nothing is left to draw. */
  close: () => void
}

const AT_ONCE = 2 // one is drawn while the next waits there already
export const LATE = 1 / 3 // s: how old the picture on the Stage may be while the newest is on its way
const DISK = 1000 // ms it waits for what is on disk before it draws: a long clip is read through first
const HELD = 250 // ms until it asks again whether it may
const SOON = 2 // s of film
const FOLLOWS = 1 // s of film from one picture to the next that a clip is read on for, and not from a keyframe again
const SPARE = 2 * 2 ** 20 // bytes over the most that are thrown away at once, as finding out which goes through the whole film
const SAMPLES = 0.25 // s between the moments a Scene is judged by
const MOST_SAMPLES = 24
const AHEAD = 0.8 // of the film's length: what is left to draw is done before it is played

export function createAhead<Picture>(o: Options<Picture>) {
  const kept = new Map<string, { picture: Picture; bytes: number; page: string; quick?: boolean }>()
  const failed = new Set<string>() // moments that cannot be drawn
  const verdicts = new Map<string, 'light' | 'heavy' | 'no'>() // by page
  const rough = new Set<string>() // pages found heavy by how long a small picture takes, which says less
  const under = new Set<string>() // on their way
  let bytes = 0
  let each = 0 // ms a picture takes, about, when it follows the one before
  let jump = 0 // ms the last one took that did not
  let last: number | undefined // the Frame that was asked for last
  let working: Promise<void> | undefined
  let waiting: (() => void)[] = []

  const numbers = new Map<string, number>() // for what is given, which may be long
  const numberOf = (given: string) => numbers.get(given) ?? (numbers.set(given, numbers.size), numbers.size - 1)
  const pageOf = (file: string, s: State) => `${file}\n${s.v}`
  const keyAt = (file: string, at: string, s: State) => `${pageOf(file, s)}\n${at}\n${numberOf(s.given)}`
  const keyOf = (m: Moment, s: State) => keyAt(m.file, atKey(m.at), s)

  let laid: { film: object; all: Moment[][]; files: string[] } | undefined
  /** The moments of every Frame, worked out once for each way the Strips lie. */
  const all = () => {
    const film = o.film()
    if (laid?.film !== film) {
      const all = Array.from({ length: o.frames() }, (_, f) => o.moments(f))
      laid = { film, all, files: [...new Set(all.flat().map((m) => m.file))] }
    }
    return laid.all
  }
  /** Asks for the state of each Scene once in a pass. */
  const reader = () => {
    const seen = new Map<string, State | undefined>()
    return (file: string) => (seen.has(file) ? seen.get(file) : (seen.set(file, o.state(file)), seen.get(file)))
  }

  /** Every Frame, the one that is needed first at the front. */
  const order = function* () {
    const n = all().length
    const { frame, speed, loop } = o.now()
    const way = speed < 0 ? -1 : 1
    // What plays now is there or too late: it begins with what can still be in time.
    const first = (ms: number) => frame + way * (1 + Math.floor((ms * o.fps) / 1000))
    const on = last === undefined ? NaN : way * (last - frame) // Frames from the playhead to the last one asked for
    let from = speed ? first(Math.abs(on) <= SOON * o.fps ? each * AT_ONCE : Math.max(each * AT_ONCE, jump)) : frame // from a little behind a clip is read on, which is no jump
    // And it goes on from there: what a picture takes is another with each, and one step back in a clip costs more than twenty on, which made all that came after late too.
    if (speed && on <= SOON * o.fps && way * (last! - from) > 0) from = last!
    const round = (at: number, low: number, count: number) => low + ((((at - low) % count) + count) % count)
    if (loop && loop.to > loop.from) for (let i = 0; i < loop.to - loop.from; i++) yield round(from + way * i, loop.from, loop.to - loop.from)
    for (let i = 0; i < n; i++) yield round(from + way * i, 0, n)
  }
  type Want = { m: Moment; s: State; key: string; page: string }
  let keyed: { film: object; is: (State | undefined)[]; all: Want[][]; pages: Map<string, Want> } | undefined
  /** The same with what each is kept under, worked out once for each state the film is in. It is asked for with every picture, so it goes through the film only then. */
  const wants = () => {
    const state = reader()
    all()
    const is = laid!.files.map(state)
    if (keyed?.film !== laid!.film || keyed.is.some((was, i) => was?.v !== is[i]?.v || was?.given !== is[i]?.given)) {
      const of = (m: Moment) => { const s = state(m.file); return s ? [{ m, s, key: keyOf(m, s), page: pageOf(m.file, s) }] : [] }
      const frames = all().map((ms) => ms.flatMap(of))
      keyed = { film: laid!.film, is, all: frames, pages: new Map(frames.flat().map((w) => [w.page, w])) }
      clean()
      since = performance.now()
    }
    return keyed.all
  }
  let since = 0 // when the film last changed

  const looked = new Set<string>() // each state of a page that was looked up on disk
  const looking = new Set<string>() // the pages of those that are not there yet
  /** What was drawn of these Scenes before. A page that is new at once, else once the film stays as it is. */
  const lookUp = (settled: boolean) => {
    const found: Promise<void>[] = []
    if (!o.kept) return found
    for (const { m, s, page } of keyed!.pages.values()) {
      const [now, first] = [`${page}\n${numberOf(s.given)}`, `${page}\n`]
      if (looked.has(now) || (!settled && looked.has(first))) continue
      looked.add(now).add(first)
      looking.add(page)
      const late = setTimeout(() => looking.delete(page), DISK)
      const take = (was: AheadKept | null) => {
        if (!was || o.state(m.file)?.v !== s.v) return // saved since
        if (!verdicts.has(page) || rough.delete(page)) verdicts.set(page, was.light ? 'light' : 'heavy')
        for (const { at, bytes: data } of was.pictures) {
          const key = keyAt(m.file, at, s)
          if (kept.has(key)) drop(key)
          kept.set(key, { picture: o.keep(data), bytes: data.length, page })
          bytes += data.length
        }
        trim()
      }
      found.push(o.kept({ file: m.file, given: s.given }).then(take).catch(() => {}).finally(() => (clearTimeout(late), looking.delete(page))))
    }
    return found
  }
  /** What is to be drawn, in order; nothing of a Scene that is light. */
  const wanted = function* (frames: Want[][]) {
    for (const f of order())
      for (const w of frames[f] ?? []) {
        const verdict = verdicts.get(w.page)
        if (verdict === undefined || verdict === 'heavy') yield { ...w, judged: !!verdict, f }
      }
  }
  /** A Scene that plays soon and is not known yet comes first: its page is open by the time its pictures are due. */
  const unknown = (frames: Want[][]) => {
    let n = 0
    for (const f of order()) {
      for (const w of frames[f] ?? []) if (!verdicts.has(w.page) && !under.has(w.page) && !looking.has(w.page)) return { ...w, judged: false }
      if (++n >= SOON * o.fps) return
    }
  }
  const next = (frames: Want[][]) => {
    const first = unknown(frames)
    if (first) return first
    if (rough.size && !o.now().speed)
      for (const w of keyed!.pages.values()) if (rough.has(w.page)) return under.has(w.page) ? undefined : { ...w, judged: false }
    let before = 0 // of what is kept and comes sooner
    let small: ReturnType<typeof wanted> extends Generator<infer W> ? W | undefined : never
    const passed = new Set<string>()
    for (const w of wanted(frames)) {
      const have = kept.get(w.key)
      if (have) {
        if (!passed.has(w.key)) (passed.add(w.key), (before += have.bytes))
        if (before >= o.most) break
        if (have.quick && !failed.has(w.key) && !under.has(w.key) && !looking.has(w.page)) small ??= w
        continue
      }
      if (failed.has(w.key) || under.has(w.key) || looking.has(w.page)) continue
      if (!w.judged) {
        if (under.has(w.page)) return // drawn as soon as that is known
        return w
      }
      const usual = kept.size ? bytes / kept.size : 0
      if (before + usual > o.most) break
      return w
    }
    return o.now().speed ? undefined : small // all are there: the small ones again as they should be, once the film stands still
  }
  const drop = (key: string) => ((bytes -= kept.get(key)!.bytes), kept.delete(key))
  /** Down to what may be kept: first what the film does not show now, then what plays last. */
  const trim = () => {
    if (bytes <= o.most + Math.min(SPARE, o.most / 100)) return
    const soon = [...new Set([...wanted(wants())].map((w) => w.key))].filter((key) => kept.has(key))
    const now = new Set(soon)
    for (const key of [...kept.keys()].filter((k) => !now.has(k)).concat(soon.reverse())) {
      if (bytes <= o.most) return
      drop(key)
    }
  }
  /** Pictures of a page that was opened again are of no use any more. One that left the film may come back with an undo. */
  const clean = () => {
    const pages = new Set(keyed!.pages.keys())
    const files = new Set([...pages].map((page) => page.split('\n')[0]))
    const gone = (page: string) => files.has(page.split('\n')[0]) && !pages.has(page)
    for (const [key, { page }] of kept) if (gone(page)) drop(key)
    for (const [page, verdict] of [...verdicts].filter(([page]) => gone(page))) {
      verdicts.delete(page)
      rough.delete(page)
      if (verdict !== 'heavy') continue
      // One that was heavy and was saved is so still, most likely: its pictures come at once, and it is asked about once the film stands still.
      for (const now of pages) if (now.split('\n')[0] === page.split('\n')[0] && !verdicts.has(now)) (verdicts.set(now, 'heavy'), rough.add(now))
    }
    for (const key of looked) if (gone(key.split('\n', 2).join('\n'))) looked.delete(key)
    for (const key of failed) if (gone(key.split('\n', 2).join('\n'))) failed.delete(key)
  }

  let lastEnd = 0
  const one = async ({ m, s, key, page, judged, f }: Want & { judged: boolean; f?: number }) => {
    const step = f === undefined || last === undefined ? NaN : (o.now().speed < 0 ? -1 : 1) * (f - last)
    const follows = step >= 0 && step <= FOLLOWS * o.fps
    if (judged) last = f
    const mark = judged ? key : page
    under.add(mark)
    try {
      const from = performance.now()
      const quick = !!o.now().speed // while it plays, being there counts
      const answer = await o.ask({ file: m.file, ...s, piece: o.piece() ?? 0, quick, ...(judged ? { at: m.at } : { judge: samples(m.file) }) })
      if (!judged) {
        const verdict = !answer || 'no' in answer ? 'no' : 'light' in answer && answer.light ? 'light' : 'heavy'
        rough.delete(page)
        if (verdict === 'heavy' && quick) rough.add(page)
        if (verdict !== 'heavy') for (const [key, { page: of }] of kept) if (of === page) drop(key) // it was found heavy before, and is not
        return void verdicts.set(page, verdict)
      }
      if (!answer) return void verdicts.set(page, 'no') // it hangs: never asked again
      if (!('picture' in answer)) return void failed.add(key)
      const end = performance.now()
      const took = end - Math.max(from, lastEnd) // it waited for the one before
      lastEnd = end
      if (!follows) jump = took
      else each = each ? each * 0.9 + Math.min(took, each * 4) * 0.1 : took // one that was held up says little
      if (kept.has(key)) drop(key)
      kept.set(key, { picture: o.keep(answer.picture), bytes: answer.picture.length, page, quick })
      bytes += answer.picture.length
      trim()
    } catch {
      judged ? failed.add(key) : (rough.delete(page), verdicts.set(page, 'no'))
    } finally {
      under.delete(mark)
    }
  }
  const samples = (file: string) => {
    const ats = [...new Set(all().flat().filter((m) => m.file === file).map((m) => m.at))].sort((a, b) => a - b)
    const step = Math.max(1, Math.round(SAMPLES * o.fps), Math.ceil(ats.length / MOST_SAMPLES))
    return ats.filter((_, i) => i % step === 0)
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const work = async () => {
    const flights = new Set<Promise<void>>()
    const reads = new Set<Promise<void>>()
    for (;;) {
      const frames = wants()
      const left = since + o.settle - performance.now()
      const may = o.piece() !== null
      for (const read of lookUp(left <= 0)) {
        const one: Promise<void> = read.finally(() => reads.delete(one))
        reads.add(one)
      }
      while (may && left <= 0 && flights.size < AT_ONCE) {
        const w = next(frames)
        if (!w) break
        const flight: Promise<void> = one(w).finally(() => flights.delete(flight))
        flights.add(flight)
      }
      if (waiting.length && soon(frames)) tell()
      if (flights.size || reads.size) await Promise.race([...flights, ...reads, ...(reads.size ? [sleep(HELD)] : [])]) // a long read keeps nobody
      else if (left > 0) await sleep(left)
      else if (!may && next(frames)) await sleep(HELD)
      else return
    }
  }
  const look = () => {
    working ??= work().finally(() => {
      working = undefined
      o.close()
      tell()
    })
  }
  /** What is left is drawn sooner than it plays. */
  const soon = (frames: Want[][]) => {
    const left = new Set<string>()
    for (const w of wanted(frames)) {
      if (!w.judged) return false
      if (!kept.has(w.key) && !failed.has(w.key)) left.add(w.key)
    }
    return !left.size || (each > 0 && left.size * each <= AHEAD * 1000 * (all().length / o.fps))
  }
  const tell = () => {
    const all = waiting
    waiting = []
    for (const done of all) done()
  }

  return {
    /** Something may be different: it sees what there is to draw. */
    look,
    /**
     * The pictures of Frame f, or of the last one before it that has them, when that is a moment ago in the same Strip; then those of the Frames `more`, where
     * there are any. way: 1 as the film plays, -1 backward. found: undefined when there is none for now.
     */
    near(f: number, way: 1 | -1, more: readonly number[] = []): { found?: Drawn<Picture>; others: Drawn<Picture>[] } {
      const [frames, state] = [all(), reader()]
      const of = (frame: number) => {
        const have = (frames[frame] ?? []).map((m) => { const s = state(m.file); return s && kept.get(keyOf(m, s)) })
        return have.length && have.every((h) => !!h) ? [{ frame, pictures: have.map((h) => h!.picture) }] : []
      }
      const others = more.flatMap(of)
      const scene = frames[f]?.[0]?.scene
      for (let i = 0; i <= LATE * o.fps && frames[f - way * i]?.[0]?.scene === scene; i++) {
        const [found] = of(f - way * i)
        if (found) return { found, others }
      }
      return { others }
    },
    /** Seconds the film goes on from Frame f with a picture for each Frame that needs one, as far as `most`. */
    reserve(f: number, way: 1 | -1, most: number) {
      const [frames, state] = [all(), reader()]
      let n = 0
      for (; n < most * o.fps; n++) {
        const ms = frames[f + way * (n + 1)]
        if (!ms) return most // the film ends before
        if (!ms.every((m) => { const s = state(m.file); return s && (kept.has(keyOf(m, s)) || verdicts.get(pageOf(m.file, s)) === 'light') })) break
      }
      return n / o.fps
    },
    /** The picture of Frame f is not there, but it is being drawn or will be. slow: its Scene, drawing itself, was not in time, so one that is not known yet is taken for heavy. */
    comes(f: number, slow = false) {
      const state = reader()
      if (o.piece() === null) return false
      return !!all()[f]?.length && all()[f].every((m) => {
        const s = state(m.file)
        return !!s && (verdicts.get(pageOf(m.file, s)) ?? (slow ? 'heavy' : '')) === 'heavy' && !failed.has(keyOf(m, s))
      })
    },
    /** Its pictures are there or on their way, as far as is known. */
    draws(file: string) {
      const s = o.state(file)
      const verdict = s && verdicts.get(pageOf(file, s))
      return verdict === undefined || verdict === 'heavy'
    },
    /** It was found out whether it needs pictures. */
    knows(file: string) {
      const s = o.state(file)
      return !!s && verdicts.has(pageOf(file, s))
    },
    bytes: () => bytes,
    /** Nothing is left to draw. */
    idle: async () => {
      while (working) await working
    },
    /** The film would play in time from here on, or never will. */
    ready: () => (look(), new Promise<void>((done) => waiting.push(done))),
  }
}
