import { $ } from '../dom'

/** The left tabs, by the name a caller uses. */
export type RailTab = 'media' | 'sound' | 'words' | 'effect' | 'join' | 'captions' | 'look' | 'templates'

/**
 * What can be added to the film, as named tabs at the window's left (docs/design/editor-by-hand.md, 2). Media and Sound are one
 * list, and Effects, Transitions and Colour one panel: which of them it shows is on #shelf (data-on). A tab whose panel is
 * `hidden` is not there; Media always is, for the Scenes.
 */
export function wireRail() {
  const [rail, shelf] = ['rail', 'shelf'].map($)
  const tabs = [...rail.querySelectorAll<HTMLElement>('[role="tab"]')]
  const panels = [...shelf.querySelectorAll<HTMLElement>(':scope > section[id]:not(#light)')]
  const names: Partial<Record<string, string>> = {}
  let on: HTMLElement = tabs[0]

  const draw = () => {
    for (const tab of tabs) tab.hidden = tab !== tabs[0] && $(tab.getAttribute('aria-controls')!).hidden
    const now = on.hidden ? tabs[0] : on
    for (const tab of tabs) {
      tab.setAttribute('aria-selected', String(tab === now))
      tab.tabIndex = tab === now ? 0 : -1
    }
    shelf.dataset.on = now.dataset.tab
    for (const panel of panels) {
      panel.setAttribute('role', 'tabpanel')
      panel.classList.toggle('behind', panel.id !== now.getAttribute('aria-controls'))
    }
    names.files = now.dataset.tab === 'sound' ? 'Sound' : 'Media'
    if (now.getAttribute('aria-controls') === 'effects') names.effects = now.textContent!
    for (const [id, name] of Object.entries(names)) $(`${id}-title`).textContent = name!
  }
  const show = (tab: HTMLElement) => ((on = tab), draw())
  for (const tab of tabs) tab.addEventListener('click', () => show(tab))
  rail.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault() // not the transport's Frame step
    e.stopPropagation()
    const there = tabs.filter((t) => !t.hidden)
    const next = there[(there.indexOf(e.target as HTMLElement) + step + there.length) % there.length]
    next.click()
    next.focus()
  })
  const seen = new MutationObserver(draw)
  for (const panel of panels) seen.observe(panel, { attributeFilter: ['hidden'] })
  draw()
  return {
    /** Brings a tab forward by its name, or by its panel's id: then the one of it that was there last stays. False: there is none of that name. */
    show(name: string) {
      const tab = tabs.find((t) => t.dataset.tab === name) ?? (on.getAttribute('aria-controls') === name ? on : tabs.find((t) => t.getAttribute('aria-controls') === name))
      if (tab) show(tab)
      return !!tab
    },
    /** Remembers the tab in front; what it returns puts it back. */
    keep() {
      const was = on
      return () => show(was)
    },
  }
}
