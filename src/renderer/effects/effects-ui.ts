import { $ } from '../dom'
import { icon } from '../icons'
import { inTurn } from '../menus/turn'
import type { wireJoins } from '../timeline/join-ui'
import { JOIN_KINDS, JOIN_NAMES, SIDE_NAMES, colourOf, takes, withColour as joinColour, withSide } from '../timeline/join-rows'
import type { Select } from '../timeline/select-ui'
import { only } from '../timeline/selection'
import { COLOURS, EFFECTS, LOOKS, LOOK_STRENGTH, MOST_EFFECTS, type ColourKey, type Effect, type EffectKind, type OverFilm } from '../viewer/effects'
import type { SceneEntry } from '../viewer/project'
import { frameAt, frameNear, tidyFine } from '../viewer/project-time'
import type { SceneCut } from '../viewer/scene-layout'
import { fileOf, playStrip, stripOf, type JoinKind, type Side } from '../viewer/strips'
import { dressed, hasColour, newStretch, shifted, slidersOf, timesOf, withColour, withLook, withTimes, withValue, type SliderKey } from './dress'
import { createPreviews, TILE, type Shows } from './previews'

// The Effects tab (ADR 0032): joins (its page Transitions), effects and colour, put on by hand. Tiles above, what is on the picked thing below. Styles: effects.css.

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
    <div class="kinds" id="fx-pages" role="group" aria-label="What to put on"></div>
    <input id="fx-search" type="search" />
  </div>
  <div class="fx-scroll" id="fx-scroll"><div id="fx-wall"></div><p id="fx-none" hidden>Nothing has that name. Try another word.</p></div>
  <div class="fx-foot" id="fx-foot"></div>
  <p class="fx-flash" id="fx-flash" role="alert" hidden></p>`

export type FilmChange = { scenes?: SceneEntry[]; effects?: OverFilm[] }

export function wireEffects(o: {
  fps: number
  select: Select
  joins: Pick<ReturnType<typeof wireJoins>, 'target' | 'cutNear' | 'put' | 'putAll' | 'change'>
  scenes(): SceneEntry[]
  over(): OverFilm[]
  /** Seconds a Scene is long, once it opened. */
  total(file: string): number | undefined
  duration(): number
  range(): { start: number; end: number } | undefined
  /** The small picture of a Strip. */
  thumb(i: number): string | undefined
  /** Px a second takes on the Timeline. */
  scale(): number
  /** Writes the effects over the film. */
  edit(name: string, effects: OverFilm[], hold?: string): void
  /** Shows a film with these instead, for as long as a slider moves; null: as it is. */
  try(change: FilmChange | null): void
  /** Shows the film without effects and colour while `on`. */
  bare(on: boolean): void
  /** Goes there, paused; plays from there. */
  goTo(t: number): void
  playFrom(t: number): void
  /** From when on the film flashes more often than is safe. */
  flashesFrom(): number | undefined
  /** False: an Export or a Replay build has the window. */
  free(): boolean
  missing(): void
  show(): void
}) {
  const { select, joins, fps } = o
  const panel = $('effects')
  panel.insertAdjacentHTML('beforeend', PANEL)
  const [pagesBox, search, wall, foot, flash] = [$('fx-pages'), $('fx-search') as HTMLInputElement, $('fx-wall'), $('fx-foot'), $('fx-flash')]
  const front = () => !panel.hidden && !panel.classList.contains('behind')
  let page: Page = 'join'
  let overFilm = false // effects go over the film, not on a Scene
  let open: number | undefined // the effect of the Scene whose sliders show
  /** The effect in the list whose sliders show: over the film it is the one picked. */
  const opened = () => (overFilm ? select.now().effect[0] : open)
  const openAt = (i: number | undefined) => {
    if (!overFilm) open = i
    else if (i === undefined) select.now().effect.length && select.clear()
    else select.set(only('effect', i))
  }
  let byHand = false // the colour sliders show

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, more: object = {}) => Object.assign(document.createElement(tag), more)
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
  const colorOf = (i: number) => stripOf(o.scenes()[i]).color
  const effectsOf = (i: number) => stripOf(o.scenes()[i]).effects ?? []
  /** Writes it, or puts the Stage back when it was refused. hold: the same for each write of one held key. */
  const keep = (name: string, { scenes, effects }: FilmChange, hold?: string) => {
    if (effects) return o.edit(name, effects, hold), true
    if (JSON.stringify(scenes) === JSON.stringify(o.scenes())) return o.try(null), true
    return select.change(name, { scenes }, [], select.now(), undefined, { hold }) || (o.try(null), false)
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
      const list = o.over()
      if (!id) return list.length ? void keep('Remove effects over the film', { effects: [] }) : undefined
      const range = to.time === undefined ? o.range() : undefined
      const start = range?.start ?? Math.min(frameAt(to.time ?? select.time(), fps) / fps, Math.max(0, o.duration() - 1 / fps))
      keep(`Add ${EFFECTS[id as EffectKind].name.toLowerCase()}`, { effects: [...list, newStretch(list, id as EffectKind, start, range?.end ?? Math.min(start + STRETCH, o.duration()))] })
      if (o.over().length > list.length) openAt(list.length)
      use(id)
      o.goTo(frameAt(start + 0.3, fps) / fps)
    } else {
      const at = to.strip === undefined ? places() : [to.strip]
      if (!at.length) return nothing()
      if (page === 'look') {
        if (!keep(id ? `Look: ${LOOKS[id]}` : 'Remove look', { scenes: dressed(o.scenes(), at, ({ color }) => ({ color: withLook(color, id) })) })) return
      } else if (!id) {
        open = undefined
        keep('Remove effects', { scenes: dressed(o.scenes(), at, () => ({ effects: [] })) })
      } else {
        const kind = id as EffectKind
        const had = effectsOf(at[0]).findIndex((e) => e.kind === kind)
        if (at.length === 1 && had >= 0) open = had // there already: its sliders
        else {
          if (at.some((i) => effectsOf(i).length >= MOST_EFFECTS)) return select.say(`A Scene takes ${MOST_EFFECTS} effects at most. Take one off first`)
          open = effectsOf(at[0]).length
          if (!keep(`Add ${EFFECTS[kind].name.toLowerCase()}`, { scenes: dressed(o.scenes(), at, ({ effects = [] }) => ({ effects: effects.some((e) => e.kind === kind) ? effects : [...effects, { kind }] })) })) return
        }
      }
      if (id) use(id)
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
    const on = page === 'join' ? [joins.target()?.join?.kind] : page === 'look' ? [at === undefined ? undefined : colorOf(at)?.look] : (overFilm ? o.over() : at === undefined ? [] : effectsOf(at)).map((e) => e.kind)
    for (const b of wall.querySelectorAll<HTMLElement>('.fx-tile')) b.setAttribute('aria-pressed', String(b.dataset.id ? on.includes(b.dataset.id as never) : !on.some(Boolean)))
  }
  const turnTo = (to: Page) => {
    page = to
    open = undefined
    search.value = ''
    search.placeholder = 'Search'
    search.setAttribute('aria-label', `Search ${PAGES[page].title}`)
    for (const b of pagesBox.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.page === page))
    $('fx-scroll').scrollTop = 0
    fillWall()
    draw()
  }
  pagesBox.append(...(Object.keys(PAGES) as Page[]).map((p) => {
    const b = make('button', { type: 'button', textContent: PAGES[p].title })
    b.dataset.page = p
    b.addEventListener('click', () => turnTo(p))
    return b
  }))
  search.addEventListener('input', fillWall)

  // The foot: what is on it, with its sliders. Built anew only when it is about something else, so a slider keeps the focus and its drag.
  let built = ''
  let update: (() => void)[] = []
  let holding = '' // the key press or drag going on: its writes are one step
  const button = (text: string, run: () => void, more: { title?: string; className?: string } = {}) => {
    const b = make('button', { type: 'button', textContent: text, className: 'fx-button', ...more })
    b.addEventListener('click', () => inTurn(run))
    return b
  }
  const small = (name: string, label: string, run: () => void, off: () => boolean = () => false) => {
    const b = make('button', { type: 'button', className: 'fx-small', innerHTML: icon(name as never), title: label })
    b.setAttribute('aria-label', label)
    b.addEventListener('click', () => inTurn(run))
    update.push(() => void (b.disabled = off()))
    return b
  }
  type Slide = { least: number; most(): number; step: number; get(): number; says(v: number): string; to(v: number): FilmChange | undefined; keep?(v: number, hold: string): void }
  const slider = (title: string, { least, most, step, get, says, to, keep: write }: Slide) => {
    const row = make('label', { className: 'fx-slider' })
    const [name, value, range] = [make('span', { textContent: title }), make('output'), make('input', { type: 'range' })]
    range.min = String(least)
    range.step = String(step)
    const tell = () => {
      value.textContent = says(range.valueAsNumber)
      range.setAttribute('aria-valuetext', value.textContent)
      const [a, b] = [Number(range.min), Number(range.max)]
      const part = (v: number) => (b > a ? ((v - a) / (b - a)) * 100 : 0)
      const zero = part(Math.max(a, 0)) // it fills from 0, also where it goes both ways
      row.style.setProperty('--from', `${Math.min(zero, part(range.valueAsNumber))}%`)
      row.style.setProperty('--to', `${Math.max(zero, part(range.valueAsNumber))}%`)
    }
    update.push(() => {
      if (range.matches(':active')) return // held: it is the user's
      range.max = String(most())
      range.value = String(get())
      tell()
    })
    const begin = () => (holding = crypto.randomUUID())
    range.addEventListener('pointerdown', begin)
    range.addEventListener('keydown', (e) => e.repeat || begin())
    range.addEventListener('input', () => {
      tell()
      const change = to(range.valueAsNumber)
      if (change) o.try(change)
    })
    range.addEventListener('change', () => {
      const [v, hold] = [range.valueAsNumber, holding || begin()]
      inTurn(() => {
        if (write) return write(v, hold)
        const change = to(v)
        if (change) keep(`Change ${title.toLowerCase()}`, change, hold)
      })
    })
    row.append(name, value, range)
    return row
  }
  const choice = (title: string, names: Record<string, string>, get: () => string, to: (v: string) => void) => {
    const row = make('label', { className: 'fx-row', textContent: title })
    const list = make('select')
    list.append(...Object.entries(names).map(([value, textContent]) => make('option', { value, textContent })))
    list.addEventListener('change', () => inTurn(() => to(list.value)))
    update.push(() => void (list.value = get()))
    row.append(list)
    return row
  }
  const colour = (get: () => string, to: (v: string) => void) => {
    const row = make('label', { className: 'fx-row', textContent: 'Colour' })
    const field = make('input', { type: 'color' })
    field.addEventListener('change', () => inTurn(() => to(field.value)))
    update.push(() => void (field.value = get()))
    row.append(field)
    return row
  }
  const says = (get: () => string) => {
    const p = make('p')
    update.push(() => void ((p.textContent = get()), (p.hidden = !p.textContent)))
    return p
  }
  const head = (get: () => string) => {
    const b = make('b')
    update.push(() => void (b.title = b.textContent = get()))
    return b
  }
  const percent = (v: number) => `${Math.round(v * 100)}%`
  const seconds = (v: number) => `${v.toFixed(2)}s`

  const joinFoot = (scene: number) => {
    const cut = () => joins.target()!
    const join = () => cut().join!
    const list: HTMLElement[] = [head(() => `Into ${fileOf(o.scenes()[scene])}`)]
    if (!cut().join) return [...list, says(() => 'Press one above, or drag it onto a cut.')]
    const { kind } = join()
    list.push(slider('Length', {
      least: 1, most: () => Math.max(1, cut().most), step: 1, says: (n) => seconds(n / fps),
      get: () => frameNear(cut().end - cut().start, fps),
      to: (n) => ({ scenes: o.scenes().map((s, i) => (i === scene ? { ...stripOf(s), join: { ...join(), length: tidyFine(n / fps) } } : s)) }),
      keep: (n, hold) => void (joins.change(cut(), { ...join(), length: tidyFine(n / fps) }, hold) || o.try(null)),
    }))
    if (takes(kind, 'side')) list.push(choice('From', SIDE_NAMES, () => join().side ?? 'right', (side) => joins.change(cut(), withSide(join(), side as Side))))
    if (takes(kind, 'color')) list.push(colour(() => colourOf(join()), (color) => joins.change(cut(), joinColour(join(), color))))
    list.push(says(() => {
      const c = cut()
      if (c.end <= c.start) return 'No room: one of the two Scenes has a single Frame there.'
      return c.still.length ? `${c.still.join(' and ')} ${c.still.length > 1 ? 'have' : 'has'} no more picture past the cut, so it stands still there. Trim a little off to give it some.` : ''
    }))
    const row = make('div', { className: 'fx-buttons' })
    row.append(
      button('Play it', () => o.playFrom(Math.max(0, cut().start - 0.6))),
      button('On all cuts', () => joins.putAll(join()), { title: 'The same transition on every cut of the film' }),
      button('Remove', () => (joins.put(cut(), undefined), draw())),
    )
    return [...list, row]
  }

  /** The effects of one Scene or over the film, in their order, and the sliders of the open one. */
  const listFoot = <E extends Effect | OverFilm>(list: () => readonly E[], change: (to: E[]) => FilmChange, times: (i: number) => HTMLElement[]) => {
    const ol = make('ol', { className: 'fx-list' })
    ol.append(...list().map((e, i) => {
      const { name, side, color, flashes } = EFFECTS[e.kind]
      const li = make('li')
      const now = () => list()[i]
      const set = (next: E) => change(list().map((x, n) => (n === i ? next : x)))
      const row = make('div', { className: 'fx-one' })
      const title = make('button', { type: 'button', className: 'fx-name', textContent: name })
      title.setAttribute('aria-expanded', String(opened() === i))
      title.addEventListener('click', () => (openAt(opened() === i ? undefined : i), draw()))
      const move = (by: number) => () => {
        if (!keep('Change order of effects', change(shifted(list(), i, by)))) return
        if (!overFilm && open !== undefined) open = open === i ? i + by : open === i + by ? i : open
        draw()
      }
      row.append(title, ...(list().length > 1 ? [small('chevron-down', `${name} earlier`, move(-1), () => i === 0), small('chevron-down', `${name} later`, move(1), () => i === list().length - 1)] : []),
        small('dismiss', `Remove ${name.toLowerCase()}`, () => {
          if (keep(`Remove ${name.toLowerCase()}`, change(list().filter((_, n) => n !== i)))) ((open = undefined), draw())
        }))
      if (list().length > 1) row.children[1].classList.add('up')
      li.append(row)
      if (opened() !== i) return li
      const box = make('div', { className: 'fx-sliders' })
      box.append(
        ...slidersOf(e.kind).map(([key, { name, of, least, most, step }]) =>
          slider(name, { least, most: () => most, step: step ?? 0.01, says: step ? String : percent, get: () => (now()[key as SliderKey] as number | undefined) ?? of, to: (v) => set(withValue(now(), key, v)) })),
        ...(side ? [choice('Keep', SIDE_NAMES, () => now().side ?? 'right', (v) => void keep(`Change ${name.toLowerCase()}`, set(withValue(now(), 'side', v))))] : []),
        ...(color ? [colour(() => now().color ?? color, (v) => void keep(`Change ${name.toLowerCase()}`, set(withValue(now(), 'color', v))))] : []),
        ...times(i),
        ...(flashes ? [says(() => 'Flashing pictures can harm people with photosensitive epilepsy. One flash stays under three a second; two together may not.')] : []),
      )
      li.append(box)
      return li
    }))
    return ol
  }
  const where = () => {
    const box = make('div', { className: 'kinds fx-where' })
    box.setAttribute('role', 'group')
    box.setAttribute('aria-label', 'Where effects go')
    for (const [over, text, title] of [[false, 'On Scene', 'Effects go on the picked Scene, or the one at the playhead'], [true, 'Over film', 'Effects go over a stretch of the film, whatever Scenes are there: the marked range, or some seconds from the playhead on']] as const) {
      const b = make('button', { type: 'button', textContent: text, title })
      b.setAttribute('aria-pressed', String(overFilm === over))
      b.addEventListener('click', () => (openAt(undefined), (overFilm = over), draw()))
      box.append(b)
    }
    return box
  }
  const stretchFoot = () => {
    const change = (effects: OverFilm[]) => ({ effects })
    const times = (i: number) => {
      const one = () => o.over()[i]
      const [frame, last] = [1 / fps, () => Math.max(1, frameNear(o.duration(), fps))]
      const set = (more: Partial<OverFilm>) => change(o.over().map((e, n) => (n === i ? { ...e, ...more } : e)))
      return [
        slider('Starts', { least: 0, most: () => last() - 1, step: 1, says: (n) => seconds(n / fps), get: () => frameNear(one().start, fps), to: (n) => set({ start: tidyFine(n / fps), end: Math.max(one().end, tidyFine((n + 1) * frame)) }) }),
        slider('Ends', { least: 1, most: last, step: 1, says: (n) => seconds(n / fps), get: () => frameNear(one().end, fps), to: (n) => set({ end: tidyFine(n / fps), start: Math.min(one().start, tidyFine((n - 1) * frame)) }) }),
      ]
    }
    return [where(), o.over().length ? listFoot(o.over, change, times) : says(() => 'Press an effect above. It goes over the range you marked with I and O, or 3 seconds from the playhead on.')]
  }
  const sceneFoot = (at: number[]) => {
    if (at.length > 1) return [where(), says(() => `Press an effect to put it on all ${at.length} Scenes. Pick one Scene to change its effects.`)]
    const [i] = at
    const change = (effects: Effect[]) => ({ scenes: dressed(o.scenes(), [i], () => ({ effects })) })
    const list = () => effectsOf(i)
    const times = (n: number) => {
      const play = () => playStrip(stripOf(o.scenes()[i]), o.total(fileOf(o.scenes()[i])) ?? 0, fps)
      if (o.total(fileOf(o.scenes()[i])) === undefined) return []
      const [now, frames] = [() => timesOf(list()[n], play()), () => play().frames]
      const set = (start: number, end: number) => change(list().map((e, x) => (x === n ? withTimes(e, play(), start / fps, end >= frames() ? play().len : end / fps) : e)))
      const at = () => ({ start: frameNear(now().start, fps), end: Math.min(frames(), frameNear(now().end, fps)) })
      return [
        slider('Starts', { least: 0, most: () => frames() - 1, step: 1, says: (f) => seconds(f / fps), get: () => at().start, to: (f) => set(f, Math.max(at().end, f + 1)) }),
        slider('Ends', { least: 1, most: frames, step: 1, says: (f) => seconds(f / fps), get: () => at().end, to: (f) => set(Math.min(at().start, f - 1), f) }),
      ]
    }
    return [where(), head(() => fileOf(o.scenes()[i])), list().length ? listFoot(list, change, times) : says(() => 'Press an effect above. Few are more: one or two are enough for most Scenes.')]
  }
  const colourFoot = (at: number[]) => {
    const now = () => colorOf(at[0])
    const set = (key: ColourKey | 'strength') => (v: number) => ({ scenes: dressed(o.scenes(), at, ({ color }) => ({ color: withColour(color, key, v) })) })
    const both = (v: number) => (v > 0 ? `+${Math.round(v * 100)}` : String(Math.round(v * 100)))
    const row = make('div', { className: 'fx-buttons' })
    const before = make('button', { type: 'button', className: 'fx-button', textContent: 'Hold for before', title: 'Shows the film without effects and colour while you hold it' })
    const hold = (on: boolean) => () => (before.classList.toggle('held', on), o.bare(on))
    before.addEventListener('pointerdown', (e) => (before.setPointerCapture(e.pointerId), hold(true)()))
    for (const end of ['pointerup', 'pointercancel', 'blur']) before.addEventListener(end, () => before.classList.contains('held') && hold(false)())
    before.addEventListener('keydown', (e) => [' ', 'Enter'].includes(e.key) && (e.preventDefault(), e.repeat || hold(true)()))
    before.addEventListener('keyup', (e) => [' ', 'Enter'].includes(e.key) && hold(false)())
    const all = button('Same on all Scenes', () => keep('Same colour on all Scenes', { scenes: dressed(o.scenes(), [...o.scenes().keys()], () => ({ color: now() })) }), { title: 'Copies this look and these sliders to every Scene' })
    const reset = button('Reset', () => keep('Reset colour', { scenes: dressed(o.scenes(), at, () => ({ color: undefined })) }))
    update.push(() => void (reset.disabled = !hasColour(now())))
    row.append(before, all, reset)
    // Folded away until asked for: the looks need the room.
    const hand = make('details', { className: 'fx-hand', open: byHand })
    hand.append(make('summary', { textContent: 'By hand' }), ...(Object.keys(COLOURS) as ColourKey[]).map((key) => slider(COLOURS[key].name, { least: COLOURS[key].least, most: () => 1, step: 0.01, says: both, get: () => now()?.[key] ?? 0, to: set(key) })))
    hand.addEventListener('toggle', () => (byHand = hand.open))
    return [
      head(() => (at.length > 1 ? `${at.length} Scenes` : fileOf(o.scenes()[at[0]]))),
      ...(now()?.look ? [slider('Strength of the look', { least: 0, most: () => 1, step: 0.01, says: percent, get: () => now()?.strength ?? LOOK_STRENGTH, to: set('strength') })] : []),
      row,
      hand,
    ]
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
    if (select.now().effect.length) overFilm = true // the foot is about what is picked
    if (!front()) return
    const [at, cut] = [places(), joins.target()]
    const list = page === 'effect' ? (overFilm ? o.over() : at.length === 1 ? effectsOf(at[0]) : []) : []
    if (open !== undefined && !list[open]) open = undefined
    const key = JSON.stringify(page === 'join' ? [page, cut?.scene, cut?.join?.kind] : page === 'look' ? [page, at, !!(at.length && colorOf(at[0])?.look)] : [page, overFilm, overFilm ? 0 : at, opened(), list.map((e) => e.kind)])
    if (key !== built) {
      const had = foot.contains(document.activeElement) ? [...foot.querySelectorAll('button, input, select')].indexOf(document.activeElement!) : -1
      built = key
      update = []
      foot.replaceChildren(...(page === 'join' ? (cut ? joinFoot(cut.scene) : [says(() => 'A transition goes between two Scenes. This film has no cut yet.')])
        : page === 'effect' && overFilm ? stretchFoot() : !at.length ? [...(page === 'effect' ? [where()] : []), says(() => 'Pick a Scene on the Timeline.')] : page === 'effect' ? sceneFoot(at) : colourFoot(at)))
      if (had < 0) foot.scrollTop = 0
      else (foot.querySelectorAll<HTMLElement>('button, input, select')[had] ?? foot.querySelector<HTMLElement>('button, input'))?.focus({ preventScroll: true })
    }
    for (const f of update) f()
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
      o.show()
      if (page !== 'effect') turnTo('effect')
      overFilm = true
      draw()
    },
    focus: () => (o.show(), search.focus()),
  }
}
