import { commandNow, keysOf, runCommand, type CommandId } from './commands'
export type Act = { label: string; run(): unknown; keys?: string; /** It cannot be done now; a text says why. */ not?: string | boolean }

const MAC = document.documentElement.dataset.platform === 'darwin'
const menu = Object.assign(document.createElement('div'), { id: 'act-menu', role: 'menu', popover: 'auto' })
const items = () => [...menu.querySelectorAll<HTMLButtonElement>('button')]
let closed = () => {}

/** Commands of the menu bar as acts; a name of its own where the thing it is for is already said. */
export const commandActs = (list: readonly (CommandId | readonly [CommandId, string])[]): Act[] =>
  list.map((one) => {
    const [id, name] = typeof one === 'string' ? [one, undefined] : one
    const { label, enabled } = commandNow(id)
    return { label: name ?? label, run: () => runCommand(id), keys: keysOf(id, MAC).split(' or ')[0], not: !enabled }
  })

/**
 * The one menu for a right click and for three dots. name: what it is for. from: where the focus goes back to, and what it opens under when
 * `at`, the place of the click, is not given. It closes on Escape and on a press elsewhere; onClose hears of that.
 */
export function showActs(name: string, acts: readonly Act[], from: HTMLElement, at?: { x: number; y: number }, onClose = () => {}) {
  if (!menu.isConnected) document.body.append(menu)
  if (menu.matches(':popover-open')) menu.hidePopover()
  menu.setAttribute('aria-label', name)
  menu.replaceChildren(...acts.map((act) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: act.label, tabIndex: -1, title: typeof act.not === 'string' ? act.not : '' })
    b.setAttribute('role', 'menuitem')
    if (act.keys) b.append(Object.assign(document.createElement('kbd'), { textContent: act.keys, ariaHidden: 'true' }))
    if (act.not) b.setAttribute('aria-disabled', 'true')
    b.addEventListener('click', () => act.not || (menu.hidePopover(), act.run()))
    return b
  }))
  from.focus({ preventScroll: true })
  closed = onClose
  menu.showPopover()
  const { left, bottom } = from.getBoundingClientRect()
  const { x, y } = at ?? { x: left, y: bottom + 4 }
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8))}px`
  items()[0].focus()
}
/** Where a right click was, or undefined for one made by a key. */
export const clickAt = (e: MouseEvent) => (e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined)

menu.addEventListener('toggle', (e) => (e as ToggleEvent).newState === 'closed' && closed())
menu.addEventListener('keydown', (e) => {
  e.stopPropagation() // no key here is the transport's
  const all = items()
  const at = all.indexOf(document.activeElement as HTMLButtonElement)
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key]
  if (e.key === 'Tab') menu.hidePopover()
  if (to === undefined) return
  e.preventDefault()
  all.at(to % all.length)!.focus()
})
menu.addEventListener('pointermove', (e) => (e.target as Element).closest('button')?.focus())
