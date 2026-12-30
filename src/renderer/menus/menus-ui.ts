import type { MenuEntry, MenuModel, MenuRow } from '../../main/menu'
import { kapecut } from '../bridge'
import { $ } from '../dom'
import { icon } from '../icons'
import { commandFor, isTyping, menuModel, MENUS, menusChanged, roleOf, runCommand, runKey, takesKey, watchFirst, watchMenus, type CommandId } from './commands'

const MAC = document.documentElement.dataset.platform === 'darwin'
type Item = Exclude<MenuEntry, { type: 'separator' }>
const isItem = (i: MenuEntry): i is Item => !('type' in i)

/**
 * The window's File, Edit, Scene, Sound and Crew menus (#67), the native menu bar's clicks, and every shortcut. What they
 * hold and run is commands.ts; this is how they open, move and close (the ARIA menu bar pattern).
 */
export function wireMenus() {
  const bar = $('menus')
  let shown = -1 // which menu is open
  let before: HTMLElement | null = null // what had focus when it opened: a text field keeps its Undo and gets focus back
  const typing = () => isTyping(shown < 0 ? document.activeElement : before)
  let model: MenuModel = menuModel(MAC)
  const tops = MENUS.map(({ label }, n) => {
    const holder = Object.assign(document.createElement('div'), { className: 'menu' })
    const button = Object.assign(document.createElement('button'), { textContent: label, tabIndex: n ? -1 : 0 })
    button.setAttribute('role', 'menuitem')
    button.setAttribute('aria-haspopup', 'menu')
    button.setAttribute('aria-expanded', 'false')
    holder.append(button)
    return button
  })
  bar.append(...tops.map((b) => b.parentElement!))

  const itemsOf = (menu: Element | null | undefined) => [...(menu?.querySelectorAll<HTMLElement>(':scope > [role^="menuitem"]') ?? [])]
  const menuBox = () => tops[shown]?.parentElement!.querySelector<HTMLElement>(':scope > [role="menu"]')
  const listBox = () => bar.querySelector<HTMLElement>('.list')
  const greyed = (el: Element) => el.getAttribute('aria-disabled') === 'true'

  const box = (label: string, className: string) => {
    const el = Object.assign(document.createElement('div'), { className })
    el.setAttribute('role', 'menu')
    el.setAttribute('aria-label', label)
    return el
  }
  // Creates an item or brings it up to date.
  const paint = (el: HTMLElement, i: Item | MenuRow) => {
    const enabled = 'role' in i && i.role ? isTyping(before) : i.enabled
    el.setAttribute('role', i.checked === undefined ? 'menuitem' : 'menuitemcheckbox')
    if (i.checked !== undefined) el.setAttribute('aria-checked', String(i.checked))
    el.setAttribute('aria-disabled', String(!enabled))
    el.querySelector('.label')!.textContent = i.label
  }
  const itemEl = (i: Item | MenuRow) => {
    const el = Object.assign(document.createElement('button'), { tabIndex: -1, innerHTML: `${icon('checkmark', 'check')}<span class="label"></span>` })
    if ('id' in i) {
      el.dataset.id = i.id
      if (i.key) {
        el.append(Object.assign(document.createElement('kbd'), { textContent: i.key, ariaHidden: 'true' }))
        el.setAttribute('aria-keyshortcuts', i.key)
      }
      if (i.items) {
        el.setAttribute('aria-haspopup', 'menu')
        el.setAttribute('aria-expanded', 'false')
        el.insertAdjacentHTML('beforeend', icon('chevron-down', 'more'))
      }
    } else {
      el.dataset.arg = el.title = i.arg
    }
    paint(el, i)
    return el
  }

  const closeList = () => {
    listBox()?.remove()
    bar.querySelector('[data-id][aria-expanded="true"]')?.setAttribute('aria-expanded', 'false')
  }
  let openedAt = 0 // how far the menu was scrolled as its list opened
  const openList = (el: HTMLElement) => {
    const i = model[shown].items.filter(isItem).find((i) => i.id === el.dataset.id)
    if (!i?.items || greyed(el)) return
    if (el.getAttribute('aria-expanded') === 'true') return
    closeList()
    const list = box(i.label, 'list')
    openedAt = el.parentElement!.scrollTop
    list.append(...i.items.map(itemEl))
    el.setAttribute('aria-expanded', 'true')
    el.after(list)
    // Beside its item and inside the window, counted from where 0, 0 is: a blurred bar moves that.
    list.style.left = list.style.top = '0'
    const [zero, item, menu] = [list, el, el.parentElement!].map((b) => b.getBoundingClientRect())
    list.style.left = `${menu.right - 6 - zero.left}px`
    list.style.top = `${Math.min(item.top, innerHeight - zero.height - 8) - zero.top}px`
  }
  const show = (n: number) => {
    if (shown < 0) before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeList()
    menuBox()?.remove()
    tops[shown]?.setAttribute('aria-expanded', 'false')
    shown = n
    model = menuModel(MAC, typing())
    const menu = box(model[n].label, 'drop')
    menu.append(...model[n].items.map((i) => (isItem(i) ? itemEl(i) : document.createElement('hr'))))
    // It stands still while its item goes. The event of a scroll that brought the item into view comes after its list is open.
    menu.addEventListener('scroll', () => menu.scrollTop !== openedAt && closeList())
    tops[n].after(menu)
    tops[n].setAttribute('aria-expanded', 'true')
    focusTop(n)
  }
  const focusTop = (n: number) => {
    for (const b of tops) b.tabIndex = b === tops[n] ? 0 : -1
    tops[n].focus()
  }
  /** back: focus returns to what had it, or stays on the menu's own button when the keyboard came from the bar. */
  const close = (back = true) => {
    if (shown < 0) return
    const [top, to] = [tops[shown], before]
    closeList()
    menuBox()?.remove()
    top.setAttribute('aria-expanded', 'false')
    shown = -1
    before = null
    if (!back) return
    if (to && bar.contains(to)) top.focus()
    else if (to && to !== document.body && to.isConnected) to.focus()
    else (document.activeElement as HTMLElement | null)?.blur()
  }
  watchFirst((el) => {
    if (shown < 0) return false
    before = el
    menusChanged() // Undo is the text's in a field
    return true
  })
  // Focus first, then the command: Undo needs its text field, and a panel gives focus back to what had it.
  const activate = (el: HTMLElement) => {
    if (greyed(el)) return
    if (el.ariaHasPopup) return openList(el)
    const id = el.dataset.id ?? el.closest('.list')?.previousElementSibling?.getAttribute('data-id')
    const role = model[shown].items.filter(isItem).find((i) => i.id === id)?.role
    close()
    if (role) void kapecut.menu.edit(role)
    else if (id) runCommand(id, el.dataset.arg)
  }

  // The mouse. mousedown would move focus to the button, and the text field it was in would lose it.
  bar.addEventListener('mousedown', (e) => e.preventDefault())
  tops.forEach((b, n) => {
    b.addEventListener('click', () => (shown === n ? close() : show(n)))
    b.addEventListener('pointerenter', () => shown >= 0 && shown !== n && show(n))
  })
  bar.addEventListener('pointerover', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[role="menu"] > [role^="menuitem"]')
    if (!el) return
    el.focus({ preventScroll: true }) // one highlight, whichever of mouse and arrows moved last
    if (el.closest('.list')) return
    if (el.ariaHasPopup) openList(el)
    if (el.getAttribute('aria-expanded') !== 'true') closeList()
  })
  bar.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[role="menu"] > [role^="menuitem"]')
    if (el) activate(el)
  })
  document.addEventListener('pointerdown', (e) => !bar.contains(e.target as Node) && close(), true)
  bar.addEventListener('focusout', (e) => shown >= 0 && e.relatedTarget instanceof Node && !bar.contains(e.relatedTarget) && close(false)) // Tab

  bar.addEventListener('keydown', (e) => {
    const at = document.activeElement as HTMLElement
    const n = tops.indexOf(at as HTMLButtonElement)
    const list = at.closest<HTMLElement>('.list')
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    const side = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    const wrap = (i: number, of: number) => (i + of) % of
    const first = (menu: Element | null | undefined, last = false) => itemsOf(menu).at(last ? -1 : 0)?.focus()
    const enter = e.key === 'Enter' || e.key === ' '
    if (shown < 0) {
      // On the closed bar only these keys are the menus'; the rest reach the editor.
      if (side) focusTop(wrap(n + side, tops.length))
      else if (step || enter) (show(n), first(menuBox(), step === -1))
      else return
    } else if (e.key === 'Tab') return
    else if (e.key === 'Escape') close()
    else if (e.key === 'ArrowLeft' && list) {
      const owner = list.previousElementSibling as HTMLElement
      closeList()
      owner.focus()
    } else if (e.key === 'ArrowRight' && at.ariaHasPopup && n < 0 && !greyed(at)) (openList(at), first(listBox()))
    else if (side) (show(wrap(shown + side, tops.length)), first(menuBox()))
    else if (n >= 0 && (step || enter)) first(menuBox(), step === -1)
    else if (step || e.key === 'Home' || e.key === 'End') {
      const items = itemsOf(at.parentElement)
      if (!list) closeList()
      items.at(e.key === 'Home' ? 0 : e.key === 'End' ? -1 : wrap(items.indexOf(at) + step!, items.length))?.focus()
    } else if (enter) {
      activate(at)
      if (listBox()) first(listBox())
    } else if (e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
  })

  // Shortcuts. A modal panel or a text field keeps its keys.
  const modal = () => !!document.querySelector('dialog[open]')
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || isTyping(e.target) || modal()) return
    const id = commandFor(e, MAC)
    if (!id || !takesKey(id, e)) return
    e.preventDefault() // a focused button or slider does not act on it too
    runKey(id, e)
  })

  // The native menu bar. Its accelerators are the page's shortcuts again, for a press the page never saw or left alone.
  kapecut.menu.onRun((id, arg, byKey) => {
    const role = byKey && isTyping(document.activeElement) ? roleOf(id) : undefined
    if (role) return void kapecut.menu.edit(role) // the field got the focus a moment ago: the native menu had yet to hear
    if (modal() || (byKey && isTyping(document.activeElement))) return
    if (byKey) runKey(id as CommandId)
    else runCommand(id, arg)
  })
  const send = () => void kapecut.menu.set(modal() ? greyAll(model) : model).catch((e) => console.error('[kapecut] The native menu could not be set:', e))
  watchMenus(MAC, (now) => {
    model = now
    send()
    for (const i of shown < 0 ? [] : now[shown].items.filter(isItem)) {
      const el = menuBox()?.querySelector<HTMLElement>(`:scope > [data-id="${i.id}"]`)
      if (el) paint(el, i)
    }
  }, typing)
  for (const type of ['focusin', 'focusout']) document.addEventListener(type, menusChanged) // Undo is the text's or the film's
  new MutationObserver((seen) => seen.some((m) => m.target instanceof HTMLDialogElement) && send()).observe(document.body, { subtree: true, attributeFilter: ['open'] })
}

// Behind a modal panel nothing of the editor answers, so its items say so. The text actions still work in it: Cut, Copy and
// the like are the text's there, also when nothing is typed (a message marked with the mouse).
const TEXT = ['cut', 'copy', 'paste', 'selectAll']
const greyAll = (model: MenuModel): MenuModel =>
  model.map((m) => ({
    ...m,
    items: m.items.map((i) => {
      if (!isItem(i)) return i
      const role = roleOf(i.id)
      return { ...i, enabled: false, ...(role && TEXT.includes(role) && { role }) }
    }),
  }))
