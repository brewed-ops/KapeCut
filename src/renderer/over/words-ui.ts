import { $ } from '../dom'
import { drawOver } from '../viewer/edits'
import type { Size } from '../viewer/project'
import { filmBrand } from '../brand/film-brand'
import { looksIn } from '../brand/in-film'
import { brandFonts, FAMILIES, loadHere } from './fonts'
import { boxOf, valuesOf, type Look } from './looks'

const STILL = matchMedia('(prefers-reduced-motion: reduce)')
const TILE = { w: 1080, h: 720 } // what a preview shows of a film
const LOOP = 2.6 // s of one
const REST = 1.9 // s into it: where it stands still

/** One look as its tile shows it: its own values, large in the middle. */
function sampleOf(look: Look) {
  const film: Size = { w: 1080, h: 1080 }
  const box = look.full ? { x: 0, y: 0, ...TILE } : look.id === 'bar' ? { x: 90, y: 340, w: 900, h: 40 } : { ...boxOf(look, film), w: look.kind === 'words' ? 960 : boxOf(look, film).w }
  if (!look.full) Object.assign(box, { x: (TILE.w - box.w) / 2, y: (TILE.h - box.h) / 2 })
  const values = valuesOf(look, film)
  return { kind: look.kind, text: look.text, ...values, ...(look.kind === 'words' && { size: values.size as number * 1.12 }), ...box, from: 0, to: LOOP + 0.2 }
}

/**
 * The Words tab (ADR 0031): a tile for each ready look of words and for each shape, with a moving preview drawn by the very code that draws the film. A click,
 * Enter or a drag onto the Stage lays one over the film from the playhead on. Styles: over.css.
 * brand: draws them anew once the film has another Brand (ADR 0041), whose font and colours they have.
 */
export function wireWordsTab(o: { add(look: Look): void; picture(): void }) {
  const box = $('words-looks')
  $('words-picture').addEventListener('click', o.picture)
  const tiles = new Map<Element, { draw(t: number): void; began?: number }>()
  let asked = 0
  const step = (now: number) => {
    asked = 0
    for (const tile of tiles.values()) {
      if (tile.began === undefined) continue
      const t = (now - tile.began) / 1000
      tile.draw(Math.min(t, REST))
      if (t >= REST) tile.began = undefined
    }
    if ([...tiles.values()].some((t) => t.began !== undefined)) asked = requestAnimationFrame(step)
  }
  const play = (el: Element) => {
    if (STILL.matches) return
    tiles.get(el)!.began ??= performance.now()
    asked ||= requestAnimationFrame(step)
  }
  const wall = (title: string, looks: Look[]) => {
    const list = Object.assign(document.createElement('div'), { className: 'look-wall', role: 'group', ariaLabel: title })
    list.append(...looks.map((look) => {
      const tile = Object.assign(document.createElement('button'), { type: 'button', title: `${look.says}. Click to put it over the film at the playhead` })
      tile.dataset.look = look.id
      const canvas = Object.assign(document.createElement('canvas'), { width: 240, height: 160 })
      canvas.setAttribute('aria-hidden', 'true')
      const g = canvas.getContext('2d')!
      const sample = sampleOf(look)
      tiles.set(tile, {
        draw(t) {
          g.resetTransform()
          g.clearRect(0, 0, canvas.width, canvas.height)
          drawOver(g, canvas.width / TILE.w, sample, t)
        },
      })
      tile.append(canvas, Object.assign(document.createElement('span'), { textContent: look.name }))
      tile.addEventListener('click', () => o.add(look))
      for (const type of ['pointerenter', 'focus']) tile.addEventListener(type, () => play(tile))
      return tile
    }))
    box.append(Object.assign(document.createElement('h3'), { className: 'eyebrow', textContent: title }), list)
  }
  const still = () => tiles.forEach((tile) => tile.began === undefined && tile.draw(REST))
  const ready = (families: string[]) => void Promise.all(families.map((f) => document.fonts.load(`700 40px "${f}"`).catch(() => {}))).then(still)
  // Each plays once as the tab comes to the front.
  const watch = new IntersectionObserver((seen) => seen.forEach((s) => s.isIntersecting && play(s.target)), { root: box, threshold: 0.6 })
  const brand = () => {
    const [looks, own] = [looksIn(filmBrand()), brandFonts(filmBrand())]
    watch.disconnect()
    tiles.clear()
    box.replaceChildren()
    wall('Words', looks.filter((l) => l.kind === 'words'))
    wall('Shapes', looks.filter((l) => l.kind === 'shape'))
    for (const el of tiles.keys()) watch.observe(el)
    loadHere(own)
    ready([...FAMILIES, ...own.map((f) => f.family)])
  }
  brand()
  return { brand }
}
