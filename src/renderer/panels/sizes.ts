import { $ } from '../dom'
import { provide } from '../menus/commands'

type Name = 'shelf' | 'panel' | 'stage' | 'timeline'
/** Per edge the least size, and which way a pull makes its panel larger. */
const EDGES: Record<Name, { label: string; least: number; grows: 1 | -1 }> = {
  shelf: { label: 'Width of the Library', least: 240, grows: 1 },
  panel: { label: 'Width of the right panel', least: 224, grows: -1 },
  stage: { label: 'Width of the picture', least: 300, grows: -1 }, // a tall film: the Library has what is left
  timeline: { label: 'Height of the Timeline', least: 150, grows: -1 },
}
const LEFT = { library: 240, picture: 300, view: 260 } // what the panel beside keeps: across, and for the picture with its rows, down
const CLOSES = 140 // pulled under this the Library closes to its tabs
const KEPT = 'panel-sizes' // localStorage

/**
 * The edges of the panels (docs/design/editor-by-hand.md, "Panels you can size"): a pull sizes, a double click puts back, the arrow keys work on a
 * focused one. Sizes are kept for the next start. A window with less room takes from them first (panels.css).
 */
export function wireSizes() {
  const main = $('main')
  let kept: Partial<Record<Name, number>> & { closed?: true } = {}
  try { kept = JSON.parse(localStorage.getItem(KEPT) ?? '{}') ?? {} } catch {} // as if none were set
  const show = () => {
    for (const name of Object.keys(EDGES) as Name[]) Number.isFinite(kept[name]) ? main.style.setProperty(`--own-${name}`, `${kept[name]}px`) : main.style.removeProperty(`--own-${name}`)
    main.toggleAttribute('data-shelf-closed', !!kept.closed)
  }
  const keep = (next: typeof kept) => {
    kept = next
    show()
    try { localStorage.setItem(KEPT, JSON.stringify(kept)) } catch {} // full: for this start alone
  }
  /** What an edge sizes, as it is now, and how much more there is for it. */
  const now = (name: Name) => {
    const { gridTemplateColumns, gridTemplateRows } = getComputedStyle(main)
    const [cols, rows] = [gridTemplateColumns, gridTemplateRows].map((all) => all.split(' ').map(parseFloat))
    const tall = main.classList.contains('tall')
    if (name === 'timeline') return { size: rows[1], free: rows[0] - LEFT.view }
    return { size: cols[{ shelf: 0, panel: tall ? 1 : 2, stage: 2 }[name]], free: tall ? cols[0] - LEFT.library : cols[1] - LEFT.picture }
  }
  /** before: its size as the pull began, which a Library that closes comes back to. */
  const sized = (name: Name, size: number, most: number, before: number | undefined) => {
    const { least } = EDGES[name]
    const { closed: _, ...rest } = kept
    if (name === 'shelf' && size < CLOSES) return keep({ ...rest, shelf: before, closed: true })
    keep({ ...rest, [name]: Math.round(Math.max(least, Math.min(size, most))) })
  }
  for (const [name, { label, grows }] of Object.entries(EDGES) as [Name, (typeof EDGES)[Name]][]) {
    const edge = Object.assign(document.createElement('div'), { className: 'panel-edge', tabIndex: 0, role: 'separator', ariaLabel: label, title: `${label}: pull to size, double click to put it back` })
    edge.dataset.edge = name
    edge.ariaOrientation = name === 'timeline' ? 'horizontal' : 'vertical'
    main.append(edge)
    const across = (e: PointerEvent) => (name === 'timeline' ? e.clientY : e.clientX)
    let from: { at: number; size: number; most: number; before?: number } | undefined
    edge.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      const { size, free } = now(name)
      from = { at: across(e), size, most: size + Math.max(0, free), before: kept.shelf }
      edge.setPointerCapture(e.pointerId)
    })
    edge.addEventListener('pointermove', (e) => from && across(e) !== from.at && sized(name, from.size + (across(e) - from.at) * grows, from.most, from.before))
    for (const end of ['pointerup', 'pointercancel']) edge.addEventListener(end, () => (from = undefined))
    edge.addEventListener('dblclick', () => {
      const { [name]: _, closed: __, ...rest } = kept
      keep(rest)
    })
    edge.addEventListener('keydown', (e) => {
      const steps: Record<string, number> = name === 'timeline' ? { ArrowUp: 1, ArrowDown: -1 } : { ArrowRight: grows, ArrowLeft: -grows }
      const step = steps[e.key]
      if (!step || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      e.stopPropagation() // not the transport's
      const { size, free } = now(name)
      sized(name, size + step * (e.shiftKey ? 48 : 16), size + Math.max(0, free), kept.shelf)
    })
    edge.addEventListener('focus', () => (edge.ariaValueNow = String(Math.round(now(name).size))))
  }
  // A closed Library opens with a press on any of its tabs.
  $('rail').addEventListener('click', () => {
    if (!kept.closed) return
    const { closed: _, ...rest } = kept
    keep(rest)
  })
  provide({ 'panels-back': { run: () => keep({}), enabled: () => main.classList.contains('open') && Object.values(kept).some((v) => v !== undefined) } })
  show()
}
