import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { sayInHeader } from '../export/header-line'
import { menusChanged, provide } from '../menus/commands'
import { inTurn } from '../menus/turn'
import type { FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { covered, freeArea, freeOutline, isNineSixteen, nameOf, PLATFORMS, readPlatforms, type PlatformId } from './zone'

const SVG = 'http://www.w3.org/2000/svg'

/**
 * Where the video will be posted (#88, ADR 0012): the picker beside the Stage and in the Scene menu, and the safe zone,
 * a layer over the picture that shades what those apps cover and marks each type Part that reaches into it. Only the user's own
 * toggle shows it, and that is kept in the Settings. It is page
 * furniture: a Scene's canvas, so its thumbnail, a Note's picture and the Export, never has it. Styles: zone.css.
 * platforms: project.json's, as the page has it. pick: a new choice, to show and to write. film: every Part.
 */
export function wireZone(o: { size: Size; platforms(): readonly PlatformId[]; pick(ids: PlatformId[]): void; film(): readonly FilmPart[] }) {
  const [layer, button, now, pop, list, power] = ['zone', 'post-to', 'post-to-now', 'zone-pop', 'zone-platforms', 'safe-zone'].map($)
  const { w, h } = o.size
  const fits = isNineSixteen(o.size)
  let on = false // the user's choice; with no platform there is nothing to show either way
  let asked = false // they turned it on with no app picked yet: it is on from the first one they pick now
  void kapecut.settings.get().then((s) => ((on = s.safeZone === true), draw()), () => {}) // unreadable: it stays off
  const turn = async (to: boolean) => {
    asked = false
    on = to
    draw()
    try {
      await kapecut.settings.setSwitch('safeZone', to)
    } catch (e) {
      on = !to
      draw()
      sayInHeader(`Could not save Safe zone: ${errorText(e)}`)
    }
  }

  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`) // Design size pixels, so it follows the picture at any window size
  svg.setAttribute('preserveAspectRatio', 'none')
  const [shade, edge] = ['shade', 'edge'].map((name) => {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('class', name)
    svg.append(path)
    return path
  })
  const says = Object.assign(document.createElement('span'), { className: 'says', textContent: 'Safe zone - not in your video' })
  layer.append(svg, says)

  const toggle = (id: PlatformId) =>
    inTurn(() => {
      const ids = o.platforms()
      o.pick(ids.includes(id) ? ids.filter((p) => p !== id) : readPlatforms([...ids, id])) // a wide one that is there stays
      draw() // also when it was refused: the ticks go back to what is so
    })
  const tick = (text: string, change: () => void) => {
    const label = document.createElement('label')
    const box = Object.assign(document.createElement('input'), { type: 'checkbox' })
    box.addEventListener('change', change)
    label.append(box, text)
    return { label, box }
  }
  const ticks = PLATFORMS.map((p) => {
    const t = tick(p.name, () => toggle(p.id))
    if (p.secondHand) t.label.append(Object.assign(document.createElement('small'), { textContent: 'second-hand numbers' }))
    t.label.title = `${p.source} (${p.date})`
    return { id: p.id, ...t }
  })
  /** With no app picked, or a film of another shape, the picker says what is missing. */
  const flip = () => {
    if (some()) return void turn(!on)
    asked = fits
    show()
  }
  const showing = tick('Show safe zone (S)', flip)
  showing.label.className = 'show'
  if (fits) list.append(...ticks.map((t) => t.label), showing.label)
  else {
    const shape = w === h ? '1:1' : Math.abs(w / h - 16 / 9) < 0.005 ? '16:9' : `${w} x ${h}`
    $('zone-why').textContent = `This film is ${shape}. Safe zones are for 9:16 films, which these apps show full screen under their buttons and captions.`
  }

  const close = (back = false) => {
    asked = false
    pop.hidden = true
    button.setAttribute('aria-expanded', 'false')
    if (back) button.focus()
  }
  const show = () => {
    pop.hidden = false
    button.setAttribute('aria-expanded', 'true')
    ;(pop.querySelector('input') ?? pop).focus()
  }
  button.addEventListener('click', () => (pop.hidden ? show() : close()))
  power.addEventListener('click', flip)
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close(true)
    else if (e.key !== ' ') return // Space ticks the box in focus, it does not play
    e.stopPropagation()
  })
  document.addEventListener('pointerdown', (e) => !pop.contains(e.target as Node) && !button.contains(e.target as Node) && close(), true)
  pop.addEventListener('focusout', (e) => e.relatedTarget instanceof Node && !pop.contains(e.relatedTarget) && e.relatedTarget !== button && close()) // Tab

  let marked = '' // the marks now, so a Frame that changes none of them touches nothing
  let frame = 0
  const mark = () => {
    const ids = o.platforms()
    const reaching = layer.hidden ? [] : o.film().flatMap((p) => {
      if (p.lane !== 'type' || !p.box || frame < p.firstFrame || frame >= p.endFrame) return []
      const by = covered(p.box, ids, o.size)
      return by.length ? [{ box: p.box, text: `Covered by ${by.map((b) => b.name).join(', ')}` }] : []
    })
    const next = JSON.stringify(reaching)
    if (next === marked) return
    marked = next
    layer.querySelectorAll('.reaches').forEach((el) => el.remove())
    for (const { box, text } of reaching) {
      const el = Object.assign(document.createElement('div'), { className: 'reaches' })
      el.classList.toggle('end', box.x + box.w / 2 > w / 2) // its text keeps to the side with room
      Object.assign(el.style, { left: `${(box.x / w) * 100}%`, top: `${(box.y / h) * 100}%`, width: `${(box.w / w) * 100}%`, height: `${(box.h / h) * 100}%` })
      el.append(Object.assign(document.createElement('span'), { textContent: text }))
      layer.append(el)
    }
  }

  const some = () => fits && PLATFORMS.some((p) => o.platforms().includes(p.id)) // one with numbers for this shape
  const draw = () => {
    if (asked && some()) return void turn(true) // draws
    const ids = o.platforms()
    const any = some()
    const names = ids.map(nameOf)
    layer.hidden = !any || !on
    const outline = any ? `M${freeOutline(ids, o.size).join('L')}Z` : ''
    shade.setAttribute('d', outline && `M0 0H${w}V${h}H0Z${outline}`) // the whole picture less the free area (evenodd)
    edge.setAttribute('d', outline)
    const top = any ? freeArea(ids, o.size)[0] : undefined
    if (top) Object.assign(says.style, { left: `${(top.x / w) * 100}%`, bottom: `${(1 - top.y / h) * 100}%` })
    now.textContent = !names.length ? 'Post to' : names.length > 1 ? `${names.length} apps` : names[0]
    button.setAttribute('aria-label', `Where it will be posted${names.length ? `: ${names.join(', ')}` : ''}`)
    power.setAttribute('aria-checked', String(!layer.hidden))
    for (const t of ticks) t.box.checked = ids.includes(t.id)
    showing.box.checked = any && on
    showing.box.disabled = !any
    mark()
    menusChanged()
  }
  for (const b of [button, power]) (b as HTMLButtonElement).disabled = false
  provide({
    'post-to': { run: (id) => toggle(id as PlatformId), items: () => (fits ? PLATFORMS.map((p) => ({ arg: p.id, label: p.name, checked: o.platforms().includes(p.id) })) : []) },
    'safe-zone': { run: flip, enabled: some, checked: () => some() && on, refused: flip }, // the picker says why there is none
  })
  draw()

  return {
    /** The platforms changed, or the film's Parts. */
    draw,
    /** What the platforms leave free, from the top down, while the zone shows. */
    free: () => (layer.hidden ? undefined : freeArea(o.platforms(), o.size)),
    /** Whole-video Frame `f` is on screen. */
    at(f: number) {
      frame = f
      mark()
    },
  }
}
