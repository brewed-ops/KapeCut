import { kapecut } from '../bridge'
import { $, errorText, lockConfirm, toast } from '../dom'
import { icon } from '../icons'
import { provide } from '../menus/commands'
import { askName } from '../menus/rename-project'
import { lengthSays, openedSays, sizeSays, type HomeFilm } from './film'

const MAC = document.documentElement.dataset.platform === 'darwin'
const TRASH = MAC ? 'Trash' : 'Recycle Bin'

const PAGE = `
  <div class="home-head"><h2 id="home-title">Your films</h2><input id="home-search" type="search" aria-label="Search your films" placeholder="Search" hidden /><button id="home-folder">${icon('folder-open')}Open folder</button></div>
  <p id="home-status" role="status"></p>
  <p id="home-none" role="status"></p>
  <ul id="home-films" aria-labelledby="home-title"></ul>
  <div id="film-menu" role="menu" popover></div>`
const DELETE = `<dialog class="confirm" id="delete-film" aria-labelledby="delete-film-title" closedby="any">
  <h2 class="eyebrow" id="delete-film-title">Delete the film</h2>
  <p id="delete-film-text"></p>
  <p class="detail" id="delete-film-what"></p>
  <p id="delete-film-status" role="status"></p>
  <div class="row"><button id="delete-film-cancel">Cancel</button><button class="primary" id="delete-film-ok">${icon('delete')}Delete</button></div>
</dialog>`

/** From this many films on they can be searched by name. */
const MANY = 9

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => Object.assign(document.createElement(tag), { className, textContent: text })

type Act = { label: string; run(f: HomeFilm): unknown; /** Why it cannot be done now. */ not?(f: HomeFilm): string | undefined }

/**
 * Home (ADR 0034): a new film first, then all films KapeCut knows, in the editor's place while none is open. ready: the Setup checks have passed, before which
 * nothing opens. close: goes Home from the open one. remove: asks, then takes a film off the list.
 */
export function wireHome(o: { ready: Promise<unknown>; create(): unknown; choose(): unknown; open(dir: string): unknown; close(): unknown; remove(dir: string, name: string): unknown }) {
  const screen = $('home')
  const away = $('go-home')
  screen.innerHTML = PAGE
  document.body.insertAdjacentHTML('beforeend', DELETE)
  const [grid, menu, status, noMatch] = ['home-films', 'film-menu', 'home-status', 'home-none'].map($)
  const search = $('home-search') as HTMLInputElement
  let films: HomeFilm[] = []

  const opens = (act: () => unknown) => void o.ready.then(act)
  const open = (f: HomeFilm) => f.gone || opens(() => o.open(f.dir))
  const gone = (f: HomeFilm) => (f.gone ? 'Its folder is not there now' : undefined)
  const ACTS: Act[] = [
    { label: 'Open', run: open, not: gone },
    {
      label: 'Rename...',
      run: (f) => askName(f.name, (name) => void kapecut.home.rename(f.dir, name).then(refresh, (e) => (status.textContent = errorText(e)))),
      not: (f) => gone(f) ?? (f.begun ? undefined : 'It gets a name once it has its first Scene'),
    },
    { label: MAC ? 'Show in Finder' : 'Show in folder', run: (f) => kapecut.home.show(f.dir), not: gone },
    { label: 'Remove from the list...', run: (f) => o.remove(f.dir, f.name) },
    { label: 'Delete...', run: (f) => askDelete(f), not: gone },
  ]

  // One menu for all cards. A popover: it closes on Escape and on a click elsewhere, and gives the focus back.
  let of: HTMLElement | undefined // the card it is for
  const items = () => [...menu.querySelectorAll<HTMLButtonElement>('button')]
  /** at: where the right click was, else under the card's own button. */
  const showMenu = (card: HTMLElement, f: HomeFilm, at?: { x: number; y: number }) => {
    if (menu.matches(':popover-open')) menu.hidePopover()
    status.textContent = ''
    menu.setAttribute('aria-label', f.name)
    menu.replaceChildren(...ACTS.map((act) => {
      const why = act.not?.(f)
      const b = Object.assign(el('button', '', act.label), { tabIndex: -1, title: why ?? '' })
      b.setAttribute('role', 'menuitem')
      if (why) b.setAttribute('aria-disabled', 'true')
      b.onclick = () => why || (menu.hidePopover(), act.run(f))
      return b
    }))
    const more = card.querySelector<HTMLElement>('.more')!
    more.focus() // where the focus goes back to
    of = card
    card.classList.add('asked')
    menu.showPopover()
    const { left, bottom } = more.getBoundingClientRect()
    const { x, y } = at ?? { x: left, y: bottom + 4 }
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8))}px`
    items()[0].focus()
  }
  menu.addEventListener('toggle', (e) => (e as ToggleEvent).newState === 'closed' && of?.classList.remove('asked'))
  menu.addEventListener('keydown', (e) => {
    const all = items()
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key]
    if (e.key === 'Tab') menu.hidePopover()
    if (to === undefined) return
    e.preventDefault()
    all.at(to % all.length)!.focus()
  })
  menu.addEventListener('pointermove', (e) => (e.target as Element).closest('button')?.focus())

  const cardOf = (f: HomeFilm) => {
    const card = el('li', 'film')
    card.classList.toggle('gone', !!f.gone)
    const main = el('button', 'open')
    main.dataset.dir = f.dir
    main.title = f.dir
    if (f.gone) main.setAttribute('aria-disabled', 'true')
    const picture = el('span', 'still')
    const none = () => picture.replaceChildren(Object.assign(el('span', 'none'), { innerHTML: icon('video') }))
    if (f.still) picture.append(Object.assign(new Image(), { loading: 'lazy', decoding: 'async', alt: '', draggable: false, onerror: none, src: f.still }))
    else none()
    const about = el('span', 'about', f.gone ? 'Not there now. Its disk may not be plugged in, or its folder was moved' : f.opened ? openedSays(f.opened) : 'Not opened lately')
    main.append(picture, el('b', 'name', f.name), about)
    if (f.seconds) main.insertBefore(el('span', 'length', lengthSays(f.seconds)), about)
    main.onclick = () => open(f)
    const more = Object.assign(el('button', 'more'), { innerHTML: icon('more'), title: 'More' })
    more.setAttribute('aria-label', `More for ${f.name}`)
    more.setAttribute('aria-haspopup', 'menu')
    more.onclick = () => showMenu(card, f)
    card.append(main, more)
    card.oncontextmenu = (e) => (e.preventDefault(), showMenu(card, f, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined))
    return card
  }
  const start = el('li', 'fresh')
  start.append(Object.assign(el('button', 'open'), { innerHTML: `<span class="still">${icon('add')}</span><b class="name">New project</b><span class="about">Start a film</span>`, onclick: () => opens(o.create) }))
  grid.append(start)
  /** Only the card of a changed film is made again, so no other picture flickers and the page stays where it was scrolled to. */
  let drawn = new Map<string, { says: string; card: HTMLElement }>()
  const draw = (now: HomeFilm[]) => {
    films = now
    search.hidden = now.length < MANY
    if (search.hidden) search.value = ''
    const wanted = search.value.trim().toLocaleLowerCase()
    const found = now.filter((f) => f.name.toLocaleLowerCase().includes(wanted))
    noMatch.textContent = found.length || !now.length ? '' : `No film is called “${search.value.trim()}”`
    const focused = (document.activeElement as HTMLElement | null)?.closest('.film')?.querySelector<HTMLElement>('.open')?.dataset.dir
    const today = new Date().toDateString()
    drawn = new Map(found.map((f) => {
      const says = JSON.stringify([f, today])
      const had = drawn.get(f.dir)
      return [f.dir, had?.says === says ? had : { says, card: cardOf(f) }]
    }))
    const next = [start, ...[...drawn.values()].map((d) => d.card)]
    for (const c of cards()) if (!next.includes(c)) c.remove()
    next.forEach((c, i) => grid.children[i] === c || grid.insertBefore(c, grid.children[i] ?? null))
    if (focused && !grid.contains(document.activeElement)) drawn.get(focused)?.card.querySelector<HTMLElement>('.open')!.focus()
    rove()
  }
  search.oninput = () => draw(films)
  const refresh = async () => draw(await kapecut.home.films())

  // One stop for Tab, at the card used last; the arrows move over the cards, and Tab goes on to its three dots.
  const cards = () => [...grid.children] as HTMLElement[]
  const rove = (to = cards().find((c) => c.contains(document.activeElement)) ?? cards()[0]) => {
    for (const c of cards()) for (const b of c.querySelectorAll('button')) b.tabIndex = c === to ? 0 : -1
  }
  grid.addEventListener('focusin', () => rove())
  grid.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const all = cards()
    const at = all.findIndex((c) => c.contains(e.target as Node))
    const across = all.filter((c) => c.offsetTop === all[0].offsetTop).length
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + across, ArrowUp: at - across, Home: 0, End: all.length - 1 }[e.key]
    if (to === undefined || at < 0) return
    e.preventDefault()
    e.stopPropagation()
    all[to]?.querySelector<HTMLElement>('.open')!.focus()
  })

  const dialog = $('delete-film') as HTMLDialogElement
  const [says, what, wrong, ok] = ['delete-film-text', 'delete-film-what', 'delete-film-status', 'delete-film-ok'].map($)
  $('delete-film-cancel').onclick = () => dialog.close()
  const askDelete = async (f: HomeFilm) => {
    if (document.querySelector('dialog[open]')) return
    let found: Awaited<ReturnType<typeof kapecut.home.look>>
    try {
      found = await kapecut.home.look(f.dir)
    } catch (e) {
      return void (status.textContent = `“${f.name}” was not deleted. ${errorText(e)}.`)
    }
    says.textContent = `Delete “${f.name}”?`
    what.textContent = `Its whole folder moves to the ${TRASH}: ${found.files === 1 ? '1 file' : `${found.files} files`}, ${sizeSays(found.bytes)}, with the clips, sounds and pictures in it, and any video you exported into it. You can put it back from there. The folder is ${found.folder}`
    wrong.textContent = ''
    ok.onclick = async () => {
      lockConfirm(dialog, true)
      try {
        await kapecut.home.delete(f.dir)
      } catch (e) {
        return void (wrong.textContent = errorText(e))
      } finally {
        lockConfirm(dialog, false)
      }
      dialog.close()
      toast(`${f.name} is in the ${TRASH}`)
      await refresh()
    }
    dialog.showModal()
  }

  $('home-folder').onclick = () => opens(o.choose)
  away.onclick = () => o.close()
  kapecut.home.onFilm((f) => films.some((g) => g.dir === f.dir) && draw(films.map((g) => (g.dir === f.dir ? f : g))))
  addEventListener('focus', () => screen.hidden || void refresh()) // a disk was plugged in, or a film changed meanwhile

  return {
    /** Shows Home when KapeCut knows a film. */
    async show() {
      await refresh()
      if (!films.length) return false
      screen.hidden = false
      screen.classList.add('open')
      return true
    },
    refresh,
    /** A Project is open: the ways back. */
    offer() {
      away.hidden = false
      provide({ home: { run: () => o.close() } })
    },
  }
}
