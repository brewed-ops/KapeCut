import { clipName } from '../viewer/clip-name'
import { $ } from '../dom'
import { commandNow, runCommand, watchCommands, type CommandId } from '../menus/commands'
import { shifted, slidersOf, timesOf, withColour, withTimes, withValue, dressed, hasColour, type SliderKey } from '../effects/dress'
import { isCaption } from '../over/over'
import type { OnFilm } from '../effects/on-film'
import type { wireJoins } from '../timeline/join-ui'
import { colourOf, JOIN_NAMES, joinLike, SIDE_NAMES, takes, withColour as joinColour, withSide } from '../timeline/join-rows'
import type { Select } from '../timeline/select-ui'
import { only, type Picked } from '../timeline/selection'
import { LEFT_ALONE, type MusicDown } from '../timeline/music-down'
import { faded, louder, loudest } from '../timeline/sound-edits'
import { COLOURS, EFFECTS, LOOK_STRENGTH, type ColourKey, type Effect, type OverFilm } from '../viewer/effects'
import type { FilmPart } from '../viewer/parts'
import type { Audio } from '../viewer/project'
import { frameNear, tidyFine } from '../viewer/project-time'
import { HOW_FAR } from '../viewer/loud'
import { MAX_VOLUME, playSound } from '../viewer/sounds'
import { fileOf, playStrip, stripOf, type JoinKind, type Side } from '../viewer/strips'
import { button, fields, make, percent, seconds } from './fields'

/** The pages of a clip's controls. */
const PAGES = { picture: 'Picture', speed: 'Speed', colour: 'Colour', effects: 'Effects' } as const
export type Page = keyof typeof PAGES
/** What a Part is, in a word, by its Lane. */
const PART_KINDS = { type: 'Words', layout: 'Picture', camera: 'Camera', light: 'Colour' } as const
const KINDS: Record<Exclude<Picked['kind'], 'several' | 'strip'>, [one: string, many: string]> = { sound: ['Sound', 'sounds'], part: ['Part', 'Parts'], over: ['On top', 'things on top'], join: ['Transition', 'transitions'], effect: ['Effect', 'effects'] }

/**
 * The panel at the right: the controls of what is picked, and of the film while nothing is (docs/design/editor-by-hand.md, 2). There is one
 * place for each control; what can be added stands apart, at the left. The controls of a Part are part-controls.ts, put in here as `part`.
 * Built anew only when it is about something else, so a field keeps the focus and a slider its drag. Styles: controls.css.
 */
export function wireControls(o: {
  fps: number
  select: Select
  joins: Pick<ReturnType<typeof wireJoins>, 'target' | 'put' | 'putAll' | 'change'>
  film: OnFilm
  /** Seconds a Scene, or a sound's file, is long, once it opened. */
  total(file: string): number | undefined
  lengthOf(file: string): number | undefined
  duration(): number
  music: Pick<MusicDown, 'of'>
  /** Shows the film without effects and colour while `on`. */
  bare(on: boolean): void
  playFrom(t: number): void
  /** The Parts of clip `at` that can be picked, in the order they come; picking one shows it. */
  partsOf(at: number): readonly FilmPart[]
  pick(part: FilmPart): void
  /** The controls of one Part, and the Part they are about. */
  part: HTMLElement
  partNow(): FilmPart | undefined
  name(): string
  /** What the film is, in a line. */
  about(): string
  captions(): string
  toCaptions(): void
}) {
  const { select, joins, film, fps } = o
  const [title, name, meta, pages, body, own] = ['controls-title', 'controls-name', 'controls-meta', 'controls-pages', 'controls-body', 'controls-film'].map($)
  body.after(o.part)
  let page: Page = 'picture'
  let open: number | undefined // the effect of the clip whose sliders show; over the film it is the one picked
  let byHand = false // the colour sliders show
  let f = fields()

  const act = (id: CommandId, text?: string) => {
    const b = button('', () => runCommand(id))
    f.also(() => {
      const now = commandNow(id)
      b.textContent = text ?? now.label
      b.disabled = !now.enabled
      if (now.checked !== undefined) b.setAttribute('aria-pressed', String(now.checked))
    })
    return b
  }
  const buttons = (...of: HTMLElement[]) => {
    const row = make('div', { className: 'fx-buttons' })
    row.append(...of)
    return row
  }

  // A transition
  const joinControls = () => {
    const cut = () => joins.target()!
    const join = () => cut().join!
    const { scene } = cut()
    const longer = (n: number) => ({ ...join(), length: tidyFine(n / fps) })
    return [
      f.choice('Kind', JOIN_NAMES, () => join().kind, (kind) => joins.change(cut(), joinLike(kind as JoinKind, join()))),
      f.slider('Length', {
        least: 1, most: () => Math.max(1, cut().most), step: 1, says: (n) => seconds(n / fps),
        get: () => frameNear(cut().end - cut().start, fps),
        to: (n) => film.try({ scenes: film.scenes().map((s, i) => (i === scene ? { ...stripOf(s), join: longer(n) } : s)) }),
        keep: (n, hold) => void (joins.change(cut(), longer(n), hold) || film.try(null)),
      }),
      ...(takes(join().kind, 'side') ? [f.choice('From', SIDE_NAMES, () => join().side ?? 'right', (side) => joins.change(cut(), withSide(join(), side as Side)))] : []),
      ...(takes(join().kind, 'color') ? [f.colour(() => colourOf(join()), (color) => joins.change(cut(), joinColour(join(), color)))] : []),
      f.says(() => {
        const c = cut()
        if (c.end <= c.start) return 'No room: one of the two clips has a single Frame there.'
        return c.still.length ? `${c.still.join(' and ')} ${c.still.length > 1 ? 'have' : 'has'} no more picture past the cut, so it stands still there. Trim a little off to give it some.` : ''
      }),
      buttons(
        button('Play it', () => o.playFrom(Math.max(0, cut().start - 0.6))),
        button('On all cuts', () => joins.putAll(join()), { title: 'The same transition on every cut of the film' }),
        button('Remove', () => joins.put(cut(), undefined)),
      ),
    ]
  }

  // Effects, of a clip or over the film, in their order, and the sliders of the open one
  const slide = (label: string, change: (v: number) => Parameters<OnFilm['keep']>[1]) => ({ to: (v: number) => film.try(change(v)), keep: (v: number, hold: string) => void film.keep(`Change ${label.toLowerCase()}`, change(v), hold) })
  const effectList = <E extends Effect | OverFilm>(list: () => readonly E[], change: (to: E[]) => Parameters<OnFilm['keep']>[1], opened: number | undefined, openAt: (i: number | undefined) => void, times: (i: number) => HTMLElement[]) => {
    const ol = make('ol', { className: 'fx-list' })
    ol.append(...list().map((e, i) => {
      const { name, side, color, flashes } = EFFECTS[e.kind]
      const li = make('li')
      const now = () => list()[i]
      const set = (next: E) => change(list().map((x, n) => (n === i ? next : x)))
      const row = make('div', { className: 'fx-one' })
      const head = make('button', { type: 'button', className: 'fx-name', textContent: name })
      head.setAttribute('aria-expanded', String(opened === i))
      head.addEventListener('click', () => openAt(opened === i ? undefined : i))
      const move = (by: number) => () => {
        if (!film.keep('Change order of effects', change(shifted(list(), i, by)))) return
        if (open !== undefined) open = open === i ? i + by : open === i + by ? i : open
        draw()
      }
      row.append(head, ...(list().length > 1 ? [f.small('chevron-down', `${name} earlier`, move(-1), () => i === 0), f.small('chevron-down', `${name} later`, move(1), () => i === list().length - 1)] : []),
        f.small('dismiss', `Remove ${name.toLowerCase()}`, () => {
          if (film.keep(`Remove ${name.toLowerCase()}`, change(list().filter((_, n) => n !== i)))) ((open = undefined), draw())
        }))
      if (list().length > 1) row.children[1].classList.add('up')
      li.append(row)
      if (opened !== i) return li
      const box = make('div', { className: 'fx-sliders' })
      box.append(
        ...slidersOf(e.kind).map(([key, { name, of, least, most, step }]) =>
          f.slider(name, { least, most: () => most, step: step ?? 0.01, says: step ? String : percent, get: () => (now()[key as SliderKey] as number | undefined) ?? of, ...slide(name, (v) => set(withValue(now(), key, v))) })),
        ...(side ? [f.choice('Keep', SIDE_NAMES, () => now().side ?? 'right', (v) => void film.keep(`Change ${name.toLowerCase()}`, set(withValue(now(), 'side', v))))] : []),
        ...(color ? [f.colour(() => now().color ?? color, (v) => void film.keep(`Change ${name.toLowerCase()}`, set(withValue(now(), 'color', v))))] : []),
        ...times(i),
        ...(flashes ? [f.says(() => 'Flashing pictures can harm people with photosensitive epilepsy. One flash stays under three a second; two together may not.')] : []),
      )
      li.append(box)
      return li
    }))
    return ol
  }
  const overControls = () => {
    const times = (i: number) => {
      const one = () => film.over()[i]
      const [frame, last] = [1 / fps, () => Math.max(1, frameNear(o.duration(), fps))]
      const set = (more: Partial<OverFilm>) => ({ effects: film.over().map((e, n) => (n === i ? { ...e, ...more } : e)) })
      return [
        f.slider('Starts', { least: 0, most: () => last() - 1, step: 1, says: (n) => seconds(n / fps), get: () => frameNear(one().start, fps), ...slide('Starts', (n) => set({ start: tidyFine(n / fps), end: Math.max(one().end, tidyFine((n + 1) * frame)) })) }),
        f.slider('Ends', { least: 1, most: last, step: 1, says: (n) => seconds(n / fps), get: () => frameNear(one().end, fps), ...slide('Ends', (n) => set({ end: tidyFine(n / fps), start: Math.min(one().start, tidyFine((n - 1) * frame)) })) }),
      ]
    }
    return [effectList(film.over, (effects) => ({ effects }), select.now().effect[0], (i) => (i === undefined ? select.clear() : select.set(only('effect', i))), times)]
  }
  const clipEffects = (at: readonly number[]) => {
    if (at.length > 1) return [f.says(() => `Press one in Effects to put it on all ${at.length} clips. Pick one clip to change what it has.`)]
    const [i] = at
    if (!film.effectsOf(i).length) return [f.says(() => 'None yet. Press one in Effects, at the left. One or two are enough for most clips.')]
    const change = (effects: Effect[]) => ({ scenes: dressed(film.scenes(), [i], () => ({ effects })) })
    const list = () => film.effectsOf(i)
    const times = (n: number) => {
      const file = () => fileOf(film.scenes()[i])
      if (o.total(file()) === undefined) return []
      const play = () => playStrip(stripOf(film.scenes()[i]), o.total(file()) ?? 0, fps)
      const [now, frames] = [() => timesOf(list()[n], play()), () => play().frames]
      const set = (start: number, end: number) => change(list().map((e, x) => (x === n ? withTimes(e, play(), start / fps, end >= frames() ? play().len : end / fps) : e)))
      const at = () => ({ start: frameNear(now().start, fps), end: Math.min(frames(), frameNear(now().end, fps)) })
      return [
        f.slider('Starts', { least: 0, most: () => frames() - 1, step: 1, says: (n) => seconds(n / fps), get: () => at().start, ...slide('Starts', (n) => set(n, Math.max(at().end, n + 1))) }),
        f.slider('Ends', { least: 1, most: frames, step: 1, says: (n) => seconds(n / fps), get: () => at().end, ...slide('Ends', (n) => set(Math.min(at().start, n - 1), n)) }),
      ]
    }
    return [effectList(list, change, open, (n) => ((open = n), draw()), times)]
  }

  // Colour
  const clipColour = (at: readonly number[]) => {
    const now = () => film.colorOf(at[0])
    const set = (key: ColourKey | 'strength') => (v: number) => ({ scenes: dressed(film.scenes(), [...at], ({ color }) => ({ color: withColour(color, key, v) })) })
    const both = (v: number) => (v > 0 ? `+${Math.round(v * 100)}` : String(Math.round(v * 100)))
    const before = make('button', { type: 'button', className: 'fx-button', textContent: 'Hold for before', title: 'Shows the film without effects and colour while you hold it' })
    const hold = (on: boolean) => () => (before.classList.toggle('held', on), o.bare(on))
    before.addEventListener('pointerdown', (e) => (before.setPointerCapture(e.pointerId), hold(true)()))
    for (const end of ['pointerup', 'pointercancel', 'blur']) before.addEventListener(end, () => before.classList.contains('held') && hold(false)())
    before.addEventListener('keydown', (e) => [' ', 'Enter'].includes(e.key) && (e.preventDefault(), e.repeat || hold(true)()))
    before.addEventListener('keyup', (e) => [' ', 'Enter'].includes(e.key) && hold(false)())
    const all = button('Same on all clips', () => film.keep('Same colour on all clips', { scenes: dressed(film.scenes(), [...film.scenes().keys()], () => ({ color: now() })) }), { title: 'Copies this look and these sliders to every clip' })
    const reset = button('Reset', () => film.keep('Reset colour', { scenes: dressed(film.scenes(), [...at], () => ({ color: undefined })) }))
    f.also(() => void (reset.disabled = !hasColour(now())))
    // Folded away until asked for: a look is enough for most.
    const hand = make('details', { className: 'fx-hand', open: byHand })
    hand.append(make('summary', { textContent: 'By hand' }), ...(Object.keys(COLOURS) as ColourKey[]).map((key) => f.slider(COLOURS[key].name, { least: COLOURS[key].least, most: () => 1, step: 0.01, says: both, get: () => now()?.[key] ?? 0, ...slide(COLOURS[key].name, set(key)) })))
    hand.addEventListener('toggle', () => (byHand = hand.open))
    return [
      ...(now()?.look ? [f.slider('Strength of the look', { least: 0, most: () => 1, step: 0.01, says: percent, get: () => now()?.strength ?? LOOK_STRENGTH, ...slide('Strength of the look', set('strength')) })] : [f.says(() => 'No look yet. Press one in Colour, at the left, or set it by hand.')]),
      buttons(before, all, reset),
      hand,
    ]
  }

  // A sound
  const soundControls = (i: number) => {
    const now = () => select.film().audio[i]
    const length = o.lengthOf(now().file)
    const keep = (name: string, to: (a: Audio) => Audio) => (_v: number, hold: string) => void (select.changeSound(i, now(), to(now()), name, hold) || draw())
    const placed = () => o.music.of(now()) === 'placed'
    const fade = (label: string, end: 'start' | 'end') =>
      f.slider(label, {
        least: 0, most: () => Math.min(5, playSound(now(), length!).len), step: 0.1, says: seconds,
        get: () => playSound(now(), length!)[end === 'start' ? 'fadeIn' : 'fadeOut'],
        keep: (v, hold) => keep(label, (a) => faded(a, length!, end, v))(v, hold),
      })
    return [
      f.slider('Volume', { least: 0, most: () => MAX_VOLUME, step: 0.05, says: percent, get: () => loudest(now(), placed()), keep: (v, hold) => keep('Change volume', (a) => louder(a, v - loudest(a, placed()), placed()))(v, hold) }),
      ...musicDown(i),
      ...(length === undefined || 'scene' in now() ? [] : [fade('Fade in', 'start'), fade('Fade out', 'end')]),
      ...soundActs(),
    ]
  }
  /** Music goes down where somebody speaks (ADR 0043). */
  const musicDown = (i: number) => {
    const now = () => select.film().audio[i]
    const whose = o.music.of(now())
    if (!whose) return []
    const set = (name: string, to: (a: Audio) => Audio, hold?: string) => void (select.changeSound(i, now(), to(now()), name, hold) || draw())
    if (whose === 'own') return [f.says(() => LEFT_ALONE), buttons(button('Let KapeCut turn it down', () => set('Music down under a voice', ({ points: _, ...a }) => ({ ...a, down: a.down || HOW_FAR }), crypto.randomUUID()), { title: 'Your volume points go, and KapeCut sets its own where somebody speaks. Undo brings yours back' }))]
    const on = button('Down under a voice', () => set('Music down under a voice', (a) => ({ ...a, down: a.down ? 0 : HOW_FAR })), { title: 'Where somebody speaks this music goes down softly, and comes back after' })
    f.also(() => on.setAttribute('aria-pressed', String(!!now().down)))
    return [
      buttons(on),
      ...(now().down ? [f.slider('How far down', { least: 0.05, most: () => 1, step: 0.05, says: percent, get: () => now().down ?? HOW_FAR, keep: (v, hold) => set('Change how far music goes down', (a) => ({ ...a, down: v }), hold) }), f.says(() => (now().locked ? 'This music is locked, so its volume points stay where they are.' : now().points ? '' : 'Nobody speaks while it plays.'))] : []),
    ]
  }
  const soundActs = () => [buttons(act('mute-sound', 'Mute'), act('solo-sound', 'Hear it alone'), act('lock-sound', 'Lock')), buttons(act('split', 'Split'), act('add-point', 'Volume point'), act('free-sound', 'Take off its clip'), act('remove', 'Remove'))]

  const clipPicture = (at: readonly number[]) => {
    if (at.length === 1 && o.part.childElementCount) return []
    const there = at.length === 1 ? o.partsOf(at[0]) : []
    const list = make('ul', { className: 'clip-parts' })
    list.append(...there.map((part) => {
      const [li, b] = [make('li'), button('', () => o.pick(part), { title: `Pick ${part.label}` })]
      b.append(make('span', { className: 'dotted', textContent: part.label }), make('small', { textContent: PART_KINDS[part.lane] }))
      b.style.setProperty('--lane', `var(--crew-${part.lane})`)
      li.append(b)
      return li
    }))
    return [f.says(() => (at.length > 1 ? 'Pick one clip to change its picture.' : there.length ? 'Pick what to change, here or in the picture.' : 'Click a thing in the picture to change its words, place or colour.')), ...(there.length ? [list] : []), ...(commandNow('editable-prompt').enabled ? [buttons(act('editable-prompt'))] : [])]
  }
  const clipControls: Record<Page, (at: readonly number[]) => HTMLElement[]> = {
    picture: clipPicture,
    speed: () => [buttons(act('speed'), act('hold', 'Hold the picture')), buttons(act('scene-off'), act('split', 'Split')), buttons(act('free-sound', 'Take its sound off'), act('remove', 'Remove'))],
    colour: clipColour,
    effects: clipEffects,
  }
  for (const [id, text] of Object.entries(PAGES)) {
    const tab = make('button', { type: 'button', textContent: text })
    tab.dataset.page = id
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-controls', 'controls-body')
    tab.addEventListener('click', () => ((page = id as Page), draw()))
    pages.append(tab)
  }
  pages.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    const tabs = [...pages.children] as HTMLElement[]
    if (!step) return
    const next = tabs[(tabs.indexOf(e.target as HTMLElement) + step + tabs.length) % tabs.length]
    next.click()
    next.focus()
  })

  const headOf = (what: Picked | undefined): [title: string, name: string, meta: string] => {
    if (!what) return ['Film', o.name(), o.about()]
    if (what.kind === 'several') return ['Picked', 'Several things', '']
    const { kind, places } = what
    const [at] = places
    if (kind === 'strip') {
      const row = select.rows()[at]
      return ['Clip', places.length > 1 ? `${places.length} clips` : clipName(film.scenes()[at]), places.length > 1 || !row ? '' : seconds(row.end - row.start)]
    }
    const [one, many] = KINDS[kind]
    if (places.length > 1) return [one, `${places.length} ${many}`, '']
    if (kind === 'sound') return [one, select.film().audio[at].file, '']
    if (kind === 'join') return [one, `Into ${clipName(film.scenes()[at])}`, '']
    if (kind === 'effect') return [one, EFFECTS[film.over()[at].kind].name, 'Over the film']
    const part = o.partNow()
    return [part && isCaption(part) ? 'Caption' : part?.lane === 'type' ? 'Words' : one, part?.label ?? '', part ? `${seconds(part.start)} to ${seconds(part.end)}` : '']
  }

  let built = ''
  const draw = () => {
    const what = select.what()
    const places = what && what.kind !== 'several' ? what.places : []
    const [at] = places
    // A thing can be out of the film a moment before what is picked says so.
    if ((what?.kind === 'join' && !joins.target()?.join) || (what?.kind === 'effect' && !film.over()[at]) || (what?.kind === 'sound' && !select.film().audio[at])) return
    const list = what?.kind === 'effect' ? film.over() : what?.kind === 'strip' && places.length === 1 ? film.effectsOf(at) : []
    if (what?.kind === 'strip' && open !== undefined && !list[open]) open = undefined
    const strip = what?.kind === 'strip'
    const part = what?.kind === 'part' || what?.kind === 'over'
    const [kind, called, more] = headOf(what)
    ;[title.textContent, name.textContent, meta.textContent] = [kind, called, more]
    name.title = called
    pages.hidden = !strip
    own.hidden = !!what
    o.part.hidden = !(part || (strip && page === 'picture' && places.length === 1))
    const caption = part && !!o.partNow() && isCaption(o.partNow()!)
    body.hidden = !what || (part && !caption)
    for (const tab of pages.children) {
      const on = (tab as HTMLElement).dataset.page === page
      tab.setAttribute('aria-selected', String(on))
      ;(tab as HTMLElement).tabIndex = on ? 0 : -1
    }
    const key = JSON.stringify([what, caption, strip && page, open, list.map((e) => e.kind), strip && page === 'colour' && !!film.colorOf(at)?.look, strip && page === 'picture' && [o.part.childElementCount > 0, ...(places.length === 1 ? o.partsOf(at).map((p) => [p.id, p.label]) : [])], what?.kind === 'join' && joins.target()?.join?.kind, what?.kind === 'sound' && [select.film().audio[at]?.file, o.lengthOf(select.film().audio[at]?.file) !== undefined, o.music.of(select.film().audio[at]), !!select.film().audio[at]?.down]])
    if (key !== built) {
      const had = body.contains(document.activeElement) ? [...body.querySelectorAll('button, input, select')].indexOf(document.activeElement!) : -1
      built = key
      f = fields()
      body.replaceChildren(
        ...(caption ? [buttons(button('All captions', o.toCaptions, { title: 'How they look, where they stand, and each line' }))] : !what || part ? [] : what.kind === 'several' ? [f.says(() => 'They move, copy and go together. Pick one to change it.'), buttons(act('duplicate'), act('remove', 'Remove'))]
          : what.kind === 'join' ? joinControls() : what.kind === 'effect' ? overControls() : what.kind === 'sound' ? (places.length > 1 ? soundActs() : soundControls(at)) : clipControls[page](places)))
      if (had < 0) body.scrollTop = 0
      else (body.querySelectorAll<HTMLElement>('button, input, select')[had] ?? body.querySelector<HTMLElement>('button, input'))?.focus({ preventScroll: true })
    }
    f.update()
    if (!what) $('film-captions-now').textContent = o.captions()
  }
  $('film-captions').addEventListener('click', o.toCaptions)
  const offer = $('film-editable')
  offer.querySelector('button')!.addEventListener('click', () => runCommand('editable-prompt'))
  watchCommands(() => {
    const { enabled, label } = commandNow('editable-prompt')
    ;[offer.hidden, offer.querySelector('button')!.textContent] = [!enabled, label]
    draw()
  })
  // None of these keys is the transport's here.
  $('controls').addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey || e.altKey) && [' ', 'Enter', 'Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) e.stopPropagation()
  })
  draw()
  return {
    /** Something else is picked, or the film was laid out anew. */
    draw,
    /** A tile was put on the picked clip: the page that has it, and which of its effects is open. */
    show(to: Page, effect?: number) {
      page = to
      open = effect
      draw()
    },
  }
}
