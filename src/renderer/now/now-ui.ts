import { $ } from '../dom'
import { runCommand } from '../menus/commands'
import { EASES } from '../viewer/ease'
import { currentPart, fullColour, lightColours, partsOn, type FilmPart, type PartEase } from '../viewer/parts'
import { frameAt } from '../viewer/project-time'

const CHIPS = 2 // how many Parts the Stage names

const dotted = (part: FilmPart, tag: 'span' | 'b') => {
  const el = Object.assign(document.createElement(tag), { textContent: part.label, className: 'dotted', title: part.label }) // a Scene's own words: text, never markup
  el.style.setProperty('--lane', `var(--crew-${part.lane})`)
  return el
}
const mark = (el: Element, on: boolean) => (on ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current'))

/**
 * What follows the current Part around the Stage (#73): what is on now in its title row, Motion, the Light swatches, and the
 * Parts list, which only the tall window has. They hold no clock and read no playhead: the film and the time both come from
 * outside. tall: the film is taller than wide. Styles: now.css.
 */
export function wireNow(fps: number, tall: boolean) {
  const panels = [onScreen(), motion(), light(tall), ...(tall ? [partsList()] : [])]
  let film: readonly FilmPart[] = []
  return {
    /** The film's Parts, new after a reload. Call at() after it. */
    set(next: readonly FilmPart[]) {
      film = next
      for (const p of panels) p.set(film)
    },
    /** Project time t is on screen: Strip `scene`, at `sceneTime` of its Scene. Any order, any distance: nothing carries over from the last call. */
    at(t: number, scene: number, sceneTime: number) {
      const on = partsOn(film, frameAt(t, fps))
      for (const p of panels) p.at(on, sceneTime, scene)
    },
  }
}
type Panel = { set(film: readonly FilmPart[]): void; at(on: FilmPart[], sceneTime: number, scene: number): void }

function onScreen(): Panel {
  const box = $('on-screen')
  let shown: FilmPart[] = []
  return {
    set() {},
    at(on) {
      const last = on.slice(-CHIPS).reverse() // the newest first: it is the one that stays where there is room for one
      if (last.length === shown.length && last.every((p, i) => p === shown[i])) return
      box.replaceChildren(...(shown = last).map((p) => dotted(p, 'span')))
    },
  }
}

// The curve's box is 100 x 100. A Part's place is at REST, so one that shoots past it still fits above.
const [FLOOR, REST, SIDE] = [86, 28, 4]
const pointOn = (ease: PartEase, p: number) => ({ x: SIDE + p * (100 - 2 * SIDE), y: FLOOR - EASES[ease](p) * (FLOOR - REST) })
const curveOf = (ease: PartEase) =>
  Array.from({ length: 101 }, (_, i) => pointOn(ease, i / 100)).map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('')

function motion(): Panel {
  const [panel, ease, curve, dot, none, about, time, locked] = ['motion', 'motion-ease', 'motion-curve', 'motion-dot', 'motion-none', 'motion-about', 'motion-time', 'motion-locked'].map($)
  $('motion-editable').onclick = () => runCommand('editable-prompt')
  const [rest, line] = ['motion-rest', 'motion-line'].map((id) => Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'path'), { id }))
  rest.setAttribute('d', `M0 ${REST}H100`)
  curve.querySelector('svg')!.append(rest, line)
  let shown: FilmPart | null | undefined = null // null: nothing drawn yet
  return {
    set: (film) => void (panel.hidden = !film.length),
    at(on, sceneTime) {
      const part = currentPart(on)
      if (part !== shown) {
        shown = part
        ease.hidden = curve.hidden = !part?.ease
        none.hidden = !!part?.ease
        locked.hidden = !part || !!part.id
        none.textContent = part ? 'This Part gives no easing.' : 'No Part is on now.'
        ease.textContent = part?.ease ?? ''
        if (part?.ease) line.setAttribute('d', curveOf(part.ease))
        about.replaceChildren(...(part ? [Object.assign(dotted(part, 'b'), { id: 'motion-part' }), time] : []))
        if (part) time.textContent = `${part.start.toFixed(2)}s to ${part.end.toFixed(2)}s`
      }
      if (!part?.ease) return
      // A Part says when it starts and ends, not how long its easing takes, so the curve stands for the whole of it. By
      // Scene time: a Strip may show only a piece of the Part.
      const { x, y } = pointOn(part.ease, Math.min(Math.max((sceneTime - part.from) / (part.to - part.from), 0), 1))
      ;[dot.style.left, dot.style.top] = [`${x}%`, `${y}%`]
    },
  }
}

function light(tall: boolean): Panel {
  const [box, list] = [$('light'), $('swatches')]
  if (tall) $('motion').append(box)
  let colours: string[] = []
  return {
    set(film) {
      const found = lightColours(film)
      colours = found.map((c) => c.color)
      list.replaceChildren(
        ...found.map(({ color, label }) => {
          const el = Object.assign(document.createElement('li'), { title: `${label}, ${color}`, ariaLabel: `${label}, ${color}` })
          el.style.background = color
          return el
        }),
      )
      box.hidden = !found.length
    },
    at(on) {
      const now = [...on].reverse().find((p) => p.lane === 'light' && p.color)
      for (const [i, el] of [...list.children].entries()) mark(el, !!now && colours[i] === fullColour(now.color!))
    },
  }
}

function partsList(): Panel {
  const [panel, list, none] = [$('parts'), $('part-list'), $('parts-none')]
  let film: readonly FilmPart[] = []
  let shown = -1 // the Scene whose Parts are listed
  let rows: { part: FilmPart; el: HTMLElement }[] = []
  return {
    set(next) {
      film = next
      shown = -1
      panel.hidden = !film.length
    },
    at(on, _sceneTime, scene) {
      if (scene !== shown) {
        shown = scene
        rows = film.filter((p) => p.scene === scene).map((part) => {
          const el = document.createElement('li')
          el.append(dotted(part, 'b'), Object.assign(document.createElement('span'), { textContent: part.start.toFixed(2) }))
          return { part, el }
        })
        list.replaceChildren(...rows.map((r) => r.el))
        none.hidden = !!rows.length
      }
      for (const { part, el } of rows) mark(el, on.includes(part))
    },
  }
}
