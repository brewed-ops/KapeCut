import { $ } from '../dom'

/** The Crew log and Notes, two tabs of one panel (#76). */
type Tab = 'crew' | 'notes'
let picked = false

/** Opens a tab, whichever was open. */
export function showTab(tab: Tab) {
  picked = true
  for (const id of ['crew', 'notes']) {
    const on = id === tab
    $(`${id}-tab`).setAttribute('aria-selected', String(on))
    $(`${id}-tab`).tabIndex = on ? 0 : -1
    $(`${id}-panel`).hidden = !on
  }
  if (tab === 'crew') $('crew-lines').scrollTop = $('crew-lines').scrollHeight // hidden, it could not follow its newest line
}

/** The Project opened with Notes in it: they show first, unless a tab was picked already. */
export const offerNotes = () => void (picked || showTab('notes'))

export function wireTabs() {
  const tabs = ['crew', 'notes'] as const
  for (const tab of tabs) {
    const button = $(`${tab}-tab`)
    button.addEventListener('click', () => showTab(tab))
    button.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.altKey) return
      e.preventDefault() // the menus' keys leave it alone then: no Frame step
      const other = tabs[1 - tabs.indexOf(tab)]
      showTab(other)
      $(`${other}-tab`).focus()
    })
  }
}
