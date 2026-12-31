import { clipName } from '../viewer/clip-name'
import { make, seconds } from '../controls/fields'
import { $ } from '../dom'
import { inTurn } from '../menus/turn'
import type { wireJoins } from '../timeline/join-ui'
import { JOIN_KINDS, JOIN_NAMES } from '../timeline/join-rows'
import type { Select } from '../timeline/select-ui'
import { NONE, only } from '../timeline/selection'
import { EFFECTS, LOOKS, MOST_EFFECTS, type EffectKind } from '../viewer/effects'
import { frameAt } from '../viewer/project-time'
import type { SceneCut } from '../viewer/scene-layout'
import { type JoinKind } from '../viewer/strips'
import { dressed, newStretch, withLook } from './dress'
import type { OnFilm } from './on-film'
import { createPreviews, TILE, type Shows } from './previews'

// The Effects tab (ADR 0032): joins (its page Transitions), effects and colour, put on by hand. The tiles; what is on the picked thing is changed at the right (controls/). Styles: effects.css.

type Page = 'join' | 'effect' | 'look'
type Tile = { id: string; name: string; find?: string; shows: Shows }
/** Other words people search with. */
const FIND: Record<string, string> = {
  fade: 'dissolve soft', dip: 'black white', blur: 'out of focus', push: 'swipe move', slide: 'swipe move', whip: 'fast swipe pan', zoom: 'in warp', spin: 'rotate turn', flip: 'turn card 3d', wipe: 'line', circle: 'iris round',
  doors: 'open split', clock: 'radial time', stripes: 'bars blinds', page: 'book curl', paper: 'rip tear', ink: 'water liquid', burn: 'light leak orange', glitch: 'digital broken error', flash: 'white camera beat',
  'zoom-in': 'ken burns closer move', 'zoom-out': 'ken burns away move', shake: 'camera handheld earthquake', punch: 'beat music bounce zoom', backdrop: 'background small blur', frame: 'border polaroid', hide: 'censor mosaic face number private', spotlight: 'highlight look here',
  mirror: 'reflect twins', vignette: 'dark corners', sharpen: 'crisp clear', glow: 'dream bloom soft', leak: 'sun orange retro', grain: 'noise', film: 'old cinema scratches', tape: 'vhs retro video 90s', split: 'rgb chromatic 3d', pixel: 'mosaic blocks', posterize: 'poster cartoon comic',
  clear: 'bright', 'warm-day': 'sun summer', golden: 'sunset', tasty: 'food', cool: 'blue cold', soft: 'pastel pink', 'soft-film': 'analog', faded: 'matte vintage', teal: 'cinema movie', night: 'neon', moody: 'dark', mono: 'grey bw', silver: 'grey bw noir',
}
const PAGES: Record<Page, { title: string; none: string; tiles: Tile[] }> = {
  join: { title: 'Transitions', none: 'None', tiles: JOIN_KINDS.map((id) => ({ id, name: JOIN_NAMES[id], find: FIND[id], shows: { join: id } })) },
  effect: { title: 'Effects', none: 'None', tiles: (Object.keys(EFFECTS) as EffectKind[]).map((id) => ({ id, name: EFFECTS[id].name, find: FIND[id], shows: { effect: id } })) },
  look: { title: 'Colour', none: 'No look', tiles: Object.entries(LOOKS).map(([id, name]) => ({ id, name, find: id === 'punch' ? 'vivid strong' : FIND[id], shows: { look: id } })) },
}
const TILE_TYPE = 'application/x-kapecut-tile' // what a dragged tile carries: "join whip"
const KEPT = 'kapecut-effects-used' // the tiles used last, by page
const LAST = 4
const STRETCH = 3 // s: a new effect over the film, without a range

const PANEL = `
  <div class="fx-finder">
    <input id="fx-search" type="search" />
  </div>
  <div class="fx-scroll" id="fx-scroll"><div id="fx-wall"></div><p id="fx-none" hidden>Nothing has that name. Try another word.</p></div>
  <div class="fx-foot" id="fx-foot"></div>
  <p class="fx-flash" id="fx-flash" role="alert" hidden></p>`

export function wireEffects(o: {
  fps: number
  select: Select
  joins: Pick<ReturnType<typeof wireJoins>, 'target' | 'cutNear' | 'put'>
  film: OnFilm
  duration(): number
  range(): { start: number; end: number } | undefined
  /** The small picture of a Strip. */
  thumb(i: number): string | undefined
  /** Px a second takes on the Timeline. */
  scale(): number
  /** Goes there, paused. */
  goTo(t: number): void
  /** From when on the film flashes more often than is safe. */
  flashesFrom(): number | undefined
  /** False: an Export or a Replay build has the window. */
  free(): boolean
  missing(): void
  /** What was put on is the picked thing's now: its controls at the right show it. effect: which one of the clip's. */
  put(page: 'colour' | 'effects', effect?: number): void
  /** Brings one of its tabs forward. */
  show(page: Page): void
}) {
  const { select, joins, fps } = o
  const { keep, colorOf, effectsOf, scenes, over } = o.film
  const panel = $('effects')
  panel.insertAdjacentHTML('beforeend', PANEL)
  const [search, wall, foot, flash] = [$('fx-search') as HTMLInputElement, $('fx-wall'), $('fx-foot'), $('fx-flash')]
  const front = () => !panel.hidden && !panel.classList.contains('behind')
  let page: Page = 'join'
  let overFilm = false // effects go over the film, not on a Scene

  const previews = createPreviews({ moving: () => front() && o.free() && !document.hidden && (panel.matches(':hover') || !!panel.querySelector(':focus-visible')), missing: o.missing })
  panel.addEventListener('pointerenter', previews.go)
  panel.addEventListener('focusin', previews.go)

  const used = ((): Record<Page, string[]> => {
    const none = { join: [], effect: [], look: [] }
    try {
      const has = JSON.parse(localStorage.getItem(KEPT) ?? '{}')
      return Object.fromEntries(Object.keys(none).map((p) => [p, Array.isArray(has?.[p]) ? has[p].filter((id: unknown) => PAGES[p as Page].tiles.some((t) => t.id === id)).slice(0, LAST) : []])) as Record<Page, string[]>
    } catch {
      return none
    }
  })()
  const use = (id: string) => {
    used[page] = [id, ...used[page].filter((x) => x !== id)].slice(0, LAST)
    try { localStorage.setItem(KEPT, JSON.stringify(used)) } catch {} // full, or not there: for this time only
  }

  // What an edit is for: the Scenes picked, else the one at the playhead.
  const places = () => {
    const { strip } = select.now()
    return strip.length ? [...strip] : [select.under()].filter((i) => i >= 0)
  }
  const nothing = () => select.say('Pick a Scene on the Timeline first, or put the playhead on one')
  const see = (i: number) => {
    const row = o.select.rows()[i]
    if (row && i !== select.under()) o.goTo(frameAt((row.start + row.end) / 2, fps) / fps)
  }

  /** A tile was pressed, or dropped: on this cut, this Strip, or over the film from this time on. */
  const put = (id: string | undefined, to: { cut?: SceneCut; strip?: number; time?: number } = {}) => {
    if (page === 'join') {
      const cut = to.cut ?? joins.target()
      if (joins.put(cut, id as JoinKind | undefined) && id && cut) (use(id), o.goTo(cut.cut))
    } else if (page === 'effect' && overFilm) {
      const list = over()
      if (!id) return list.length ? void keep('Remove effects over the film', { effects: [] }) : undefined
      const range = to.time === undefined ? o.range() : undefined
      const start = range?.start ?? Math.min(frameAt(to.time ?? select.time(), fps) / fps, Math.max(0, o.duration() - 1 / fps))
      keep(`Add ${EFFECTS[id as EffectKind].name.toLowerCase()}`, { effects: [...list, newStretch(list, id as EffectKind, start, range?.end ?? Math.min(start + STRETCH, o.duration()))] })
      if (over().length > list.length) select.set(only('effect', list.length))
      use(id)
      o.goTo(frameAt(start + 0.3, fps) / fps)
    } else {
      const at = to.strip === undefined ? places() : [to.strip]
      if (!at.length) return nothing()
      let one: number | undefined
      if (page === 'look') {
        if (!keep(id ? `Look: ${LOOKS[id]}` : 'Remove look', { scenes: dressed(scenes(), at, ({ color }) => ({ color: withLook(color, id) })) })) return
      } else if (!id) keep('Remove effects', { scenes: dressed(scenes(), at, () => ({ effects: [] })) })
      else {
        const kind = id as EffectKind
        const had = effectsOf(at[0]).findIndex((e) => e.kind === kind)
        if (at.length === 1 && had >= 0) one = had // there already: its sliders
        else {
          if (at.some((i) => effectsOf(i).length >= MOST_EFFECTS)) return select.say(`A Scene takes ${MOST_EFFECTS} effects at most. Take one off first`)
          one = effectsOf(at[0]).length
          if (!keep(`Add ${EFFECTS[kind].name.toLowerCase()}`, { scenes: dressed(scenes(), at, ({ effects = [] }) => ({ effects: effects.some((e) => e.kind === kind) ? effects : [...effects, { kind }] })) })) return
        }
      }
      if (id) {
        use(id)
        if (!select.now().strip.length || to.strip !== undefined) select.set({ ...NONE, strip: at })
      }
      o.put(page === 'look' ? 'colour' : 'effects', one)
      see(at[0])
    }
    draw()
  }

  // The tiles
  const tileOf = ({ id, name, shows }: Tile | { id?: undefined; name: string; shows: Shows }) => {
    const b = make('button', { className: 'fx-tile', type: 'button', tabIndex: -1, draggable: !!id })
    const c = make('canvas', { width: TILE.w, height: TILE.h })
    c.ariaHidden = 'true'
    if (id) b.dataset.id = id
    b.append(c, make('span', { textContent: name }))
    b.title = !id ? '' : page === 'join' ? `${name}: press to put it on the cut, or drag it onto one` : `${name}: press to put it on, or drag it onto a Scene`
    b.addEventListener('click', () => inTurn(() => put(id)))
    b.addEventListener('dragstart', (e) => {
      e.dataTransfer!.setData(TILE_TYPE, `${page} ${id}`)
      e.dataTransfer!.effectAllowed = 'copy'
    })
    return [b, c, shows] as const
  }
  const fillWall = () => {
    const { tiles, none, title } = PAGES[page]
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const fit = tiles.filter((t) => words.every((w) => `${t.name} ${t.find ?? ''}`.toLowerCase().includes(w)))
    const last = words.length ? [] : used[page].map((id) => tiles.find((t) => t.id === id)!)
    const group = (name: string, list: (Tile | { name: string; shows: Shows })[]) => {
      const box = make('div', { className: 'fx-group' })
      box.setAttribute('role', 'group')
      box.setAttribute('aria-label', name)
      const made = list.map(tileOf)
      box.append(...made.map(([b]) => b))
      return { box, made, head: make('h3', { textContent: name }) }
    }
    const groups = [...(last.length ? [group('Used last', last)] : []), group(last.length ? 'All' : title, [...(words.length ? [] : [{ name: none, shows: {} }]), ...fit])]
    wall.replaceChildren(...groups.flatMap(({ box, head }) => (last.length ? [head, box] : [box])))
    $('fx-none').hidden = fit.length > 0
    const first = wall.querySelector<HTMLElement>('.fx-tile')
    if (first) first.tabIndex = 0 // one stop for Tab; the arrows move inside
    previews.show(groups.flatMap(({ made }) => made.map(([, c, shows]) => [c, shows] as const)))
    mark()
  }
  /** Which tiles are on what is picked. */
  const mark = () => {
    const at = places()[0]
    const on = page === 'join' ? [joins.target()?.join?.kind] : page === 'look' ? [at === undefined ? undefined : colorOf(at)?.look] : (overFilm ? over() : at === undefined ? [] : effectsOf(at)).map((e) => e.kind)
    for (const b of wall.querySelectorAll<HTMLElement>('.fx-tile')) b.setAttribute('aria-pressed', String(b.dataset.id ? on.includes(b.dataset.id as never) : !on.some(Boolean)))
  }
  const turnTo = (to: Page) => {
    page = to
    search.value = ''
    search.placeholder = 'Search'
    search.setAttribute('aria-label', `Search ${PAGES[page].title}`)
    $('fx-scroll').scrollTop = 0
    fillWall()
    draw()
  }
  // Its pages are left tabs of their own (panels/rail.ts), which say on #shelf which one is in front
  const shelf = $('shelf')
  new MutationObserver(() => ((to) => to in PAGES && to !== page && turnTo(to as Page))(shelf.dataset.on!)).observe(shelf, { attributeFilter: ['data-on'] })
  search.addEventListener('input', fillWall)

  // Under the tiles: what a press goes on. What is on it is changed at the right (controls/controls-ui.ts).
  const [where, hint] = [make('div', { className: 'kinds fx-where' }), make('p')]
  where.setAttribute('role', 'group')
  where.setAttribute('aria-label', 'Where effects go')
  where.append(...([[false, 'On Scene', 'Effects go on the picked Scene, or the one at the playhead'], [true, 'Over film', 'Effects go over a stretch of the film, whatever Scenes are there: the marked range, or some seconds from the playhead on']] as const).map(([over, textContent, title]) => {
    const b = make('button', { type: 'button', textContent, title })
    b.dataset.over = String(over)
    b.addEventListener('click', () => ((overFilm = over), draw()))
    return b
  }))
  foot.append(where, hint)
  const goesOn = (at: number[], cut: SceneCut | undefined) => {
    if (page === 'join') return cut ? `Goes on the cut into ${clipName(scenes()[cut.scene])}. Or drag it onto another.` : 'A transition goes between two Scenes. This film has no cut yet.'
    if (page === 'effect' && overFilm) return 'Goes over the range you marked with I and O, or 3 seconds from the playhead on.'
    return !at.length ? 'Pick a Scene on the Timeline.' : at.length > 1 ? `Goes on the ${at.length} Scenes you picked.` : `Goes on ${clipName(scenes()[at[0]])}. Or drag it onto another.`
  }

  let told: number | undefined
  /** What is picked, or the film, is another now. */
  const draw = () => {
    const from = o.flashesFrom()
    const text = from === undefined ? '' : `More than three flashes in a second from ${seconds(from)} on. That can harm people with photosensitive epilepsy. Take one out, or make it slower.`
    flash.hidden = !text
    if (flash.textContent !== text) flash.textContent = text
    if (from !== undefined && told === undefined && !front()) select.say(text)
    told = from
    if (select.now().effect.length) overFilm = true // the next goes where the picked one is
    if (!front()) return
    const [at, cut] = [places(), joins.target()]
    where.hidden = page !== 'effect'
    for (const b of where.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.over === String(overFilm)))
    hint.textContent = goesOn(at, cut)
    mark()
    const pair = page === 'join' ? (cut ? [cut.before, cut.scene] : []) : [at[0], at[0]]
    void previews.of(...(pair.map((i) => (i === undefined ? undefined : o.thumb(i))) as [string | undefined, string | undefined]))
  }
  select.watch(draw)
  // tabs.ts brings the panel forward and back by its class.
  new MutationObserver(() => front() && (wall.childElementCount || turnTo(page), draw())).observe(panel, { attributeFilter: ['class', 'hidden'] })

  // By key: the arrows go from tile to tile, and none of these keys is the transport's here.
  panel.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const tiles = [...wall.querySelectorAll<HTMLElement>('.fx-tile')]
    const at = tiles.indexOf(e.target as HTMLElement)
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key]
    if (at >= 0 && by) {
      const to = tiles[Math.min(Math.max(at + by, 0), tiles.length - 1)]
      ;((tiles[at].tabIndex = -1), (to.tabIndex = 0), to.focus())
      e.preventDefault()
    }
    if (by || [' ', 'Enter', 'Home', 'End'].includes(e.key)) e.stopPropagation()
  })

  // A tile dragged over the Timeline: a transition goes to the nearest cut, an effect or a look on the Scene under it.
  const [scroll, track, dropAt, strips] = ['tl-scroll', 'tl-track', 'drop-at', 'strips'].map($)
  const stripAt = (x: number) => [...strips.children].findIndex((el) => ((r) => x >= r.left && x < r.right)(el.getBoundingClientRect()))
  const endDrop = () => {
    dropAt.hidden = true
    for (const el of strips.querySelectorAll('.fx-drop')) el.classList.remove('fx-drop')
  }
  const intoOf = (e: DragEvent) => {
    const x = e.clientX - track.getBoundingClientRect().left
    if (page === 'join') return { cut: joins.cutNear(x) }
    if (page === 'effect' && overFilm) return { time: Math.min(Math.max(0, x / (o.scale() || 1)), o.duration()) }
    const strip = stripAt(e.clientX)
    return strip < 0 ? {} : { strip }
  }
  scroll.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes(TILE_TYPE)) return
    const to = intoOf(e)
    endDrop()
    if (to.cut === undefined && to.time === undefined && to.strip === undefined) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (to.strip !== undefined) return strips.children[to.strip].classList.add('fx-drop')
    dropAt.hidden = false
    dropAt.style.left = `${(to.cut?.cut ?? to.time!) * o.scale()}px`
  })
  scroll.addEventListener('dragleave', (e) => !scroll.contains(e.relatedTarget as Node | null) && endDrop())
  document.addEventListener('dragend', endDrop)
  scroll.addEventListener('drop', (e) => {
    const [, id] = e.dataTransfer?.getData(TILE_TYPE).split(' ') ?? []
    if (!id) return
    const to = intoOf(e)
    endDrop()
    e.preventDefault()
    e.stopPropagation()
    if (Object.values(to).some((v) => v !== undefined)) inTurn(() => put(id, to))
  })

  turnTo('join')
  return {
    /** The film was laid out anew, or the playhead went on to another Scene. */
    draw,
    /** Brings the tab forward with the effects over the film, the picked one open. */
    open() {
      if (page !== 'effect') turnTo('effect')
      o.show('effect')
      overFilm = true
      draw()
    },
    focus: () => (o.show(page), search.focus()),
  }
}
