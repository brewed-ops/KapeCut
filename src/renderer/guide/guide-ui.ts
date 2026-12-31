import { kapecut } from '../bridge'
import { $ } from '../dom'
import { keyList, provide } from '../menus/commands'

const MAC = document.documentElement.dataset.platform === 'darwin'
const [ALT, MOD] = MAC ? ['Option', 'Cmd'] : ['Alt', 'Ctrl']
// The keys no menu can show: held in a drag, or pressed on the thing that was clicked.
const BY_HAND: { label: string; items: { label: string; keys: string[] }[] }[] = [
  {
    label: 'Held in a drag',
    items: [
      { label: 'Drag an end of a Scene to change its speed', keys: ['F'] },
      { label: 'Drag an end of a Scene to roll the cut', keys: ['T'] },
      { label: 'Drag a Scene to slip it', keys: ['Y'] },
      { label: 'Drag a Scene to slide it', keys: ['U'] },
      { label: 'Drag with no snapping', keys: [ALT] },
      { label: 'Drop a clip or a photo on another one to swap them', keys: [ALT] },
      { label: 'Put it back while you drag', keys: ['Escape'] },
      { label: 'Click, or drag around things, to add them to what is selected', keys: ['Shift', MOD] },
    ],
  },
  {
    label: 'On what you clicked',
    items: [
      { label: 'Go along the Scenes, a Frame at a time for a sound, a marker, a point or an end of the range', keys: ['\u2190', '\u2192'] },
      { label: 'Move a Part on the Stage, ten times as far with Shift', keys: ['\u2190', '\u2192', '\u2191', '\u2193'] },
      { label: 'Select a Scene, a sound or a Part, type the words of a Part on the Stage', keys: ['Enter'] },
      { label: 'Put a file of the Library into the film: at the end with Shift, over the film with ' + ALT, keys: ['Enter'] },
      { label: 'Name a marker', keys: ['F2'] },
      { label: 'Take a marker or a point out', keys: ['Delete', 'Backspace'] },
      { label: 'Slip a sound: drag the grip at the foot of a sound', keys: [] },
    ],
  },
]

/**
 * The Guide, Crew > Guide (#27). Called once Setup has passed: with seen false (the first launch) the
 * panel opens by itself and main keeps it seen, so it never opens by itself again.
 */
export function wireGuide(seen: boolean) {
  const panel = $('guide-panel') as HTMLDialogElement
  const tabs = ['steps', 'keys'].map((name) => ({ tab: $(`guide-tab-${name}`), panel: $(`guide-${name}`) }))
  const show = (at: number) => {
    for (const [i, { tab, panel }] of tabs.entries()) {
      tab.setAttribute('aria-selected', String(i === at))
      tab.tabIndex = i === at ? 0 : -1
      panel.hidden = i !== at
    }
    panel.querySelector('.body')!.scrollTop = 0
  }
  for (const [i, { tab }] of tabs.entries()) {
    tab.addEventListener('click', () => show(i))
    tab.addEventListener('keydown', (e) => {
      const to = { ArrowRight: 1 - i, ArrowLeft: 1 - i, Home: 0, End: 1 }[e.key]
      if (to === undefined || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      show(to)
      tabs[to].tab.focus()
    })
  }
  const open = (at = 0) => {
    show(at)
    panel.showModal()
    panel.focus() // the panel, not the first control: no focus ring on Close
  }
  const keys = $('guide-keys')
  const [make, text] = [(tag: string) => document.createElement(tag), (tag: string, textContent: string) => Object.assign(document.createElement(tag), { textContent })]
  for (const { label, items } of [...BY_HAND, ...keyList(MAC)]) {
    const [group, list] = [make('div'), make('ul')]
    list.setAttribute('aria-label', label)
    for (const item of items) {
      const [row, names] = [make('li'), make('span')]
      names.append(...item.keys.map((k) => text('kbd', k)))
      row.append(text('span', item.label), names)
      list.append(row)
    }
    group.append(text('h4', label), list)
    keys.append(group)
  }
  provide({ guide: { run: () => open() }, keys: { run: () => open(1) } })
  $('guide-close').addEventListener('click', () => panel.close())
  // Keys in the panel are not the transport's or the Notes' (Space, N), as in Settings.
  panel.addEventListener('keydown', (e) => panel.open && e.stopPropagation()) // not while it fades out, still holding the focus
  // Step 1 says to drop a folder on the window: the drop goes through, and the Guide steps aside to show it.
  window.addEventListener('drop', (e) => e.dataTransfer?.files.length && panel.open && panel.close(), true)
  const first = () => {
    if (!panel.open) open() // the user may have opened it by hand while Setup showed
    // shortcut: a failed write opens it again next launch, which is the safe side.
    kapecut.settings.markGuideSeen().catch((e) => console.error('[kapecut] Guide seen could not be saved:', e))
  }
  // Setup can pass and still show (an outdated skill, All set): the first open waits for it to close, not over it.
  const setup = $('setup')
  if (!seen && setup.hidden) first()
  else if (!seen) {
    const watch = new MutationObserver(() => setup.hidden && (watch.disconnect(), first()))
    watch.observe(setup, { attributes: true, attributeFilter: ['hidden'] })
  }
}
