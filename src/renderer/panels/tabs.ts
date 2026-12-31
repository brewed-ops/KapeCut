import { $ } from '../dom'

const SMALL = matchMedia('(width < 1200px)') // the same width as in panels.css

/**
 * Side panels that share one place in the grid, as tabs (#70, docs/design/editor-layout.md). A panel joins with data-tab, its
 * tab's name: in a small window all of them share one column. With data-place too, it shares that place in every window.
 * One with `hidden` has no tab. Each panel's title row holds the tabs of its place, and only the panel in front is seen.
 */
export function wireTabs() {
  const panels = [...$('main').querySelectorAll<HTMLElement>(':scope > [data-tab], .side > [data-tab]')]
  const front: HTMLElement[] = [] // the last one brought forward first
  let preferred: HTMLElement[] = [] // the last one first
  // The Library's column (#83) is there in every window, so its two tabs never join the side panels'.
  const placeOf = (panel: HTMLElement) => (SMALL.matches && panel.dataset.place !== 'library' ? 'side' : (panel.dataset.place ?? panel.id))
  const rows = new Map(
    panels.map((panel) => {
      const row = Object.assign(document.createElement('div'), { className: 'tabs', role: 'tablist', ariaLabel: 'Panels' })
      panel.querySelector('.titlebar')!.prepend(row)
      return [panel, row]
    }),
  )
  const tabOf = (panel: HTMLElement) => rows.get(panel)!.querySelector<HTMLElement>('[aria-selected="true"]')

  const draw = () => {
    for (const panel of panels) {
      const shared = panels.filter((p) => !p.hidden && placeOf(p) === placeOf(panel))
      const first = front.find((p) => shared.includes(p)) ?? (SMALL.matches ? undefined : preferred.find((p) => shared.includes(p))) ?? shared[0]
      const tabbed = shared.length > 1 && !panel.hidden
      panel.classList.toggle('tabbed', tabbed)
      panel.classList.toggle('behind', tabbed && panel !== first)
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
    if (front[0] === panel) return
    if (front.includes(panel)) front.splice(front.indexOf(panel), 1)
    front.unshift(panel)
    draw()
  }
  // From a tab: the focus goes on to the same tab in the title row now in front.
  const pick = (panel: HTMLElement) => (show(panel), tabOf(panel)?.focus())
  $('main').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    const row = (e.target as Element).closest('.tabs')
    if (!step || !row || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault() // not the transport's Frame step
    const ids = [...row.children].map((tab) => tab.getAttribute('aria-controls')!)
    const at = [...row.children].indexOf(e.target as Element)
    pick($(ids[(at + step + ids.length) % ids.length]))
  })
  SMALL.addEventListener('change', draw)
  const seen = new MutationObserver(draw)
  for (const panel of panels) seen.observe(panel, { attributeFilter: ['hidden'] })
  draw()
  return {
    /** Brings a panel to the front of its place, by its id. It takes no focus. */
    show: (id: string) => show($(id)),
    /** Makes a panel the first of its own place until the user picks one there. In a small window the first in page order stays. */
    prefer: (id: string) => ((preferred = [$(id), ...preferred.filter((p) => p.id !== id)]), draw()),
    /** Remembers which panels are in front; what it returns puts them back. */
    keep() {
      const [was, first] = [[...front], preferred]
      return () => {
        front.splice(0, front.length, ...was)
        preferred = first
        draw()
      }
    },
  }
}
