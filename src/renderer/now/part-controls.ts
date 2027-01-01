import { clipControls, type CutOutButtons } from '../by-hand/clip-controls'
import { brandColours } from '../brand/film-brand'
import { icon } from '../icons'
import { overControls, type OverActions } from '../over/over-controls'
import type { OverItem } from '../over/over'
import { inTurn } from '../menus/turn'
import { wireWords } from '../stage/words'
import type { PartEdits } from '../timeline/part-edits'
import { timesBack } from '../timeline/part-times'
import { EASES, editKey, VALUES, type MovingName, type PartEdit, type PartValues } from '../viewer/edits'
import { fullColour, PART_EASES, type FilmPart, type PartEase } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { pointTimes } from '../timeline/point-edits'
import { pointRow } from './point-controls'

type Name = keyof PartEdit
// Its value, its name, how many of what is shown one is, what an edit of it is called, and what it says.
type Field = readonly [key: MovingName, title: string, scale: number, edit: string, says?: string]
const BOX: readonly Field[] = [['x', 'Left', 1, 'Move Part'], ['y', 'Top', 1, 'Move Part'], ['w', 'Width', 1, 'Size Part'], ['h', 'Height', 1, 'Size Part'], ['size', 'Text', 1, 'Size words', 'How large its letters are, in pixels of the film']]
const LOOKS: readonly Field[] = [['turn', 'Turn', 1, 'Turn Part', 'In degrees, to the right'], ['opacity', 'Opacity', 100, 'Fade Part', 'How much of it is seen, in percent: 0 is not at all']]
const MAX_COLOURS = 12
const RUN = 1000 // ms a dot takes along its curve
const STILL = matchMedia('(prefers-reduced-motion: reduce)')

// A curve's box is 100 x 100. A Part's place is at REST, so one that shoots past it still fits above.
export const [FLOOR, REST, SIDE] = [86, 28, 4]
export const pointOn = (ease: PartEase, p: number) => ({ x: SIDE + p * (100 - 2 * SIDE), y: FLOOR - EASES[ease](p) * (FLOOR - REST) })
export const curveOf = (ease: PartEase) =>
  Array.from({ length: 101 }, (_, i) => pointOn(ease, i / 100)).map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('')

const svgOf = (tag: string, attributes: Record<string, string>) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value)
  return el
}

/**
 * The controls of the picked Part (#103), in the panel at the right: its words, place, size, colour and easing. There is one only for a value the
 * Scene gives this Part, as no other can be changed; whether the drawing reads it KapeCut cannot tell. A value the user
 * changed has a button that puts the Scene's own back. What is typed or picked shows on the Stage at once and is kept, as one
 * step for Undo, when the field is left. Styles: part-controls.css.
 */
export function partControls(o: {
  size: Size
  hand: PartEdits
  /** A Part's values as they show now, the same with their points over time, and as its Scene gives them. */
  values(part: FilmPart): PartValues | undefined
  given(part: FilmPart): PartEdit | undefined
  own(part: FilmPart): PartEdit | undefined
  /** The size of the clip or photo it shows, when it is one the user put in (ADR 0031), and the values of another Part of its Scene. */
  clip(part: FilmPart): (Size & { photo: boolean }) | undefined
  /** Asks for another clip or photo in the place of this one. */
  swap(part: FilmPart): void
  /** The speaker of that clip without the background, or with it again (ADR 0033). */
  speaker(part: FilmPart): CutOutButtons
  beside(part: FilmPart, id: string): PartEdit | undefined
  /** What lies over the film, when that is what it is (ADR 0031), and what can be done with it. */
  over(part: FilmPart): OverItem | undefined
  overActions: OverActions
  /** Every colour the film has, in its order. */
  colours(): string[]
  /** Goes to a time at which the Part is in its place. */
  goTo(part: FilmPart): void
}) {
  const box = Object.assign(document.createElement('div'), { id: 'part-controls' })
  let part: FilmPart | undefined
  let built = '' // the Part and the values the controls are for
  let trying = false // the Stage shows a value that is not kept yet
  let update: (() => void)[] = []
  let play = (_tiles?: HTMLElement[]) => {}

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const change = (values: { [K in Name]?: PartEdit[K] | null }) => ({ [editKey(part!.file)]: { [part!.id!]: values } })
  const show = (values: PartEdit) => ((trying = true), hand.show(change(values)))
  const keep = (name: string, values: Parameters<typeof change>[0], hold?: string) => {
    trying = false
    if (!hand.mayEdit()) return hand.show(null)
    const changes = change(values)
    inTurn(() => hand.save(name, changes, hold))
  }
  const drop = () => ((trying = false), hand.show(null))
  const { hand } = o

  /** A row: what it is, the way back to the Scene's values, and its controls. */
  const row = (title: string, names: readonly Name[], ...controls: HTMLElement[]) => rowOf(title, names, () => Object.fromEntries(names.map((n) => [n, null])), ...controls)
  const rowOf = (title: string, names: readonly Name[], own: () => Parameters<typeof change>[0], ...controls: HTMLElement[]) => {
    const el = make('div', 'row')
    const head = make('div', 'head')
    const back = Object.assign(make('button', 'back'), { type: 'button', innerHTML: icon('arrow-undo') })
    back.setAttribute('aria-label', `Put back: ${title}`)
    head.append(make('span', '', title), back)
    back.addEventListener('click', () => keep(`Put back ${title.toLowerCase()}`, own()))
    el.append(head, ...controls)
    update.push(() => {
      const [now, own] = [o.given(part!)!, o.own(part!)!]
      const edited = names.filter((n) => own[n] !== undefined && now[n] !== own[n])
      back.hidden = !edited.length // and lets the focus go: in a field Undo would be the field's own
      back.title = `Changed by hand. Put back the clip's own: ${names.map((n) => own[n]).filter((v) => v !== undefined).join(', ')}`
    })
    box.append(el)
    return el
  }

  /** Its times, which the Timeline changes: here only while they are changed, for the way back. */
  const times = () => {
    const says = make('p')
    const el = rowOf('Times', ['from', 'to'], () => timesBack(o.given(part!)!, o.own(part!)!), says)
    el.classList.add('times')
    update.push(() => {
      const { from, to } = o.given(part!)!
      if (from === o.own(part!)!.from && to === o.own(part!)!.to) return el.remove()
      if (!el.isConnected) box.querySelector('.away')!.after(el)
      says.textContent = `${from!.toFixed(2)}s to ${to!.toFixed(2)}s of its clip`
    })
  }

  const words = () => {
    const field = Object.assign(make('textarea'), { rows: 2, ariaLabel: 'Words', title: 'Enter keeps them, Shift+Enter is a new line, Escape puts back what was there' })
    const past = Object.assign(make('p', 'past', 'These words do not fit their box. Write less, or make Text smaller or Width larger.'), { hidden: true, role: 'status' })
    const typed = wireWords(field, { show: (text) => show({ text }), keep: (text) => keep('Change words', { text }), drop, done: () => field.blur() })
    update.push(() => typed.set(o.values(part!)!.text!), () => (past.hidden = tooLong !== name(part)))
    const both = make('div')
    both.append(field, past)
    row('Words', ['text'], both)
  }

  const numbers = (own: PartEdit, fields: readonly Field[], name: string) => {
    const grid = make('div', fields === LOOKS ? 'numbers looks' : 'numbers')
    const given = fields.filter(([key]) => own[key] !== undefined)
    for (const [key, title, scale, edit, says] of given) {
      const label = make('label', '', title)
      const field = Object.assign(make('input'), { type: 'number', step: '1' })
      if (says) label.title = says
      label.append(field)
      let press = ''
      const read = (): PartEdit | undefined => {
        const value = field.valueAsNumber / scale
        const now: PartValues = { ...o.values(part!), [key]: value }
        // One that goes along a path may start or end outside.
        const there = !BOX.slice(0, 4).some(([k]) => k === key) || pointTimes(o.given(part!)!, 'place').length > 1 || (now.x! < o.size.w && now.y! < o.size.h && now.x! + now.w! > 0 && now.y! + now.h! > 0) // else the Scene refuses it
        return there && VALUES.get(key)![0](value) ? { [key]: value } : undefined
      }
      const fill = () => (field.value = String(Math.round(o.values(part!)![key]! * scale * 100) / 100))
      field.addEventListener('input', () => {
        const now = read()
        if (now) show(now)
      })
      field.addEventListener('change', () => {
        const now = read()
        if (now) return keep(edit, now, press || undefined)
        drop()
        fill()
        hand.say(`${title} was not changed: that number is too large or too small${key === 'turn' || key === 'opacity' ? '' : ', or puts the Part outside the picture'}`)
      })
      field.addEventListener('keydown', (e) => {
        if (/^Arrow(Up|Down)$/.test(e.key)) press = e.repeat && press ? press : crypto.randomUUID() // a held arrow is one step
        else press = ''
        if (e.key === 'Enter') return field.blur() // keeps it, and Undo is the film's again
        if (e.key !== 'Escape') return
        e.stopPropagation()
        drop()
        fill()
        field.blur()
      })
      update.push(() => document.activeElement === field && trying ? undefined : fill())
      grid.append(label)
    }
    if (given.length) row(name, given.map(([key]) => key), grid)
  }

  const colour = () => {
    const line = make('div', 'colours')
    const picker = Object.assign(make('input'), { type: 'color', ariaLabel: 'Any other colour', title: 'Any other colour' })
    const code = Object.assign(make('input'), { type: 'text', ariaLabel: 'Colour as a hex code', maxLength: 7, autocomplete: 'off' })
    const now = () => fullColour(o.values(part!)!.color!.toLowerCase())
    const read = () => {
      const typed = code.value.trim().replace(/^#?/, '#').toLowerCase()
      return VALUES.get('color')![0](typed) ? fullColour(typed) : undefined
    }
    const pick = (color: string) => keep('Change colour', { color })
    picker.addEventListener('input', () => show({ color: picker.value }))
    picker.addEventListener('change', () => pick(picker.value))
    code.addEventListener('input', () => {
      const color = read()
      if (color) show({ color })
    })
    code.addEventListener('change', () => {
      const color = read()
      if (color) return pick(color)
      drop()
      code.value = now()
      hand.say('That is no colour code. Type one like #f0a726, or pick a colour')
    })
    code.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') return code.blur()
      if (e.key !== 'Escape') return
      e.stopPropagation()
      drop()
      code.value = now()
      code.blur()
    })
    const own = brandColours(now, pick)
    update.push(own.update)
    let listed = ''
    const swatches = make('div', 'film')
    swatches.role = 'group'
    swatches.ariaLabel = 'Colours of the film'
    update.push(() => {
      // While one is tried out the film has it too: the row stays as it was.
      const all = trying ? listed.split(',') : o.colours().filter((c) => !own.has(c)).slice(0, MAX_COLOURS)
      if (all.join() !== listed) {
        const had = swatches.contains(document.activeElement)
        listed = all.join()
        swatches.replaceChildren(
          ...all.map((color) => {
            const swatch = Object.assign(make('button'), { type: 'button', title: color, ariaLabel: color })
            swatch.dataset.color = color
            swatch.style.background = color
            swatch.addEventListener('click', () => pick(color))
            return swatch
          }),
        )
        if (had) swatches.querySelector<HTMLElement>(`[data-color="${now()}"]`)?.focus()
      }
      for (const swatch of swatches.querySelectorAll('button')) swatch.ariaPressed = String(swatch.dataset.color === now())
      picker.value = now()
      if (document.activeElement !== code || !trying) code.value = now()
    })
    const any = make('div', 'any') // stay together where the row wraps
    any.append(picker, code)
    line.append(own.el, swatches, any)
    row('Colour', ['color'], line)
  }

  const easing = () => {
    const group = make('div', 'eases')
    group.role = 'group'
    group.ariaLabel = 'Easing'
    const tiles = PART_EASES.map((ease) => {
      const tile = Object.assign(make('button'), { type: 'button' })
      tile.dataset.ease = ease
      const curve = make('span', 'curve')
      const svg = svgOf('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' })
      svg.append(svgOf('path', { class: 'rest', d: `M0 ${REST}H100` }), svgOf('path', { d: curveOf(ease) }))
      curve.append(svg, make('i'))
      tile.append(curve, make('span', 'name', ease))
      tile.addEventListener('click', () => (keep('Change easing', { ease }), play([tile])))
      for (const type of ['pointerenter', 'focus']) tile.addEventListener(type, () => play([tile]))
      return tile
    })
    // Each dot goes along its curve as a Part would come in, once, and stays at the end.
    const began = new Map<HTMLElement, number>()
    let asked = 0
    const put = (tile: HTMLElement, p: number) => {
      const { x, y } = pointOn(tile.dataset.ease as PartEase, p)
      tile.querySelector('i')!.style.translate = `${x}% ${y}%` // the i is as large as the curve's box
    }
    const step = (now: number) => {
      asked = 0
      for (const [tile, from] of began) {
        const p = Math.min(1, Math.max(0, (now - from) / RUN))
        put(tile, p)
        if (p === 1 || !tile.isConnected) began.delete(tile)
      }
      if (began.size) asked = requestAnimationFrame(step)
    }
    play = (some = tiles) => {
      if (STILL.matches) return
      for (const tile of some) if (!began.has(tile)) began.set(tile, performance.now())
      asked ||= requestAnimationFrame(step)
    }
    for (const tile of tiles) put(tile, 1)
    update.push(() => tiles.forEach((t) => (t.ariaPressed = String(t.dataset.ease === o.values(part!)!.ease))))
    group.append(...tiles)
    row('Easing', ['ease'], group)
  }

  const name = (p: FilmPart | undefined) => p && `${p.file} ${p.id}`
  let tooLong: string | undefined
  const refresh = () => update.forEach((f) => f())

  return {
    box,
    part: () => part,
    /** The one Part picked, as it is now, or how many are. on: it is in the Frame on screen. */
    show(next: FilmPart | undefined, count: number, on: boolean) {
      const own = next && o.own(next)
      const key = own ? `${name(next)} ${Object.keys(own)}` : String(count)
      // A field being typed in is left first, so that what it holds goes to the Part before.
      if (key !== built && box.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
      part = own && next
      if (key !== built) {
        built = key
        update = []
        trying = false
        play = () => {}
        box.replaceChildren()
        if (own) {
          const away = make('div', 'away')
          const go = Object.assign(make('button', '', 'Go to it'), { type: 'button' })
          go.addEventListener('click', () => o.goTo(part!))
          away.append(make('span', '', 'Not on screen now.'), go)
          box.append(away)
          times()
          if (own.text !== undefined) words()
          const speaker: CutOutButtons = { has: () => o.speaker(part!).has(), all: () => o.speaker(part!).all(), cut: () => o.speaker(part!).cut(), back: () => o.speaker(part!).back() }
          const clip = own.zoom !== undefined && o.clip(next!)
          if (clip) {
            const more = clipControls({ size: o.size, hand, clip, swap: () => o.swap(part!), speaker, part: () => part!, given: (id) => (id ? o.beside(part!, id) : o.given(part!)) })
            box.append(...more.rows)
            update.push(more.update)
          }
          const over = o.over(next!)
          if (over) {
            const more = overControls({ size: o.size, hand, part: () => part!, item: over, values: () => o.given(part!)!, speaker, actions: o.overActions })
            box.append(...more.rows)
            update.push(more.update)
          }
          numbers(own, BOX, own.x === undefined ? 'Size' : 'Place')
          numbers(own, LOOKS, 'Look')
          if (own.color !== undefined) colour()
          if (own.ease !== undefined) easing()
          if ([...BOX, ...LOOKS].some(([key]) => own[key] !== undefined)) {
            const points = pointRow(hand, () => part!)
            box.append(points.el)
            update.push(points.update)
          }
          if (!box.querySelector('.row:not(.times)')) box.append(make('p', '', 'Its clip gives this Part no words, place, colour or easing to change. Its times are on the Timeline.'))
        } else if (count > 1) box.append(make('p', '', `${count} Parts are picked. Drag one of them on the Stage, or use the arrow keys there, to move them together.`))
        refresh()
        play()
      } else refresh()
      const away = box.querySelector<HTMLElement>('.away')
      if (away) away.hidden = on
    },
    /** Has the keys go to the first field, or to the first thing to press where there is none. */
    focus() {
      const first = (what: string) => [...box.querySelectorAll<HTMLElement>(what)].find((el) => el.checkVisibility())
      const el = first('textarea, input, select') ?? first('.row button:not(.back)')
      el?.focus()
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) el.select()
    },
    /** The words of this Part go past their box; undefined: of none. */
    past(which: FilmPart | undefined) {
      tooLong = name(which)
      if (part && o.own(part)) refresh() // it can be out of the film already, a moment before what is picked says so
    },
  }
}
