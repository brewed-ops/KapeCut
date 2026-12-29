import { $ } from '../dom'
import type { PartEdit, SceneEdits } from '../viewer/edits'
import { fullColour, partsOn, type FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { frameAt } from '../viewer/project-time'
import { changesOf, keyed, renamed, type FilmNow, type PartNow } from './changes'
import { crew, type Turn } from './crew-ui'
import type { Look } from './draw'
import { boxOf, type Box } from './load'
import { MEMBERS, type CursorId, type Goal, type Member } from './motion'
import { createShow, pageName, type Drawn, type Lane, type Shown, type Thing } from './show'

/** What the Timeline has laid out, in its own order: a block per Strip, per Part it draws and per sound that is no clip's voice. */
export type Laid = { /** The user drags something of it, so it is not laid out anew yet. */ held: boolean; px: number; track: HTMLElement; strips: HTMLElement[]; parts: { part: FilmPart; el: HTMLElement }[]; sounds: { sound: Sound; el: HTMLElement }[] }
type Row = { file: string; start: number; end: number; from?: number; speed?: number; hold?: number; off?: boolean; error?: string; thumb?: string }
export type Sound = { file: string; start: number; from?: number; to?: number; volume?: number; muted?: boolean }
type Film = {
  size: Size
  fps: number
  rows(): Row[]
  parts(): readonly FilmPart[]
  /** A Part's own values with the hand edits over them; undefined for one that has none, or that goes along points. */
  values(part: FilmPart): PartEdit | undefined
  laid(): Laid
  /** The Strip and the time the Stage shows, null unless that is one Scene standing still. */
  standing(): { scene: number; time: number } | null
  /** Has the Scene on the Stage draw these Parts with other values; null: its own again. False when it cannot at once. */
  overlay(edits: SceneEdits | null): boolean
  /** Keeps the picture of now over the Stage. Returns what takes it off. */
  cover(): () => void
}
/** The film as it was before a save. */
export type Before = { film: FilmNow; things: Map<string, Thing>; uncover: () => void }

const LINGER = 1.1 // s a cursor stays where it let go, before it is called elsewhere
const SLOW = 11 // ms a Scene may take to draw with the show; one that needs more shows its own picture
const COVERED = 600 // ms the old picture may stay once the new film is there
const HAIR = 0.25
const { abs, max, min } = Math
const said = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Where an element lies in the track, by its layout: what a show moved it by does not count. */
function boxIn(el: HTMLElement, track: HTMLElement): Box {
  let [x, y] = [parseFloat(el.style.left) || 0, el.offsetTop]
  for (let p = el.offsetParent as HTMLElement | null; p && p !== track; p = p.offsetParent as HTMLElement | null) (x += p.offsetLeft), (y += p.offsetTop)
  return { l: x, r: x + (parseFloat(el.style.width) || el.offsetWidth), t: y, b: y + el.offsetHeight }
}

/**
 * The Crew carries out what a save changed (#118): show.ts says how, this finds the things in the window and draws them. A thing
 * of the Timeline is its own element, moved by a transform; what flies over the panels is drawn on the Crew's canvas; a piece of
 * the picture is drawn by its Scene itself, given other values. With no show nothing here runs.
 */
export function wireShow(o: Film) {
  let things = new Map<string, Thing>()
  let els = new Map<string, HTMLElement>()
  let px = 0
  let film: FilmNow = { strips: [], parts: [], sounds: [] }
  let old = new Map<string, PartNow>()
  let running = false
  let overlaid = '' // the values the Stage has now
  let slow = 0
  let uncover: (() => void) | undefined
  let coverBy = 0
  const touched = new Set<HTMLElement>()
  let words: Partial<Record<CursorId, string>> = {} // what each said last in this show: it says so until it is called elsewhere
  const linger = new Map<CursorId, { goal: Goal; left: number }>()
  const pictures = new Map<string, HTMLImageElement>()

  const status = Object.assign(document.createElement('p'), { id: 'crew-says', role: 'status' })
  document.body.append(status)

  /** The film as the page has it now. A Scene that does not open says nothing of its Parts. */
  const filmNow = (): FilmNow => {
    const rows = o.rows()
    const names = keyed(rows, (r) => r.file)
    const parts = o.parts().filter((p) => !rows[p.scene]?.error)
    const keys = keyed(parts, (p) => (p.id ? `${names[p.scene]} #${p.id}` : `${names[p.scene]} ${p.lane} ${p.label}`))
    const sounds = o.laid().sounds.map(({ sound }) => sound) // those the Timeline shows: a new one is read first
    const heard = keyed(sounds, (s) => s.file)
    return {
      strips: rows.map(({ file, start, end, from, speed, hold, off }, i) => ({ key: names[i], file, start, end, from, speed, hold, off })),
      parts: parts.map((p, i) => ({ key: keys[i], strip: names[p.scene], file: p.file, id: p.id, lane: p.lane, label: p.label, from: p.from, to: p.to, color: p.color && fullColour(p.color), box: p.box, values: o.values(p) })),
      sounds: sounds.map(({ file, start, from, to, volume = 1, muted }, i) => ({ key: `sound ${heard[i]}`, file, start, from, to, volume, muted })),
    }
  }
  /** Finds the blocks of the Timeline as it is laid out now. */
  const look = (now: FilmNow) => {
    const { track, strips, parts, sounds, ...laid } = o.laid()
    px = laid.px
    const rows = o.rows()
    const drawable = o.parts().filter((p) => !rows[p.scene]?.error)
    const nameOf = new Map(drawable.map((p, i) => [p, now.parts[i]]))
    things = new Map()
    els = new Map()
    const add = (key: string, lane: Lane, label: string, el: HTMLElement | undefined, more: Partial<Thing> = {}) => {
      if (!el || !key) return
      els.set(key, el)
      things.set(key, { key, lane, label: said(label), box: boxIn(el, track), ...more })
    }
    now.strips.forEach((s, i) => !s.off && add(s.key, 'strip', strips[i]?.firstElementChild?.textContent ?? pageName(s.file), strips[i], { picture: rows[i].thumb }))
    for (const { part, el } of parts) {
      const it = nameOf.get(part)
      if (it) add(it.key, it.lane, it.label, el, { strip: it.strip })
    }
    sounds.forEach(({ el }, i) => add(now.sounds[i].key, 'sound', now.sounds[i].file, el))
  }

  const scroll = $('tl-scroll')
  const stageBox = () => {
    const on = o.standing()
    const r = on && $('stage').getBoundingClientRect()
    return on && r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height, k: r.width / o.size.w } : null
  }
  let [stageNow, trackNow, scrollNow] = [null as ReturnType<typeof stageBox>, { x: 0, y: 0 }, new DOMRect()]
  /** Where things are in the window, once a Frame and before anything of it is changed. */
  const measure = () => {
    const track = $('tl-track').getBoundingClientRect()
    trackNow = { x: track.left, y: track.top }
    scrollNow = scroll.getBoundingClientRect()
    stageNow = stageBox()
  }
  const onStage = () => {
    const on = o.standing()
    if (!on) return new Map<string, PartNow>()
    const here = new Set(partsOn(o.parts(), frameAt(on.time, o.fps)).filter((p) => p.scene === on.scene).map((p) => `${p.lane} ${p.id ?? ''} ${p.label} ${p.from}`))
    const strip = film.strips[on.scene]?.key
    return new Map(film.parts.filter((p) => p.strip === strip && here.has(`${p.lane} ${p.id ?? ''} ${p.label} ${p.from}`)).map((p) => [p.key, p]))
  }
  let inPicture = new Map<string, PartNow>()
  let pictureOf = ''

  const show = createShow({
    track: () => trackNow,
    thing: (key) => things.get(key),
    stage: () => stageNow,
    shown: (key): Shown | undefined => {
      const part = inPicture.get(key)
      return part && { part, live: !!part.values && slow < 3 }
    },
    tile: (file) => {
      const list = $('scene-list')
      const [tile, box] = [list.querySelector(`:scope > [data-file="${CSS.escape(file)}"]`)?.getBoundingClientRect(), list.getBoundingClientRect()]
      if (!tile || !list.checkVisibility({ visibilityProperty: true }) || tile.top < box.top - 4 || tile.bottom > box.bottom + 4) return
      return { l: tile.left, r: tile.right, t: tile.top, b: tile.bottom }
    },
    swatch: (colour) => {
      const el = [...$('swatches').children].find((li) => li.getAttribute('title')?.endsWith(fullColour(colour)))
      const r = el?.checkVisibility({ visibilityProperty: true }) ? el.getBoundingClientRect() : undefined
      return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined
    },
    seat: () => {
      const r = $('crew-dock').getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    cursor: crew.body,
    load: crew.load,
    tap: crew.tap,
    still: crew.still,
  })

  /** A block of the Timeline as its load has it: moved from where it is laid out, never laid out elsewhere. */
  const paintThing = (key: string, d: Drawn) => {
    const [el, load] = [els.get(key), crew.load(key)]
    const rest = things.get(key)?.box
    if (!el || !rest) return
    touched.add(el)
    if (d.as === 'card') return void (el.style.visibility = 'hidden')
    el.style.visibility = ''
    const b = load ? boxOf(load) : d.goal.from
    const open = max(0, load ? load.open.x : (d.goal.open ?? 1))
    const lift = load?.lift.x ?? 0
    const [w, high] = [max(1, b.r - b.l), max(1, b.b - b.t)]
    const own = rest.r - rest.l
    // Its words keep their shape: it is as wide as it is, not a stretched picture of itself
    if (abs(w - own) > HAIR) el.style.width = `${w}px`
    else el.style.width = `${own}px`
    const tall = (high / max(1, rest.b - rest.t)) * min(1.25, open) * (1 + 0.07 * lift)
    el.style.transform = `translate(${b.l - rest.l}px, ${(b.t + b.b - rest.t - rest.b) / 2}px) rotate(${load?.turn.x ?? 0}rad) scale(${(0.7 + 0.3 * min(1, open)) * (1 + 0.012 * lift)}, ${tall})`
    el.style.setProperty('--lift', String(max(0, min(1.2, lift))))
    el.classList.toggle('carried', d.goal.way === 'hand' || lift > 0.04)
  }
  const putBack = (el: HTMLElement) => {
    const key = [...els].find(([, e]) => e === el)?.[0]
    const rest = key === undefined ? undefined : things.get(key)?.box
    el.style.transform = el.style.visibility = ''
    el.style.removeProperty('--lift')
    if (rest) el.style.width = `${rest.r - rest.l}px`
    el.classList.remove('carried')
    touched.delete(el)
  }
  const labelled = new Map<HTMLElement, string>()
  const paintTimeline = () => {
    const now = new Set<HTMLElement>()
    for (const [name, d] of show.drawn) {
      if ((d.as !== 'thing' && d.as !== 'card') || name.startsWith('gone ')) continue
      paintThing(name, d)
      const el = els.get(name)
      if (el) now.add(el)
    }
    for (const el of [...touched]) if (!now.has(el)) putBack(el)
    const words = new Set<HTMLElement>()
    for (const [key, text] of show.labels) {
      const el = els.get(key)?.querySelector<HTMLElement>(':scope > span')
      if (!el) continue
      if (!labelled.has(el)) labelled.set(el, things.get(key)?.label ?? el.textContent!)
      const line = said(text)
      if (el.textContent !== line) el.textContent = line
      words.add(el)
    }
    for (const [el, own] of [...labelled]) if (!words.has(el)) (el.textContent = own), labelled.delete(el)
  }
  /** The Scene draws its Parts as they are in the air. */
  const paintStage = () => {
    const edits: SceneEdits = {}
    for (const [key, { id, now }] of show.values) {
      show.pictureOf(key, old.get(key)?.values, film.parts.find((p) => p.key === key)?.values)
      if (Object.keys(now).length) edits[id] = { ...now } as PartEdit
    }
    const next = Object.keys(edits).length && slow < 3 ? JSON.stringify(edits) : ''
    if (next === overlaid) return
    overlaid = next
    const from = performance.now()
    const could = o.overlay(next ? edits : null)
    if (!could) slow = 3
    else if (next) slow = performance.now() - from > SLOW ? slow + 1 : max(0, slow - 0.25)
  }

  const imageOf = (url: string | undefined) => {
    if (!url) return
    let img = pictures.get(url)
    if (!img) pictures.set(url, (img = Object.assign(new Image(), { src: url })))
    return img.complete && img.naturalWidth ? img : undefined
  }
  /** A clip in the air over the panels: a new Scene on its way down, or one that is taken away. */
  const card = (g: CanvasRenderingContext2D, d: Drawn, name: string, look: Look) => {
    const load = crew.load(name)
    const thing = d.thing
    if (!thing) return
    const b = load ? boxOf(load) : d.goal.from
    const [open, lift] = [max(0, load ? load.open.x : (d.goal.open ?? 1)), max(0, load?.lift.x ?? 0)]
    if (open < 0.02) return
    const [w, h] = [max(2, b.r - b.l), max(2, b.b - b.t)]
    g.save()
    if (d.goal.way === 'wait' && name.startsWith('gone ')) (g.beginPath(), g.rect(scrollNow.left, scrollNow.top, scrollNow.width, scrollNow.height), g.clip())
    g.translate(d.goal.origin.x + (b.l + b.r) / 2, d.goal.origin.y + (b.t + b.b) / 2)
    g.rotate((load?.turn.x ?? 0) * 1.6)
    const size = (0.3 + 0.7 * min(1.1, open)) * (1 + 0.04 * lift)
    g.scale(size, size)
    g.globalAlpha = min(1, open * 1.6)
    const colour = look.colours[MEMBERS.indexOf((thing.lane === 'strip' ? 'scenes' : thing.lane) as Member)]
    if (lift > 0.02) Object.assign(g, { shadowColor: 'rgb(0 0 0 / 0.38)', shadowBlur: 34 * lift, shadowOffsetY: 20 * lift })
    g.fillStyle = colour
    g.beginPath()
    g.roundRect(-w / 2, -h / 2, w, h, 4)
    g.fill()
    g.shadowColor = 'transparent'
    g.clip()
    const img = thing.lane === 'strip' ? imageOf(thing.picture) : undefined
    let x = -w / 2 + 6
    if (img) {
      // The whole tile is its picture; as it gets to the Timeline that is the small one before its name
      const ratio = img.naturalWidth / img.naturalHeight
      const pad = min(3, h / 8)
      const [ih, iw] = [h - 2 * pad, min((h - 2 * pad) * ratio, w - 2 * pad)]
      g.drawImage(img, 0, 0, img.naturalWidth * min(1, iw / (ih * ratio)), img.naturalHeight, -w / 2 + pad, -h / 2 + pad, iw, ih)
      x += iw
    }
    if (w / 2 - x > 14) {
      g.fillStyle = look.ink
      g.font = look.font
      g.textBaseline = 'middle'
      g.fillText(thing.label, x, 0.5)
    }
    g.restore()
  }
  /** The frame round a piece of the picture that is moved. */
  const outline = (g: CanvasRenderingContext2D, d: Drawn, name: string, look: Look, ring: string) => {
    const [load, stage] = [crew.load(name), stageNow]
    if (!load || !stage) return
    const [b, lift] = [boxOf(load), max(0, min(1, load.lift.x * 1.4))]
    if (lift < 0.02) return
    const [w, h] = [max(2, b.r - b.l), max(2, b.b - b.t)]
    const colour = look.colours[MEMBERS.indexOf(d.member!.replace(/^\w+-/, '') as Member)]
    g.save()
    g.beginPath()
    g.rect(stage.x, stage.y, stage.w, stage.h)
    g.clip()
    g.translate(stage.x + (b.l + b.r) / 2, stage.y + (b.t + b.b) / 2)
    g.rotate(load.turn.x)
    g.globalAlpha = lift
    for (const [stroke, wide] of [[ring, 3], [colour, 1.5]] as const) {
      g.strokeStyle = stroke
      g.lineWidth = wide
      g.strokeRect(-w / 2, -h / 2, w, h)
    }
    g.fillStyle = 'white'
    g.lineWidth = 1.3
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      g.fillRect((x * w) / 2 - 3, (y * h) / 2 - 3, 6, 6)
      g.strokeRect((x * w) / 2 - 3, (y * h) / 2 - 3, 6, 6)
    }
    g.restore()
  }
  const drop = (g: CanvasRenderingContext2D, d: Drawn, name: string, look: Look) => {
    const load = crew.load(name)
    if (!load) return
    const b = boxOf(load)
    const [open, wide, tall] = [max(0, load.open.x), max(4, b.r - b.l), max(4, b.b - b.t)]
    if (open < 0.02) return
    const [vx, vy] = [(load.l.v + load.r.v) / 2, (load.t.v + load.b.v) / 2]
    const long = min(0.45, Math.hypot(vx, vy) / 2600)
    g.save()
    g.translate((b.l + b.r) / 2, (b.t + b.b) / 2)
    g.rotate(Math.atan2(vy, vx))
    g.scale((1 + long) * open, (1 - long * 0.6) * open)
    g.beginPath()
    g.ellipse(0, 0, wide / 2, tall / 2, 0, 0, 7)
    g.fillStyle = d.colour!
    g.fill()
    g.strokeStyle = look.ink
    g.lineWidth = 1.4
    g.stroke()
    g.restore()
  }

  const finish = () => {
    if (!running) return
    running = false
    show.end()
    paintTimeline()
    linger.clear()
    words = {}
    if (overlaid) (overlaid = ''), o.overlay(null)
    uncover?.()
    uncover = undefined
    $('tl-track').classList.remove('crew-show')
    pictures.clear()
    crew.turn(null)
  }
  const turn: Turn = {
    step(seconds, real) {
      measure()
      const on = o.standing()
      const now = on ? `${on.scene} ${on.time}` : ''
      if (now !== pictureOf) {
        pictureOf = now
        inPicture = onStage()
        show.leavePicture()
      }
      const goals = show.step(seconds, real)
      for (const [id, goal] of Object.entries(goals) as [CursorId, Goal | null][]) {
        if (!goal) continue
        // What is scrolled away is worked on from the edge of the Timeline, never over the panel beside it
        const s = scrollNow
        if (id.startsWith('timeline-') && goal.y > s.top && goal.y < s.bottom) {
          goal.x = max(s.left + 6, min(s.right - 12, goal.x))
          goal.edge = s.right
        }
        linger.set(id, { goal, left: LINGER })
      }
      for (const [id, stays] of linger) if (!goals[id]) (stays.left -= seconds) > 0 ? (goals[id] = stays.goal) : linger.delete(id)
      return goals
    },
    loads: show.loads,
    says() {
      const now = show.says()
      return (words = Object.fromEntries([...linger.keys()].flatMap((id) => (now[id] ?? words[id] ? [[id, now[id] ?? words[id]]] : []))))
    },
    paint(g, look) {
      const ring = getComputedStyle(document.documentElement).getPropertyValue('--zone-ring').trim()
      for (const [name, d] of show.drawn) {
        if (d.as === 'card') card(g, d, name, look)
        else if (d.as === 'piece') outline(g, d, name, look, ring)
        else if (d.as === 'drop') drop(g, d, name, look)
      }
    },
    draw() {
      paintTimeline()
      paintStage()
      if (uncover && (overlaid || !show.values.size || performance.now() > coverBy)) (uncover(), (uncover = undefined))
      if (show.late || (show.over && !linger.size)) finish()
    },
  }
  const start = () => {
    if (running) return
    running = true
    slow = 0
    $('tl-track').classList.add('crew-show')
    crew.turn(turn)
  }
  let told: string[] = [] // in this show, also by a save that joined it
  let more = 0
  const tell = (next: { told: string[]; more: number }) => {
    if (!running) [told, more] = [[], 0]
    told = [...new Set([...told, ...next.told])]
    more += next.more
    if (next.told.length) status.textContent = `The Crew: ${told.join('. ')}${more ? `. And ${more} more change${more === 1 ? '' : 's'}` : ''}.`
  }
  /** Carries out what is different, and shows it as it was at once, before the page is painted. */
  const carry = (was: FilmNow, before: ReadonlyMap<string, Thing>) => {
    // A Scene that does not open, or did not, has not lost its Parts and has no length to speak of
    const broken = new Set(o.rows().flatMap((r) => (r.error ? [r.file] : [])))
    const sane = <T extends { file: string }>(list: T[]) => list.filter((it) => !broken.has(it.file))
    const [a, b] = [was, film].map((f) => ({ strips: sane(f.strips), parts: sane(f.parts), sounds: f.sounds }))
    const changes = changesOf(a, b)
    const names = new Map(renamed(a.parts, b.parts))
    old = new Map(a.parts.map((p) => [names.get(p.key) ?? p.key, { ...p, key: names.get(p.key) ?? p.key }]))
    const seen = new Map([...before].map(([key, t]) => [names.get(key) ?? key, t]))
    if (!changes.length) return
    measure()
    const on = o.standing()
    pictureOf = on ? `${on.scene} ${on.time}` : ''
    inPicture = onStage()
    const did = show.save({ ...a, parts: [...old.values()] }, b, changes, seen, [...things.values()])
    tell(did)
    if (!did.told.length) return
    start()
    paintTimeline()
  }

  let pending = false // a save is being taken in: its film is not whole yet
  let last: Before | undefined // the film of the last save, until its sounds are read too
  return {
    /** Just before a save of someone else is taken in. */
    before(): Before {
      if (!running) look((film = filmNow()))
      pending = true
      // One from the save before that is still on has the older picture, which is the one that was seen
      const still = uncover
      uncover = undefined
      return { film, things, uncover: still ?? (o.standing() ? o.cover() : () => {}) }
    },
    /** What was there before the first Scene of a film. */
    nothing: (): Before => ((pending = true), { film: { strips: [], parts: [], sounds: [] }, things: new Map(), uncover: () => {} }),
    /** The film of that save is there and laid out. */
    after(was: Before) {
      pending = false
      const { held } = o.laid()
      if (held) finish()
      look((film = filmNow()))
      ;[overlaid, slow] = ['', 0] // its page may be a new one
      if (!held) carry(was.film, was.things)
      uncover?.()
      uncover = undefined
      if (running) (uncover = was.uncover), (coverBy = performance.now() + COVERED)
      else was.uncover()
      last = { film, things, uncover: () => {} }
    },
    /** The Timeline is laid out anew: what is in the air goes to where its place is now. */
    laid() {
      if (!running && !last) return
      const by = px
      look((film = filmNow()))
      if (!pending && last && JSON.stringify(last.film.sounds) !== JSON.stringify(film.sounds)) {
        const was = last
        last = undefined
        return carry(was.film, was.things)
      }
      if (!running) return
      if (!pending && abs(Math.log(px / by)) > 0.2) return finish() // another zoom; a window a little wider only moves the places
      show.laid([...things.values()])
      paintTimeline()
    },
    /** What is true, now: the user takes over, or the film changes by another hand. */
    end() {
      pending = false
      last = undefined
      finish()
    },
  }
}
export type ShowUi = ReturnType<typeof wireShow>
