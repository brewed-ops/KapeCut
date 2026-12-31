import type { Look } from './draw'
import { boxOf, type Box, type Load } from './load'
import { MEMBERS, type Member } from './motion'
import type { Drawn } from './show'

// How a thing of the Timeline looks while the Crew has it (#118): its own element, moved from where it is laid out, or a card in the air over the panels.

const HAIR = 0.25
const { abs, max, min } = Math

/** Where an element lies in the track, by its layout: what a show moved it by does not count. */
export function boxIn(el: HTMLElement, track: HTMLElement): Box {
  let [x, y] = [parseFloat(el.style.left) || 0, el.offsetTop]
  for (let p = el.offsetParent as HTMLElement | null; p && p !== track; p = p.offsetParent as HTMLElement | null) (x += p.offsetLeft), (y += p.offsetTop)
  return { l: x, r: x + (parseFloat(el.style.width) || el.offsetWidth), t: y, b: y + el.offsetHeight }
}

/** The element as its load has it. rest: where it is laid out. */
export function drawClip(el: HTMLElement, rest: Box, d: Drawn, load: Load | undefined) {
  if (d.as === 'card') return void (el.style.visibility = 'hidden')
  el.style.visibility = ''
  const b = load ? boxOf(load) : d.goal.from
  const open = max(0, load ? load.open.x : (d.goal.open ?? 1))
  const lift = load?.lift.x ?? 0
  const [w, high] = [max(1, b.r - b.l), max(1, b.b - b.t)]
  const own = rest.r - rest.l
  // Its words keep their shape: it is as wide as it is, not a stretched picture of itself
  el.style.width = `${abs(w - own) > HAIR ? w : own}px`
  const tall = (high / max(1, rest.b - rest.t)) * min(1.25, open) * (1 + 0.07 * lift)
  el.style.transform = `translate(${b.l - rest.l}px, ${(b.t + b.b - rest.t - rest.b) / 2}px) rotate(${load?.turn.x ?? 0}rad) scale(${(0.7 + 0.3 * min(1, open)) * (1 + 0.012 * lift)}, ${tall})`
  el.style.setProperty('--lift', String(max(0, min(1.2, lift))))
  el.classList.toggle('carried', d.goal.way === 'hand' || lift > 0.04)
}
/** It lies in its place again. */
export function clipAtRest(el: HTMLElement, rest: Box | undefined) {
  el.style.transform = el.style.visibility = ''
  el.style.removeProperty('--lift')
  if (rest) el.style.width = `${rest.r - rest.l}px`
  el.classList.remove('carried')
}

/** What is seen of an element in the box it scrolls in, in window px; null while nothing is. */
export function inSight(el: Element | null | undefined, within: Element): Box | null {
  if (!el?.checkVisibility({ visibilityProperty: true })) return null
  const [r, w] = [el.getBoundingClientRect(), within.getBoundingClientRect()]
  const b = { l: max(r.left, w.left), r: min(r.right, w.right), t: max(r.top, w.top), b: min(r.bottom, w.bottom) }
  return b.r - b.l > 0.5 && b.b - b.t > 0.5 ? b : null
}
/** A thing of a show as it is drawn now: its element, or in the air what is painted. */
export function seenAs(d: Drawn | undefined, load: Load | undefined, el: Element | undefined, within: Element): Box | null {
  if (d?.as !== 'card' && d?.as !== 'piece') return inSight(el, within)
  if (!load || (d.as === 'card' ? load.open.x : load.lift.x * 1.4) < 0.25) return null
  const [{ l, r, t, b }, { x, y }] = [boxOf(load), d.goal.origin]
  return { l: l + x, r: r + x, t: t + y, b: b + y }
}

/** A clip in the air over the panels: a new Scene on its way down, one that is taken away, or a Part that is not saved yet (ghost). within: the box it is seen in. */
export function drawCard(g: CanvasRenderingContext2D, d: Drawn, load: Load | undefined, look: Look, { picture, within, ghost }: { picture?: HTMLImageElement; within?: DOMRect; ghost?: string } = {}) {
  const thing = d.thing
  if (!thing) return
  const b = load ? boxOf(load) : d.goal.from
  const [open, lift] = [max(0, load ? load.open.x : (d.goal.open ?? 1)), max(0, load?.lift.x ?? 0)]
  if (open < 0.02) return
  const [w, h] = [max(2, b.r - b.l), max(2, b.b - b.t)]
  g.save()
  if (within) (g.beginPath(), g.rect(within.left, within.top, within.width, within.height), g.clip())
  g.translate(d.goal.origin.x + (b.l + b.r) / 2, d.goal.origin.y + (b.t + b.b) / 2)
  g.rotate((load?.turn.x ?? 0) * 1.6)
  const size = (0.3 + 0.7 * min(1.1, open)) * (1 + 0.04 * lift)
  g.scale(size, size)
  g.globalAlpha = min(1, open * 1.6)
  const colour = look.colours[MEMBERS.indexOf((thing.lane === 'strip' ? 'scenes' : thing.lane) as Member)]
  if (lift > 0.02) Object.assign(g, { shadowColor: 'rgb(0 0 0 / 0.38)', shadowBlur: 34 * lift, shadowOffsetY: 20 * lift })
  g.fillStyle = ghost ?? colour
  g.beginPath()
  g.roundRect(-w / 2, -h / 2, w, h, 4)
  g.fill()
  g.shadowColor = 'transparent'
  if (ghost) {
    g.setLineDash([4, 3])
    g.lineWidth = 1.5
    g.strokeStyle = colour
    g.stroke()
  }
  g.clip()
  let x = -w / 2 + 6
  if (picture) {
    // The whole tile is its picture; as it gets to the Timeline that is the small one before its name
    const ratio = picture.naturalWidth / picture.naturalHeight
    const pad = min(3, h / 8)
    const [ih, iw] = [h - 2 * pad, min((h - 2 * pad) * ratio, w - 2 * pad)]
    g.drawImage(picture, 0, 0, picture.naturalWidth * min(1, iw / (ih * ratio)), picture.naturalHeight, -w / 2 + pad, -h / 2 + pad, iw, ih)
    x += iw
  }
  if (w / 2 - x > 14) {
    g.fillStyle = ghost ? colour : look.ink
    g.font = look.font
    g.textBaseline = 'middle'
    g.fillText(thing.label, x, 0.5)
  }
  g.restore()
}
