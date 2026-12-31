import { $ } from '../dom'
import { menusChanged, provide } from '../menus/commands'
import { wireRail } from './rail'

/**
 * Every panel beside the Stage and which of them is seen (docs/design/editor-by-hand.md, 2). At the left the tabs of rail.ts. At the right
 * the controls of what is picked (#controls); Your Crew opens the Crew log, Code, Motion and Notes there, as tabs. While the Crew builds
 * a whole film they are all seen at once, each in its own place (panels.css, data-crew="all"), and after it all is as it was.
 * A panel at the right joins with data-tab, its tab's name; one with `hidden` has no tab.
 */
export function wireTabs() {
  const [main, button] = ['main', 'your-crew'].map($)
  const rail = wireRail()
  const panels = [...main.querySelectorAll<HTMLElement>(':scope > [data-tab]')]
  const controls = $('controls')
  let front: HTMLElement[] = [] // the last one brought forward first
  let open = false // Your Crew has the place of the controls
  let all = 0 // how many have them all in sight
  const placeOf = (panel: HTMLElement) => (all ? (panel.dataset.place ?? panel.id) : 'side')
  const rows = new Map(
    panels.map((panel) => {
      const row = Object.assign(document.createElement('div'), { className: 'tabs', role: 'tablist', ariaLabel: 'Panels' })
      panel.querySelector('.titlebar')!.prepend(row)
      return [panel, row]
    }),
  )
  const tabOf = (panel: HTMLElement) => rows.get(panel)!.querySelector<HTMLElement>('[aria-selected="true"]')

  const draw = () => {
    if (all) main.dataset.crew = 'all'
    else if (open) main.dataset.crew = 'open'
    else delete main.dataset.crew
    button.setAttribute('aria-pressed', String(open || all > 0))
    menusChanged()
    for (const panel of panels) {
      const shared = all || open ? panels.filter((p) => p !== controls && !p.hidden && placeOf(p) === placeOf(panel)) : [controls]
      const first = front.find((p) => shared.includes(p)) ?? shared[0]
      const tabbed = shared.length > 1 && !panel.hidden && panel !== controls
      panel.classList.toggle('tabbed', tabbed)
      panel.classList.toggle('behind', !panel.hidden && panel !== first)
      if (tabbed) panel.setAttribute('role', 'tabpanel')
      else panel.removeAttribute('role')
      rows.get(panel)!.replaceChildren(
        ...(tabbed ? shared : []).map((p) => {
          const tab = Object.assign(document.createElement('button'), { role: 'tab', textContent: p.dataset.tab!, ariaSelected: String(p === panel), tabIndex: p === panel ? 0 : -1 })
          tab.setAttribute('aria-controls', p.id)
          tab.addEventListener('click', () => pick(p))
          return tab
        }),
      )
    }
  }
  const show = (panel: HTMLElement) => {
    if (panel !== controls) front = [panel, ...front.filter((p) => p !== panel)]
    open = panel !== controls
    draw()
  }
  // From a tab: the focus goes on to the same tab in the title row now in front.
  const pick = (panel: HTMLElement) => (show(panel), tabOf(panel)?.focus())
  main.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    const row = (e.target as Element).closest('.tabs')
    if (!step || !row || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault() // not the transport's Frame step
    const ids = [...row.children].map((tab) => tab.getAttribute('aria-controls')!)
    const at = [...row.children].indexOf(e.target as Element)
    pick($(ids[(at + step + ids.length) % ids.length]))
  })
  const turn = () => {
    if (all) return
    if (open) return shut()
    show(front.find((p) => !p.hidden) ?? $($('note-list').childElementCount ? 'notes' : 'crew-log')) // Notes to do come first
  }
  button.addEventListener('click', turn)
  provide({ 'your-crew': { run: turn, enabled: () => main.classList.contains('open') && !all, checked: () => open || all > 0 } }) // also while an Export's words have the button's room
  const shut = () => ((open = false), draw())
  const seen = new MutationObserver(draw)
  for (const panel of panels) seen.observe(panel, { attributeFilter: ['hidden'] })
  draw()
  return {
    /** Brings a panel or a left tab to the front of its place, by its id. It takes no focus. */
    show: (id: string) => void (rail.show(id) || show($(id))),
    /** The controls of what is picked take the right panel. */
    controls: () => shut(),
    /** Code, Motion, the Crew log, the film's colours and the Scenes all in sight, for the Crew to work at. What it returns puts back what was there. */
    crew() {
      const [was, wasOpen, railBack] = [front, open, rail.keep()]
      all++
      rail.show('media')
      const notes = open && front[0] === $('notes') ? [front[0]] : [] // someone is at them: they stay in front of the log
      front = [...notes, $('code'), $('motion'), $('crew-log')]
      draw()
      let back = false
      return () => {
        if (back) return
        ;[back, front, open] = [true, was, wasOpen]
        all--
        railBack()
        draw()
      }
    },
  }
}
