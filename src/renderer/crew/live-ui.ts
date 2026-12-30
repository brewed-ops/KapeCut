import type { AgentNews } from '../../main/agent-bridge'
import { showWorking } from '../agent/status-ui'
import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { MAX_LISTED } from '../files/kind'
import { menusChanged, provide } from '../menus/commands'
import type { FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { lineStep } from './activity'
import { crew } from './crew-ui'
import { clamp, MEMBERS, type CursorId, type Goal, type Point } from './motion'
import { pageName, short } from './show'
import type { Unsaved } from './unsaved-ui'
import { atCheck, checkSays, heardWork, saysNow, sceneOf, type Check, type Work } from './work'
import { gather, meet, nextBeat, partOf, quiet, savedStep, type Film, type Past, type Step, type Target } from './steps'

const SOON = 120 // ms a save waits for the ones that come with it
const BEAT = 900 // ms between two moves, so a run of saves is a few flights, not a swarm
const QUIET = 10_000 // ms without a step, then the header says so
const STAY = 2000 // ms a cursor stays where it has come to: nobody stands about on the film (#118)
const LOST = 5000 // ms it may take to get there
const MAX_LINES = 200
const NEAR = 14 // px from its place, drift included: it has arrived
const TAG = 74 // px a name tag takes beside its arrow, so on the last clips it stays off the panel next door
const FOLLOWS = 180 // ms in which a hand gets most of the way to the letter that is written
const CALM = 700 // ms the Stage stays on a Scene while KapeCut checks them
const HOLD = 1600 // ms a cursor works the end of a clip it has come to, then it rests there

/** A Step in the log. time: '' for one from before the Project opened, which nobody saw happen. */
type Line = Past & { time: string }
type Rect = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>
type Follow = {
  /** The files the film names now. */
  film(): Film
  /** Where the last save changed a Scene's code, undefined while the Code panel shows another file. */
  code(scene: string): DOMRect | undefined
  /** Each Strip in Project time, and the film's Parts, as the Timeline shows them. */
  rows(): { file: string; start: number; end: number }[]
  /** Where the film shows Scene time t of a Scene, in Project time; NaN while it does not. */
  timeOf(scene: string, t: number): number
  parts(): FilmPart[]
  /** Where a Part's clip is, undefined while the Timeline draws none. */
  clip(part: FilmPart): Rect | undefined
  /** The Scene on the Stage, and its Design size. */
  stage(): { scene?: string; size: Size }
  /** The film plays: nobody is out, all the computer can do is for its pictures. */
  playing(): boolean
  /** Moves the playhead to this Scene, to a moment at which most of it shows. */
  go(scene: string): void
  /** The playhead is on its way through a Scene that came in; stay: it stops there. */
  touring(): boolean
  /** A save is being carried out: the Stage stays with it. */
  carrying(): boolean
  stay(): void
}
/** What the Code panel shows of a page that is being written (code/code-ui.ts). It is there before the film is. */
type Pen = { write(file: string, text: string, over?: string): void; written(file: string): void; bring(file: string): unknown; drop(): void; caret(): DOMRect | undefined; writing(): string | undefined }

/** The middle of what shows of a thing in the box it scrolls in; the box's nearest edge once it is scrolled away. */
function middle(thing: Rect | undefined, box: Element, across = 0.5): Point | undefined {
  const b = box.getBoundingClientRect()
  if (!thing || !b.width || !b.height) return // not on screen
  const [l, r] = [thing.left, thing.right].map((x) => clamp(x, b.left + 4, b.right - 4))
  const [t, m] = [thing.top, thing.bottom].map((y) => clamp(y, b.top + 4, b.bottom - 4))
  return { x: l + (r - l) * across, y: (t + m) / 2 }
}

const inList = (list: string, file: string) => {
  const tile = $(list).querySelector(`:scope > [data-file="${CSS.escape(file)}"]`)
  return tile ? middle(tile.getBoundingClientRect(), $(list)) : undefined
}
/** The tab of a panel that sits behind another: what is on it now is not to be seen. */
const tabOf = (panel: string) => {
  if (!$(panel).classList.contains('behind')) return
  const tab = [...document.querySelectorAll(`[role="tab"][aria-controls="${panel}"]`)].find((t) => t.checkVisibility({ visibilityProperty: true }))
  return tab && middle(tab.getBoundingClientRect(), tab)
}
/** A file's tile: in the Library, or among the Scenes. */
const tile = (file: string) => {
  const listed = $('file-list').querySelector(`:scope > [data-file="${CSS.escape(file)}"]`)
  return (listed && tabOf('files')) ?? inList('file-list', file) ?? inList('scene-list', file)
}

/**
 * The Crew, live: each file the Agent saves (#76) and each line it adds to the activity log (#77) sends a cursor out and
 * adds a line to the Crew log. activity.ts reads the lines, steps.ts says who goes where, crew-ui.ts flies them.
 * opened: which open of the Project this is, so the log outlives the page's own reloads. cursors: whether they fly at
 * all; the log and the header work either way.
 */
export function wireLive(opened: number, cursors: boolean) {
  let follow: Follow = { film: () => ({ scenes: [], audio: [] }), code: () => undefined, rows: () => [], timeOf: () => NaN, parts: () => [], clip: () => undefined, stage: () => ({ size: { w: 1, h: 1 } }), playing: () => false, go: () => {}, touring: () => false, carrying: () => false, stay: () => {} }
  let pen: Pen = { write: () => {}, written: () => {}, bring: () => {}, drop: () => {}, caret: () => undefined, writing: () => undefined }

  let unsaved: Pick<Unsaved, 'hear'> = { hear: () => {} }

  /** The end of a Part's clip, in its own row. Before the Scene has the Part, and with the Lanes hidden: its moment there. */
  const clipEnd = (t: Extract<Target, { on: 'part' }>): Goal | undefined => {
    const part = partOf(follow.parts(), t)
    const lane = $('part-lanes').querySelector(`:scope > [data-lane="${t.lane}"]`)
    const clip = part && follow.clip(part)
    if (clip) {
      const x = Math.max((clip.left + clip.right) / 2, Math.min(clip.right - 6, $('tl-scroll').getBoundingClientRect().right - TAG))
      return middle({ ...clip, left: x, right: x }, $('tl-scroll'))
    }
    const rows = follow.rows()
    const time = part ? part.start : t.at === undefined ? NaN : follow.timeOf(t.scene, t.at)
    const showing = part ? part.scene : rows.findIndex((r) => r.file === t.scene && r.start <= time && time < r.end)
    const i = showing < 0 ? rows.findIndex((r) => r.file === t.scene) : showing
    const strip = $('strips').children[i]?.getBoundingClientRect()
    if (!strip) return tile(t.scene) // not in the film yet
    const x = strip.left + strip.width * (Number.isFinite(time) ? clamp((time - rows[i].start) / (rows[i].end - rows[i].start || 1)) : 0.5)
    const { top, bottom } = lane?.getBoundingClientRect() ?? strip
    const place = middle({ left: x, right: x, top, bottom }, $('tl-scroll'))
    return place && { ...place, clip: part ? undefined : null } // nothing to hold yet: it floats there
  }

  // Asked on every Frame: the Timeline and the lists are drawn anew while a save loads, and scroll.
  // undefined: not there just now. null: no place for it at all, so the cursor stays home.
  const where = (t: Target): Goal | null | undefined => {
    if (t.on === 'part') return clipEnd(t)
    if (t.on === 'box') {
      const [{ scene, size }, stage] = [follow.stage(), $('stage').getBoundingClientRect()]
      const box = scene === t.scene ? partOf(follow.parts(), t)?.box : undefined
      return box && stage.width ? { x: stage.left + ((box.x + box.w * 0.94) / size.w) * stage.width, y: stage.top + ((box.y + box.h * 0.8) / size.h) * stage.height } : null
    }
    if (t.on === 'strip') {
      const strips = [...$('strips').children]
      const name = (el: Element) => el.firstElementChild?.textContent ?? ''
      const el = 'scene' in t ? strips.find((s) => name(s) === t.scene) : (strips.find((s) => !t.newTo.includes(name(s))) ?? strips.find((s) => s.hasAttribute('aria-current')))
      return middle(el?.getBoundingClientRect(), $('tl-scroll'))
    }
    if (t.on === 'code') {
      const lines = follow.code(t.scene)
      return lines ? (tabOf('code') ?? middle(lines, $('code-text'), 0.6)) : tile(t.scene)
    }
    if (t.on === 'sound') return middle($('lanes').querySelector(`[aria-label="${CSS.escape(`${t.file} start`)}"]`)?.getBoundingClientRect(), $('tl-scroll')) ?? tile(t.file)
    if (t.on === 'note') {
      const row = t.n === undefined ? undefined : $('note-list').querySelector(`:scope > [data-n="${t.n}"]`)
      return tabOf('notes') ?? middle(row?.getBoundingClientRect(), $('note-list')) ?? middle($('notes').getBoundingClientRect(), $('notes'))
    }
    return tile(t.file)
  }
  const fly = (id: CursorId, target: Target) => {
    let last: Goal | null = null // kept while the thing is being drawn anew
    let landed = 0
    crew.send(id, () => {
      const now = where(target)
      if (now !== undefined) last = now
      const at = crew.at(id)
      if (!landed && last && last.clip !== null && at && Math.hypot(at.x - last.x, at.y - last.y) < NEAR) {
        landed = performance.now()
        crew.tap(id)
        if (homing.has(id)) stay(id, STAY)
      }
      // At a clip it takes hold and pulls at its end for a moment, as in a Replay build, then it lets go
      return last && target.on === 'part' && last.clip === undefined && landed && performance.now() - landed < HOLD ? { ...last, clip: 'end' } : last
    })
  }

  // At work (#118): while the user's AI has a Run going, a cursor is where that work is and says what it is. Between two things heard it rests there.
  let work: Work | null = null
  let looking: ReturnType<typeof setInterval> | undefined
  const atWork = new Set<CursorId>()
  /** The Strip of the Scene in hand, or its place among those to come; without one, where the next Scene comes. */
  const bench = (w: Work): Goal | null => {
    const box = $('tl-scroll').getBoundingClientRect()
    const strips = [...$('strips').children] as HTMLElement[]
    const file = sceneOf(w, follow.film().scenes)
    const strip = strips.find((el) => el.dataset.file === file && !el.classList.contains('off'))
    const edge = $('timeline').getBoundingClientRect().right
    const on = (r: DOMRect, within: DOMRect): Goal => {
      const [left, right] = [Math.max(r.left, within.left) + 10, Math.min(r.right, within.right) - 12]
      return { x: clamp(left + Math.min((right - left) * 0.5, 90), within.left + 6, within.right - 12), y: r.top + r.height * 0.55, above: true, edge }
    }
    if (strip) return on(strip.getBoundingClientRect(), box)
    const comes = [...document.querySelectorAll<HTMLElement>('#to-come:not([hidden]) > li, #to-come-first:not([hidden]) > li')]
    const next = comes.find((el) => el.dataset.file === w.last) ?? comes[0]
    const panel = $('timeline').getBoundingClientRect()
    if (next) return on(next.getBoundingClientRect(), box.width ? box : panel)
    const r = strips.filter((el) => !el.classList.contains('off')).at(-1)?.getBoundingClientRect()
    if (r && box.width) return { x: Math.min(r.right + 14, box.right - 14), y: r.top + r.height * 0.55, above: true, edge }
    if (!panel.width) return null
    const waits = $('tl-waiting').getBoundingClientRect()
    return { x: panel.left + panel.width * 0.4, y: Math.min(panel.bottom - 30, Math.max(waits.bottom + 24, panel.top + panel.height * 0.6)), edge }
  }
  const toWork = (id: CursorId) => {
    atWork.add(id)
    let tip: (Point & { at: number }) | undefined // the last letter runs along its line many times a second: the hand is where it has been of late, and on it once it stands
    crew.send(id, () => {
      if (!work) return null
      if (id !== 'code') return bench(work)
      const [at, box, now] = [pen.caret(), $('code').getBoundingClientRect(), performance.now()]
      if (!at) return null
      const [x, y] = [clamp(at.x, box.left + 8, box.right - 10), clamp(at.y + 9, box.top + 30, box.bottom - 12)]
      const k = tip ? 1 - Math.exp((tip.at - now) / FOLLOWS) : 1
      tip = { x: tip ? tip.x + (x - tip.x) * k : x, y: tip ? tip.y + (y - tip.y) * k : y, at: now }
      return { x: tip.x, y: tip.y, edge: innerWidth }
    })
  }
  /** Who the work is with now is out, the others go home. One that is at a save just made comes when it is done there. */
  const arrange = (goes = true) => {
    const writes = !!pen.caret()
    const now: CursorId[] = !work || !cursors || follow.playing() ? [] : writes ? ['code'] : follow.touring() ? [] : [work.id]
    for (const id of atWork) {
      if (now.includes(id)) continue
      atWork.delete(id)
      if (!homing.has(id)) (crew.say(id, null), crew.home(id))
    }
    for (const id of now) {
      if (id === 'code' && homing.has(id)) (clearTimeout(homing.get(id)), homing.delete(id)) // what is being written comes before a look back
      if (!atWork.has(id) && !homing.has(id)) toWork(id)
      if (atWork.has(id)) crew.say(id, id === 'code' ? `writing “${short(pageName(pen.writing() ?? ''))}”` : saysNow(work!, Date.now()))
    }
    mark()
    if (goes) steer()
  }
  /** The Scene that is written or checked now is lit on the Timeline. */
  const mark = () => {
    const file = work && cursors ? (work.id === 'review' && work.bench.on === 'scene' ? work.bench.file : work.page?.how === 'writes' ? work.page.file : undefined) : undefined
    for (const el of document.querySelectorAll<HTMLElement>('#strips > [data-file], #to-come > li, #to-come-first > li')) if (el.hasAttribute('data-now') !== (!!file && el.dataset.file === file)) el.toggleAttribute('data-now')
  }

  // The editor goes along with the work (ADR 0022), until the user looks at something else.
  const [aside, again] = [$('follow-ai'), $('follow-ai-again')]
  const kept = (run: number) => `not-following:${run}` // the page reloads for a film's first Scene
  let following = true
  let typed: { file: string; text: string; over?: string } | undefined // the page that is being written, all of it so far
  const wrote = new Set<string>() // those one saw being written
  const seen = (run: number) => `seen-written:${run}` // also before the page reloaded
  const follows = () => !!work && following && cursors
  const steer = () => {
    aside.hidden = !work || !cursors || following
    if (!follows() || follow.playing() || follow.carrying() || !work) return
    if (work.id === 'review' && work.home.on === 'scene') return // a look at what one small change did
    const scene = sceneOf(work, follow.film().scenes)
    if (scene === went) return
    // A check may be through a Scene in no time: the picture does not flicker along
    if (work.id === 'review' && performance.now() - wentAt < CALM) return
    if (scene) follow.go(scene)
    ;[went, wentAt] = [scene, performance.now()]
  }
  let went: string | undefined // where it was taken last: within a Scene the playhead stays
  let wentAt = -Infinity
  const show = () => {
    if (typed && follows() && !follow.playing()) {
      if (!wrote.has(typed.file)) (wrote.add(typed.file), sessionStorage.setItem(seen(work!.run), [...wrote].join('\n')))
      pen.write(typed.file, typed.text, typed.over)
    } else if (!follows() || follow.playing()) pen.drop()
  }
  /** The user does something in the editor: it is theirs, and stays as they have it. */
  const hand = () => {
    if (!follows()) return
    following = false
    sessionStorage.setItem(kept(work!.run), '1')
    follow.stay()
    show()
    arrange()
  }
  again.addEventListener('click', () => {
    if (!work) return
    following = true
    sessionStorage.removeItem(kept(work.run))
    went = undefined
    show()
    arrange()
  })
  const theirs = (e: Event) => {
    const el = e.target instanceof Element ? e.target : null
    if (el?.closest('#main') && !el.closest('#run-bar, #ask-bar')) hand()
  }
  for (const type of ['pointerdown', 'wheel']) addEventListener(type, theirs, { capture: true, passive: true })
  addEventListener('keydown', (e) => {
    if (['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c')) return
    if (e.target === document.body) hand() // Space, an arrow, a key of the film
    else theirs(e)
  }, { capture: true })

  const hear = (news: AgentNews) => {
    const was = work
    work = heardWork(was, news, follow.film().scenes)
    if (work && was?.run !== work.run) [following, typed, went] = [!sessionStorage.getItem(kept(work.run)), undefined, undefined], wrote.clear(), sessionStorage.getItem(seen(work.run))?.split('\n').forEach((f) => wrote.add(f))
    if (news.kind === 'begins') typed = undefined
    if (news.kind === 'types') typed = { file: news.file, over: news.over ?? typed?.over, text: (typed?.file === news.file ? typed.text : '') + news.text }
    if (news.kind === 'types') show()
    if (news.kind === 'does' && news.what === 'writes' && typed && news.file === typed.file) (pen.written(typed.file), (typed = undefined))
    unsaved.hear(work && cursors ? typed : undefined, !work) // the Parts of a page as they are written
    if (!work) return void (clearInterval(looking), (typed = undefined), pen.writing() && !follow.touring() && pen.drop(), arrange())
    if (!was) looking = setInterval(() => arrange(), 300)
    // A page that is saved now is about to be drawn anew: the Stage goes there a moment later, not to the old picture first
    if (news.kind !== 'types') arrange(news.kind !== 'does' || news.what !== 'writes')
    if (!cursors || !work.look || work.look === was?.look) return
    const { id, file } = work.look
    if (!tile(file)) return
    crew.say(id, 'looking')
    out(id, { on: 'tile', file })
  }

  const homing = new Map<CursorId, ReturnType<typeof setTimeout>>()
  const goHome = (id: CursorId) => {
    clearTimeout(homing.get(id))
    homing.delete(id)
    if (atWork.has(id) && cursors) return toWork(id)
    crew.say(id, null)
    crew.home(id)
  }
  /** Home, or back to its work, after so many ms. */
  const stay = (id: CursorId, ms: number) => {
    clearTimeout(homing.get(id))
    homing.set(id, setTimeout(() => goHome(id), ms))
  }
  /** Out to something that was done, for a moment. */
  const out = (id: CursorId, target: Target) => {
    if (follow.playing()) return
    stay(id, LOST)
    fly(id, target)
  }
  provide({
    'live-cursors': {
      run: async () => {
        const was = cursors
        cursors = !was
        if (!cursors) [...homing.keys()].forEach(goHome)
        show()
        arrange()
        menusChanged()
        try {
          cursors = await kapecut.settings.setLiveCursors(!was)
        } catch (e) {
          cursors = was
          $('export-status').textContent = `Could not save Live cursors: ${errorText(e)}`
        }
        menusChanged()
      },
      checked: () => cursors,
    },
  })

  const list = $('crew-list')
  const scroll = $('crew-lines')
  let lines: Line[] = []
  let atEnd = true // scrolled up to read: it stays there
  const toEnd = () => void (atEnd && (scroll.scrollTop = scroll.scrollHeight))
  scroll.addEventListener('scroll', () => {
    if (scroll.clientHeight) atEnd = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 4
  })
  new ResizeObserver(toEnd).observe(scroll) // also when its tab comes to the front
  const log = (more: Line[]) => {
    lines = [...lines, ...more].slice(-MAX_LINES)
    list.append(
      ...more.slice(-MAX_LINES).map(({ member, did, time }) => {
        const row = document.createElement('li')
        row.innerHTML = '<i></i><b></b><span></span><time></time>'
        row.querySelector('i')!.style.background = `var(--crew-${member})`
        for (const [tag, text] of [['b', member], ['span', did], ['time', time]]) row.querySelector(tag)!.textContent = text // a file's name is anyone's: text, never markup
        row.title = did
        return row
      }),
    )
    while (list.children.length > MAX_LINES) list.firstElementChild!.remove()
    $('crew-empty').hidden = lines.length > 0
    toEnd()
  }
  /** Takes a line out of the log again: a save the Agent's own line tells now. */
  const forget = (step: Past) => {
    const i = lines.indexOf(step as Line)
    if (i < 0) return
    lines.splice(i, 1)
    list.children[i].remove()
  }
  const lineOf = (step: Past): Line => ({ ...step, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })

  let read: Promise<unknown> = Promise.resolve() // one read of the activity log at a time
  let pending: Past[] = []
  let done: number[] = [] // the Notes marked done by the saves waiting
  let timer: ReturnType<typeof setTimeout> | undefined
  let working: ReturnType<typeof setTimeout> | undefined
  let moved = -Infinity
  const act = async () => {
    const known = new Set(pending) // what comes while it waits is not in that list yet
    // An Agent's temp file is gone by now, a deleted file too: neither was a save.
    const listed = await kapecut.files.list().catch(() => [])
    const there = new Set(listed)
    const cut = !listed.length || listed.length > MAX_LISTED // unread or cut short: every file counts as there
    await read // the lines from before this open come first
    const steps = nextBeat(pending.filter((s) => known.has(s)))
    pending = pending.filter((s) => !steps.includes(s))
    if (!pending.some((s) => s.file === 'notes.json')) done = []
    const now = gather(steps.filter((s) => s.line || cut || there.has(s.file) || s.file === 'project.json' || s.file === 'notes.json'))
    timer = undefined
    const some = now.lines.length > 0 || Object.keys(now.moves).length > 0
    if (some) moved = performance.now()
    if (pending.length) schedule()
    if (!some) return
    log(now.lines.map(lineOf))
    showWorking(true)
    clearTimeout(working)
    working = setTimeout(() => showWorking(false), QUIET)
    if (!cursors) return
    for (const [id, target] of Object.entries(now.moves) as [CursorId, Target][]) {
      // In a Run the cursor at work is there already, and what was saved is carried out by the show, each Part in its turn
      if (work && (id === 'timeline-scenes' || target.on === 'part' || target.on === 'box' || (target.on === 'tile' && /\.html?$/i.test(target.file)) || (id === 'code' && (follow.touring() || pen.writing())))) continue
      if (work && target.on === 'tile') crew.say(id, `saving “${short(target.file.replace(/^.*\//, ''))}”`)
      if (work && target.on === 'code') crew.say(id, `changed “${short(pageName(target.scene))}”`)
      out(id, target)
    }
  }
  const schedule = () => (timer ??= setTimeout(() => void act(), Math.max(SOON, moved + BEAT - performance.now())))
  /** One thing the Agent did, from any source. */
  const take = (step: Step) => {
    const { step: now, told } = meet({ ...step, at: Date.now() }, [...lines, ...pending])
    pending = pending.map((s) => (told.includes(s) ? quiet(s, [now]) : s))
    told.forEach(forget)
    pending.push(now)
    schedule()
  }
  const saved = (file: string, marked: number[] = []) => {
    done.push(...marked)
    const step = savedStep(file, follow.film(), done)
    if (step) take(step)
  }
  // notes.json comes from main.ts, once it is read: which Notes it marks done says where review goes.
  kapecut.onFileSaved((file, own, copied) => void (own || copied || file === 'notes.json' || saved(file)))

  // The page reloads by itself (Set-up state turning into the editor, a new film size): the log comes back, nothing flies.
  // So does the place in the activity log it was read to, so no line comes twice.
  const key = `crew-log:${opened}`
  let next: number | null = null
  addEventListener('pagehide', () => {
    const kept = [...lines, ...gather(pending).lines.map(lineOf)].map(({ moves: _, ...line }) => line)
    sessionStorage.setItem(key, JSON.stringify({ lines: kept, next }))
  })
  try {
    const old = JSON.parse(sessionStorage.getItem(key) ?? '{}')
    if (Array.isArray(old.lines)) log(old.lines.filter((l: Line) => MEMBERS.includes(l?.member) && [l.did, l.time, l.file].every((s) => typeof s === 'string') && typeof l.at === 'number').map((l: Line) => ({ ...l, moves: {} })))
    if (Number.isSafeInteger(old.next) && old.next >= 0) next = old.next
  } catch {
    // a Scene shares this storage and may have written anything there
  }

  // The lines there before the Project opened fill the log and move nothing; only what is added after them is work.
  const readOn = async () => {
    const first = next === null
    const got = await kapecut.activity.read(next)
    next = got.next
    const steps = got.lines.slice(-MAX_LINES).flatMap((l) => lineStep(l) ?? [])
    if (first) log(steps.map((s) => ({ ...s, at: 0, time: '' })))
    else steps.forEach(take)
  }
  const readMore = () => (read = read.then(readOn).catch((e) => console.warn('[kapecut] The activity log could not be read:', e)))
  void kapecut.agent.onNews(hear).catch((e) => console.error('[kapecut] What your AI does could not be heard:', e))
  kapecut.activity.onAdded(() => void readMore())
  void readMore()

  return {
    /** The editor is up: its film, and its Code panel. */
    follow: (f: Follow) => void (follow = f),
    /** The Code panel, which may be there before the editor is. */
    pen(p: Pen) {
      pen = p
      show()
    },
    /** What shows the Parts of a page that is being written. */
    unsaved: (u: typeof unsaved) => void (unsaved = u),
    follows,
    hand,
    /** The playhead goes through a new Scene now: its code is seen too, quickly when nobody saw it being written. */
    enters(file: string) {
      went = file
      if (!wrote.has(file) && !typed) void pen.bring(file)
      wrote.add(file)
    },
    /** KapeCut checks the film for the AI and is at this Scene. */
    checks(check: Check) {
      if (!work) return
      work = atCheck(work, check, Date.now())
      arrange()
      return checkSays(check)
    },
    /** The Agent saved a file. done: the Notes it marked done, when it is notes.json. */
    saved,
    take,
    /** Whether the user wants them to fly. */
    cursors: () => cursors,
    /** The film begins to play: all go home. Who is at work comes back once it stands still. */
    giveWay() {
      pen.drop()
      arrange()
      ;[...homing.keys()].forEach(goHome)
    },
  }
}
