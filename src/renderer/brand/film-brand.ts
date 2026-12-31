import { FAMILIES } from '../over/fonts'
import type { Brand } from './brand'
import { colourNames } from './in-film'

// The Brand of the open film (ADR 0041) on the page, and how each list of colours and fonts shows it first. Without one every list is as it was.

let now: Brand | null = null
export const filmBrand = () => now
export const setFilmBrand = (brand: Brand | null) => void (now = brand)

/** What a font of the Brand's is called where it is kept as CSS has it (project.json's captions). */
export const inCss = (family: string) => (now && Object.values(now.fonts).some((f) => f.file && f.family === family) ? `"${family}"` : family)

/** Its colours to press, to stand before the other ways to pick one. update: marks the one that is on, and follows the Brand. */
export function brandColours(get: () => string | undefined, pick: (hex: string) => void) {
  const el = Object.assign(document.createElement('div'), { className: 'brand-colours', role: 'group', ariaLabel: 'Colours of your Brand', hidden: true })
  let shown: Brand | null = null
  const update = () => {
    if (shown !== now) {
      shown = now
      el.replaceChildren(...(now ? colourNames(now) : []).map(({ hex, name }) => {
        const b = Object.assign(document.createElement('button'), { type: 'button', title: name, ariaLabel: name })
        b.dataset.color = hex
        b.style.background = hex
        b.addEventListener('click', () => pick(hex))
        return b
      }))
      el.hidden = !el.childElementCount
    }
    const on = get()?.toLowerCase()
    for (const b of el.children) b.ariaPressed = String((b as HTMLElement).dataset.color === on)
  }
  update()
  return { el, update, /** Whether it is one of them. */ has: (hex: string) => !!now?.colours.some((c) => c.hex === hex) }
}

/** Puts the fonts into a list, the Brand's first. lead: what stands over them all. Called again it follows the Brand. */
export function fillFonts(list: HTMLSelectElement, lead: HTMLOptionElement[] = []) {
  let shown: Brand | null | undefined
  return () => {
    if (shown === now) return
    shown = now
    const option = (family: string, says = family) => Object.assign(document.createElement('option'), { value: family, textContent: says })
    const group = (label: string, options: HTMLOptionElement[]) => {
      const el = Object.assign(document.createElement('optgroup'), { label })
      el.append(...options)
      return el
    }
    const was = list.value
    const own = now && [...new Set([now.fonts.headline.family, now.fonts.text.family])]
    list.replaceChildren(...lead, ...(own ? [group('Your Brand', own.map((f) => option(f))), group('Others', FAMILIES.filter((f) => !own.includes(f)).map((f) => option(f)))] : FAMILIES.map((f) => option(f))))
    list.value = was
  }
}
