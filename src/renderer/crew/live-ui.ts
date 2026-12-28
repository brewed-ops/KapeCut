import { showWorking } from '../agent/status-ui'
import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { MAX_LISTED } from '../files/kind'
import { menusChanged, provide } from '../menus/commands'
import { crew } from './crew-ui'
import { clamp, MEMBERS, type CursorId, type Member, type Point } from './motion'
import { gather, savedStep, type Film, type Step, type Target } from './steps'

const SOON = 120 // ms a save waits for the ones that come with it
const BEAT = 900 // ms between two moves, so a run of saves is a few flights, not a swarm
const QUIET = 10_000 // ms without a step, then a cursor goes home
const MAX_LINES = 200
const NEAR = 14 // px from its place, drift included: it has arrived

type Line = { member: Member; did: string; time: string }
type Rect = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>
type Follow = {
  /** The files the film names now. */
  film(): Film
  /** Where the last save changed a Scene's code, undefined while the Code panel shows another file. */
  code(scene: string): DOMRect | undefined
}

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
const tile = (file: string) => inList('file-list', file) ?? inList('scene-list', file)

/**
 * The Crew, live (#76): each file the Agent saves sends a cursor to it and adds a line to the Crew log. steps.ts says who
 * goes where, crew-ui.ts flies them. opened: which open of the Project this is, so the log outlives the page's own
 * reloads. cursors: whether they fly at all; the log and the header work either way.
 */
export function wireLive(opened: number, cursors: boolean) {
  let follow: Follow = { film: () => ({ scenes: [], audio: [] }), code: () => undefined }

  // Asked on every Frame: the Timeline and the lists are drawn anew while a save loads, and scroll.
  const where = (t: Target): Point | undefined => {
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
    let last: Point | undefined // kept while the thing is being drawn anew
    let landed = false
    crew.send(id, () => {
      last = where(target) ?? last
      const at = crew.at(id)
      if (!landed && last && at && Math.hypot(at.x - last.x, at.y - last.y) < NEAR) {
        landed = true
        crew.tap(id)
      }
      return last ?? null
    })
  }

  const homing = new Map<CursorId, ReturnType<typeof setTimeout>>()
  const goHome = (id: CursorId) => {
    clearTimeout(homing.get(id))
    homing.delete(id)
    crew.home(id)
  }
  provide({
    'live-cursors': {
      run: async () => {
        const was = cursors
        cursors = !was
        if (!cursors) [...homing.keys()].forEach(goHome)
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
  const lineOf = ({ member, did }: Step): Line => ({ member, did, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })

  let pending: Step[] = []
  let done: number[] = [] // the Notes marked done by the saves waiting
  let timer: ReturnType<typeof setTimeout> | undefined
  let working: ReturnType<typeof setTimeout> | undefined
  let moved = -Infinity
  const act = async () => {
    const steps = pending
    // An Agent's temp file is gone by now, a deleted file too: neither was a save.
    const listed = await kapecut.files.list().catch(() => [])
    const there = new Set(listed)
    const cut = !listed.length || listed.length > MAX_LISTED // unread or cut short: every file counts as there
    pending = pending.slice(steps.length)
    done = []
    const now = gather(steps.filter((s) => cut || there.has(s.file) || s.file === 'project.json' || s.file === 'notes.json'))
    timer = undefined
    if (pending.length) schedule()
    if (!now.lines.length) return
    moved = performance.now()
    log(now.lines.map(lineOf))
    showWorking(true)
    clearTimeout(working)
    working = setTimeout(() => showWorking(false), QUIET)
    if (!cursors) return
    for (const [id, target] of Object.entries(now.moves) as [CursorId, Target][]) {
      clearTimeout(homing.get(id))
      homing.set(id, setTimeout(() => goHome(id), QUIET))
      fly(id, target)
    }
  }
  const schedule = () => (timer ??= setTimeout(() => void act(), Math.max(SOON, moved + BEAT - performance.now())))
  /** One thing the Agent did, from any source. */
  const take = (step: Step) => {
    pending.push(step)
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
  const key = `crew-log:${opened}`
  addEventListener('pagehide', () => sessionStorage.setItem(key, JSON.stringify([...lines, ...gather(pending).lines.map(lineOf)])))
  try {
    const old: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    if (Array.isArray(old)) log(old.filter((l) => MEMBERS.includes(l?.member) && [l.did, l.time].every((s) => typeof s === 'string')))
  } catch {
    // a Scene shares this storage and may have written anything there
  }

  return {
    /** The editor is up: its film, and its Code panel. */
    follow: (f: Follow) => void (follow = f),
    /** The Agent saved a file. done: the Notes it marked done, when it is notes.json. */
    saved,
    take,
  }
}
