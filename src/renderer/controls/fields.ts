import { brandColours } from '../brand/film-brand'
import { icon, type IconName } from '../icons'
import { inTurn } from '../menus/turn'

export const make = <K extends keyof HTMLElementTagNameMap>(tag: K, more: object = {}) => Object.assign(document.createElement(tag), more)
export const button = (text: string, run: () => void, more: { title?: string; className?: string } = {}) => {
  const b = make('button', { type: 'button', textContent: text, className: 'fx-button', ...more })
  b.addEventListener('click', () => inTurn(run))
  return b
}
export const percent = (v: number) => `${Math.round(v * 100)}%`
export const seconds = (v: number) => `${v.toFixed(2)}s`

/** to: tries a value while it is dragged. keep: writes it; hold is the same for each write of one held key or drag, which are one step for Undo. */
export type Slide = { least: number; most(): number; step: number; get(): number; says(v: number): string; to?(v: number): void; keep(v: number, hold: string): void }

/** The fields of one set of controls. Each reads its value anew at `update()`, but for one that is held, which is the user's. */
export function fields() {
  const update: (() => void)[] = []
  let holding = ''
  const row = (title: string, field: HTMLElement) => {
    const el = make('label', { className: 'fx-row', textContent: title })
    field.setAttribute('aria-label', title) // the label's own words have the choices in them
    el.append(field)
    return el
  }
  return {
    update: () => update.forEach((f) => f()),
    also: (f: () => void) => void update.push(f),
    small(name: IconName, label: string, run: () => void, off: () => boolean = () => false) {
      const b = make('button', { type: 'button', className: 'fx-small', innerHTML: icon(name), title: label })
      b.setAttribute('aria-label', label)
      b.addEventListener('click', () => inTurn(run))
      update.push(() => void (b.disabled = off()))
      return b
    },
    slider(title: string, { least, most, step, get, says, to, keep }: Slide) {
      const el = make('label', { className: 'fx-slider' })
      const [name, value, range] = [make('span', { textContent: title }), make('output'), make('input', { type: 'range' })]
      range.min = String(least)
      range.step = String(step)
      const tell = () => {
        value.textContent = says(range.valueAsNumber)
        range.setAttribute('aria-valuetext', value.textContent)
        const [a, b] = [Number(range.min), Number(range.max)]
        const part = (v: number) => (b > a ? ((v - a) / (b - a)) * 100 : 0)
        const zero = part(Math.max(a, 0)) // it fills from 0, also where it goes both ways
        el.style.setProperty('--from', `${Math.min(zero, part(range.valueAsNumber))}%`)
        el.style.setProperty('--to', `${Math.max(zero, part(range.valueAsNumber))}%`)
      }
      update.push(() => {
        if (range.matches(':active')) return
        range.max = String(most())
        range.value = String(get())
        tell()
      })
      const begin = () => (holding = crypto.randomUUID())
      range.addEventListener('pointerdown', begin)
      range.addEventListener('keydown', (e) => e.repeat || begin())
      range.addEventListener('input', () => (tell(), to?.(range.valueAsNumber)))
      range.addEventListener('change', () => {
        const [v, hold] = [range.valueAsNumber, holding || begin()]
        inTurn(() => keep(v, hold))
      })
      el.append(name, value, range)
      return el
    },
    choice(title: string, names: Record<string, string>, get: () => string, to: (v: string) => void) {
      const list = make('select')
      list.append(...Object.entries(names).map(([value, textContent]) => make('option', { value, textContent })))
      list.addEventListener('change', () => inTurn(() => to(list.value)))
      update.push(() => void (list.value = get()))
      return row(title, list)
    },
    colour(get: () => string, to: (v: string) => void) {
      const field = make('input', { type: 'color' })
      field.addEventListener('change', () => inTurn(() => to(field.value)))
      update.push(() => void (field.value = get()))
      const own = brandColours(get, (hex) => inTurn(() => to(hex)))
      update.push(own.update)
      const both = make('div', { className: 'fx-brand' })
      both.append(own.el, row('Colour', field))
      return both
    },
    says(get: () => string) {
      const p = make('p')
      update.push(() => void ((p.textContent = get()), (p.hidden = !p.textContent)))
      return p
    },
  }
}
