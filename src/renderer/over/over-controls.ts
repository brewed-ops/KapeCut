import { speakerButtons, type CutOutButtons } from '../by-hand/clip-controls'
import type { PartEdits } from '../timeline/part-edits'
import type { PartEdit, Way } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { brandColours, fillFonts, filmBrand } from '../brand/film-brand'
import { looksIn } from '../brand/in-film'
import { canBeBold, lookOf, restyled, weightOf } from './looks'
import type { OverItem, OverKind } from './over'

const WAYS: [Way, string, OverKind[]?][] = [
  ['none', 'Nothing'], ['fade', 'Fade'], ['pop', 'Pop'], ['up', 'Slide up'], ['side', 'Slide from the side'], ['blur', 'Out of a blur'],
  ['typed', 'Typed', ['words']], ['typed', 'Drawn', ['picture', 'clip', 'shape']], ['words', 'Word by word', ['words']],
]

export type OverActions = { duplicate(part: FilmPart): void; remove(part: FilmPart): void; order(part: FilmPart, way: 'front' | 'forward' | 'back'): void; /** Seconds the film is long. */ duration(): number }

/**
 * What a thing over the film has more than any Part (ADR 0031): its look, font, colours, edge and shadow, how it comes and goes, and what is in front. All of
 * it is values of its Part, kept as every hand edit is.
 */
export function overControls(o: { size: Size; hand: PartEdits; part(): FilmPart; item: OverItem; values(): PartEdit; speaker: CutOutButtons; actions: OverActions }) {
  const { hand, item } = o
  const rows: HTMLElement[] = []
  const updates: (() => void)[] = []
  const change = (values: PartEdit) => hand.change(o.part(), values)
  const save = (name: string, values: PartEdit) => hand.put(name, change(values))
  const make = <K extends 'div' | 'span' | 'button' | 'select' | 'option' | 'label' | 'input'>(tag: K, more: { [name: string]: string } = {}): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), more)
  const row = (title: string, className: string, ...inside: HTMLElement[]) => {
    const el = make('div', { className: 'row over' })
    const head = make('div', { className: 'head' })
    head.append(make('span', { textContent: title }))
    const box = make('div', { className, role: 'group', ariaLabel: title })
    box.append(...inside)
    el.append(head, box)
    rows.push(el)
  }
  const button = (text: string, title: string, press: () => void, on?: () => boolean) => {
    const el = make('button', { type: 'button', textContent: text, title })
    el.addEventListener('click', press)
    if (on) updates.push(() => (el.ariaPressed = String(on())))
    return el
  }
  const select = (name: string, list: [string, string][], now: () => string, pick: (value: string) => void) => {
    const el = make('select', { ariaLabel: name })
    el.append(...list.map(([value, text]) => make('option', { value, textContent: text })))
    el.addEventListener('change', () => pick(el.value))
    el.addEventListener('keydown', (e) => e.stopPropagation())
    updates.push(() => (el.value = now()))
    return el
  }
  const slider = (name: string, key: keyof PartEdit, max: number, edit: string, more: () => PartEdit = () => ({})) => {
    const label = make('label', { textContent: name })
    const el = make('input', { type: 'range', min: '0', max: String(max), step: String(max / 100), ariaLabel: name })
    label.append(el)
    const values = (): PartEdit => ({ ...more(), [key]: el.valueAsNumber })
    el.addEventListener('input', () => hand.show(change(values())))
    el.addEventListener('change', () => save(edit, values()))
    el.addEventListener('keydown', (e) => e.stopPropagation()) // the arrows are the slider's here
    updates.push(() => document.activeElement === el || (el.value = String(o.values()[key] ?? 0)))
    return label
  }
  /** A colour, or none where it can go. */
  const colour = (name: string, key: 'ground' | 'accent' | 'edge', none: boolean, more: () => PartEdit = () => ({})) => {
    const label = make('label', { textContent: name })
    const el = make('input', { type: 'color', ariaLabel: name })
    const own = brandColours(() => String(o.values()[key] ?? ''), (hex) => save('Change colour', { ...more(), [key]: hex }))
    updates.push(own.update)
    label.append(own.el, el)
    el.addEventListener('input', () => hand.show(change({ ...more(), [key]: el.value })))
    el.addEventListener('change', () => save('Change colour', { ...more(), [key]: el.value }))
    updates.push(() => (el.value = String(o.values()[key] || '#141210')))
    if (none) label.append(button('None', `No ${name.toLowerCase()}`, () => save('Change colour', { [key]: '' }), () => !o.values()[key]))
    return label
  }

  const words = item.kind === 'words'
  if (item.kind !== 'picture' && item.kind !== 'clip') {
    const own = looksIn(filmBrand()).filter((l) => l.kind === item.kind)
    row('Look', 'fields', select('Look', [['', 'Your own'], ...own.map((l) => [l.id, l.name] as [string, string])], () => (lookOf(item.kind, o.values(), own) ?? lookOf(item.kind, o.values()))?.id ?? '', (id) => {
      const look = own.find((l) => l.id === id)
      if (look) save('Change look', { ...restyled(look, o.size), ...(item.kind === 'shape' && { shape: look.values.shape }) })
      else updates.forEach((f) => f())
    }))
  }
  if (words) {
    const heavy = () => (o.values().weight ?? 400) >= 700
    const ownFile = (font: string) => Object.values(filmBrand()?.fonts ?? {}).some((f) => f.file && f.family === font)
    const fonts = select('Font', [], () => String(o.values().font), (font) => save('Change font', { font, weight: ownFile(font) ? 400 : weightOf(font) }))
    const fill = fillFonts(fonts)
    fill()
    updates.unshift(fill)
    row('Font', 'fields', fonts)
    const bold = button('Bold', 'Heavier letters', () => save('Bold', { weight: heavy() ? 500 : 800 }), heavy)
    updates.push(() => (bold.disabled = !canBeBold(String(o.values().font)) || ownFile(String(o.values().font))))
    row('Letters', 'kinds', bold, button('CAPITALS', 'All in capitals', () => save('Capitals', { caps: !o.values().caps }), () => !!o.values().caps))
    row('Side', 'kinds', ...(['left', 'center', 'right'] as const).map((align) => button({ left: 'Left', center: 'Middle', right: 'Right' }[align], 'Where the words stand in their box', () => save('Change side', { align }), () => o.values().align === align)))
    row('Box', 'fields', colour('Box', 'ground', true, () => (['box', 'rows', 'tag', 'bubble', 'card', 'step'].includes(String(o.values().form)) ? {} : { form: 'box' })), slider('Corners', 'round', 1, 'Round corners'))
    row('Second', 'fields', colour('Colour', 'accent', false))
  } else if (item.kind === 'shape') row('Corners', 'fields', slider('Round', 'round', 1, 'Round corners'))
  else {
    row('Shape', 'fields', slider('Corners', 'round', 1, 'Round corners'))
    row('Crop', 'fields', slider('Closer', 'zoom', 4, 'Crop'), slider('Across', 'panx', 1, 'Crop'), slider('Up, down', 'pany', 1, 'Crop'))
    for (const [i, key] of (['zoom', 'panx', 'pany'] as const).entries()) (rows.at(-1)!.querySelectorAll('input')[i].min = key === 'zoom' ? '1' : '-1')
    const flips = (axis: 'x' | 'y') => () => String(o.values().flip ?? '').includes(axis)
    const flip = (axis: 'x' | 'y') => () => save('Mirror', { flip: (['x', 'y'] as const).filter((a) => (a === axis ? !flips(a)() : flips(a)())).join('') as '' })
    row('Turned', 'kinds', button('Mirror', 'Left and right change places', flip('x'), flips('x')), button('Upside down', 'Top and bottom change places', flip('y'), flips('y')))
  }
  if (item.kind === 'clip') {
    const { buttons, update } = speakerButtons(button, o.speaker)
    row('Speaker', 'kinds', ...buttons)
    updates.push(update)
  }
  const line = () => ({ ...(!o.values().edgew && { edgew: words ? 0.06 : 0.03 }) })
  row('Outline', 'fields', colour('Outline', 'edge', true, line), slider('Width', 'edgew', words ? 0.2 : 0.15, 'Outline', () => (o.values().edge ? {} : { edge: '#141210' })))
  row('Shadow', 'fields', slider('Shadow', 'shadow', 1, 'Shadow'))

  const ways = WAYS.filter(([, , kinds]) => !kinds || kinds.includes(item.kind)).map(([id, name]) => [id, name] as [string, string])
  row('Comes in', 'fields', select('Comes in', ways, () => o.values().in ?? 'none', (way) => save('Change way in', { in: way as Way })), slider('Seconds', 'inlen', 3, 'Change way in'))
  row('Goes out', 'fields', select('Goes out', ways, () => o.values().out ?? 'none', (way) => save('Change way out', { out: way as Way })), slider('Seconds', 'outlen', 3, 'Change way out'))
  const { actions } = o
  row('This one', 'kinds',
    button('To front', 'Over everything else', () => actions.order(o.part(), 'front')), button('Forward', 'Over the next one', () => actions.order(o.part(), 'forward')), button('Back', 'Under the one before', () => actions.order(o.part(), 'back')),
    button('Whole film', 'From the start of the film to its end', () => save('Whole film', { from: 0, to: actions.duration() }), () => Number(o.values().from) === 0 && Number(o.values().to) >= actions.duration() - 0.001),
    button('Duplicate', 'A second one like it', () => actions.duplicate(o.part())), button('Remove', 'Takes it out of the film', () => actions.remove(o.part())))
  return { rows, update: () => updates.forEach((f) => f()) }
}
