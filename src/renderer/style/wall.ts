import { $ } from '../dom'
import { icon } from '../icons'
import { focusFirst, isTyping } from '../menus/commands'
import { find, kindsOf } from './find'
import type { ListedTemplate } from './template'

const media = (t: ListedTemplate, file: 'clip.mp4' | 'still.jpg') => `/templates/${encodeURIComponent(t.id)}/${file}`
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => Object.assign(document.createElement(tag), { className, textContent: text })

/** The page of a wall: its ids start with id. */
export const wallHtml = (id: string) => `
    <div class="tpl-finder" id="${id}-finder">
      <div class="kinds" id="${id}-kinds" role="group" aria-label="Kinds"></div>
      <span class="count" id="${id}-count" role="status"></span>
      <input id="${id}-search" type="search" aria-label="Search Templates" placeholder="Search" spellcheck="false" />
    </div>
    <div class="tpl-wall" id="${id}-wall" role="listbox" aria-label="Templates"></div>
    <p class="tpl-none" id="${id}-none" hidden></p>`

/**
 * A wall of Templates to pick one from, with its kinds and search: the style screen (#80) and the Templates tab (#83). id: as
 * given to wallHtml, already in the page. scroller: what scrolls the tiles. showing: false keeps every clip still, call
 * direct() when it changes. none: what to say when there are no Templates at all. chose: another one is picked, or none.
 * use: Enter or a double click on the picked one.
 */
export function createWall(id: string, o: { scroller: HTMLElement; showing(): boolean; none: string; chose(t: ListedTemplate | undefined): void; use(): unknown }) {
  const [wall, kinds, search] = [$(`${id}-wall`), $(`${id}-kinds`), $(`${id}-search`) as HTMLInputElement]
  let all: ListedTemplate[] = []
  let shown: ListedTemplate[] = []
  const tiles = new Map<string, HTMLElement>() // by id, kept while the kind and search change
  let picked: ListedTemplate | undefined
  let hovered: string | undefined
  let kind = ''

  // The picked and the hovered tile play their clip over their still; every other one is a plain picture.
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const playing = new Map<string, () => void>() // id -> stop
  const play = (t: ListedTemplate) => {
    const stop = new AbortController()
    // From memory, so a loop starts over at once: the app's own scheme answers no ranges.
    const video = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true })
    let url = ''
    video.addEventListener('playing', () => video.classList.add('on'), { once: true }) // over the still from its first picture
    fetch(media(t, 'clip.mp4'), { signal: stop.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((clip) => {
        if (stop.signal.aborted) return
        video.src = url = URL.createObjectURL(clip)
        tiles.get(t.id)!.querySelector('.pic')!.append(video)
        return video.play()
      })
      .catch((e) => stop.signal.aborted || (video.remove(), console.warn(`[kapecut] Template "${t.id}" does not play:`, e))) // its still stays
    playing.set(t.id, () => (stop.abort(), video.remove(), URL.revokeObjectURL(url)))
  }
  const direct = () => {
    const want = !o.showing() || calm.matches ? [] : shown.filter((t) => t === picked || t.id === hovered)
    for (const [id, stop] of playing) if (!want.some((t) => t.id === id)) (stop(), playing.delete(id))
    for (const t of want) if (!playing.has(t.id)) play(t)
  }
  calm.addEventListener('change', direct)

  const choose = (t: ListedTemplate | undefined, focus = false) => {
    if (picked) mark(picked, false)
    picked = t
    if (t) mark(t, true)
    o.chose(t)
    if (t && focus) focusFirst(tiles.get(t.id)!) // which brings it into view
    direct()
  }
  const mark = (t: ListedTemplate, on: boolean) => {
    const tile = tiles.get(t.id)!
    tile.setAttribute('aria-selected', String(on))
    tile.tabIndex = on ? 0 : -1 // one stop for Tab; the arrows move inside
  }
  const tileOf = (t: ListedTemplate) => {
    const tile = el('div', 'tile')
    tile.dataset.id = t.id
    tile.setAttribute('role', 'option')
    tile.style.setProperty('--shape', t.formats[0].replace(':', ' / '))
    const pic = el('span', 'pic')
    pic.style.background = t.colors[0] // until the still is in, or when it cannot be drawn
    const still = Object.assign(new Image(), { loading: 'lazy', decoding: 'async', alt: '', draggable: false })
    still.addEventListener('error', () => still.remove())
    still.src = media(t, 'still.jpg') // after loading: an image that has its src first is fetched at once
    pic.append(still)
    const label = el('span', 'label')
    label.append(el('span', 'name', t.name), ...(t.standIn ? [el('span', 'tag', 'Placeholder')] : t.own ? [el('span', 'tag own', 'Yours')] : []))
    tile.append(pic, label)
    tiles.set(t.id, tile)
    mark(t, false)
    return tile
  }

  /** The wall for the kind and the search as they are now. The picked Template is always one on it. */
  const draw = () => {
    shown = find(all, kind, search.value)
    wall.replaceChildren(...shown.map((t) => tiles.get(t.id)!))
    o.scroller.scrollTop = 0
    for (const b of kinds.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.kind === kind))
    $(`${id}-count`).textContent = shown.length === all.length ? `${all.length} Templates` : `${shown.length} of ${all.length}`
    $(`${id}-none`).hidden = shown.length > 0
    $(`${id}-none`).textContent = all.length ? 'No Template fits. Try another word or kind.' : o.none
    choose(picked && shown.includes(picked) ? picked : shown[0])
  }
  /** Fills the wall anew. first: the one picked to start with, instead of the first. */
  const fill = (list: ListedTemplate[], first?: ListedTemplate) => {
    all = list
    const names = kindsOf(all)
    kind = search.value = ''
    picked = hovered = undefined
    shown = []
    direct() // it may have been full already: the old tiles go, and their clips with them
    tiles.clear()
    for (const t of all) tileOf(t)
    kinds.replaceChildren(...['', ...names].map((k) => Object.assign(el('button', '', k || 'All'), { onclick: () => ((kind = k), draw()) })))
    ;[...kinds.children].forEach((b, i) => ((b as HTMLElement).dataset.kind = ['', ...names][i]))
    $(`${id}-finder`).hidden = all.length < 2 // nothing to find
    picked = first && all.find((t) => t.id === first.id)
    draw()
    if (picked) tiles.get(picked.id)!.scrollIntoView({ block: 'nearest' })
  }
  /** Marks the Template the Project's Style came from, or none. */
  const current = (t: ListedTemplate | undefined) => {
    for (const [of, tile] of tiles) {
      tile.querySelector('.now')?.remove()
      if (of === t?.id) tile.querySelector('.pic')!.append(Object.assign(el('span', 'now'), { innerHTML: `${icon('checkmark')}<span>the look now</span>` }))
    }
  }

  wall.addEventListener('pointerover', (e) => ((hovered = tileAt(e)?.id), direct()))
  wall.addEventListener('pointerleave', () => ((hovered = undefined), direct()))
  const tileAt = (e: Event) => {
    const id = (e.target as Element).closest<HTMLElement>('.tile')?.dataset.id
    return shown.find((t) => t.id === id)
  }
  wall.addEventListener('click', (e) => tileAt(e) && choose(tileAt(e), true))
  wall.addEventListener('dblclick', (e) => tileAt(e) && o.use())
  search.addEventListener('input', draw)

  /** The Template an arrow leads to: the next in order, or the nearest across in the row above or below. */
  const towards = (key: string) => {
    const at = shown.indexOf(picked!)
    if (key === 'ArrowRight') return shown[at + 1]
    if (key === 'ArrowLeft') return shown[at - 1]
    if (key === 'Home') return shown[0]
    if (key === 'End') return shown.at(-1)
    const spot = (t: ListedTemplate) => {
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = tiles.get(t.id)!
      return { x: offsetLeft + offsetWidth / 2, y: offsetTop + offsetHeight / 2 }
    }
    const here = spot(picked!)
    const rows = shown.map((t) => ({ t, ...spot(t) })).filter(({ y }) => (key === 'ArrowDown' ? y > here.y + 1 : y < here.y - 1))
    const row = (key === 'ArrowDown' ? Math.min : Math.max)(...rows.map(({ y }) => y))
    return rows.filter(({ y }) => Math.abs(y - row) < 1).sort((a, b) => Math.abs(a.x - here.x) - Math.abs(b.x - here.x))[0]?.t
  }
  /** Handles a key pressed on the wall, its search or, with loose, nowhere; false when it is not the wall's. */
  const key = (e: KeyboardEvent, loose = false) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    const onTile = (loose && e.target === document.body) || wall.contains(e.target as Node)
    if (e.key === 'Escape' && search.value) ((search.value = ''), draw())
    else if (isTyping(e.target) && e.key === 'ArrowDown') choose(picked, true)
    else if (!onTile || !picked) return false
    else if (/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) choose(towards(e.key) ?? picked, true)
    else if (e.key === 'Enter') void o.use()
    else if (e.key !== ' ') return false // Space would scroll the wall
    e.preventDefault()
    return true
  }

  return { fill, current, direct, key, picked: () => picked, /** Focuses the picked tile. */ focus: () => choose(picked, true) }
}
