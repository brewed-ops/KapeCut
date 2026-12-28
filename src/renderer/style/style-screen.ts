import { kapecut } from '../bridge'
import { $, errorText, toast } from '../dom'
import { isTyping } from '../menus/commands'
import { find, kindsOf } from './find'
import type { ListedTemplate, Style } from './template'

const FEW = 3 // up to this many stand as tall as the window; more make rows that scroll
const media = (t: ListedTemplate, file: 'clip.mp4' | 'still.jpg') => `/templates/${encodeURIComponent(t.id)}/${file}`
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => Object.assign(document.createElement(tag), { className, textContent: text })

const PAGE = `
  <div class="wall">
    <h2 id="pick-title">Pick how it moves.</h2>
    <p>Your Agent follows this look for the whole video.</p>
    <div class="finder" id="pick-finder">
      <div class="kinds" id="pick-kinds" role="group" aria-label="Kinds"></div>
      <span class="count" id="pick-count" role="status"></span>
      <input id="pick-search" type="search" aria-label="Search Templates" placeholder="Search" spellcheck="false" />
    </div>
    <div id="pick-wall" role="listbox" aria-label="Templates"></div>
    <p id="pick-none" hidden></p>
  </div>
  <div class="gets">
    <div id="pick-details">
      <h2 id="pick-name"></h2>
      <p id="pick-line"></p>
      <dl>
        <dt>Good for</dt><dd id="pick-good"></dd>
        <dt>You bring</dt><dd id="pick-bring"></dd>
        <dt>Formats</dt><dd id="pick-formats"></dd>
        <dt>Your Agent gets</dt><dd>A written guide, finished example Scenes, fonts and motion code</dd>
      </dl>
      <div id="pick-colors" aria-hidden="true"></div>
    </div>
    <button class="primary" id="pick-use">Use this style</button>
    <p id="pick-status" role="status"></p>
    <button id="pick-blank">Start without a style</button>
  </div>`

/**
 * The style screen (#80): a wall of the Templates on this computer, over the editor of a Project with no Scenes yet. It
 * opens by itself while the Project has no Style. Using one has main copy it into the Project. closed: called whenever the
 * screen leaves, with the Style the Project has then. Returns what File > New from template does here: open the wall.
 */
export function wireStyleScreen(closed: (style: Style | null) => void) {
  const screen = $('pick')
  screen.innerHTML = PAGE
  const [wall, kinds, search, use] = [$('pick-wall'), $('pick-kinds'), $('pick-search') as HTMLInputElement, $('pick-use') as HTMLButtonElement]
  let all: ListedTemplate[] = []
  let shown: ListedTemplate[] = []
  const tiles = new Map<string, HTMLElement>() // by id, kept while the kind and search change
  let picked: ListedTemplate | undefined
  let hovered: string | undefined
  let kind = ''
  let copying = false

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
    const want = screen.hidden || calm.matches ? [] : shown.filter((t) => t === picked || t.id === hovered)
    for (const [id, stop] of playing) if (!want.some((t) => t.id === id)) (stop(), playing.delete(id))
    for (const t of want) if (!playing.has(t.id)) play(t)
  }
  calm.addEventListener('change', direct)

  const choose = (t: ListedTemplate | undefined, focus = false) => {
    if (picked) mark(picked, false)
    picked = t
    if (t) mark(t, true)
    $('pick-details').hidden = !t
    use.disabled = !t || copying
    $('pick-status').textContent = ''
    if (t) {
      const said = { name: t.name, line: t.line, good: t.goodFor, bring: t.bring, formats: t.formats.join(', ') }
      for (const [id, text] of Object.entries(said)) $(`pick-${id}`).textContent = text
      $('pick-colors').replaceChildren(...t.colors.map((color) => Object.assign(document.createElement('i'), { style: `background: ${color}` }))) // hex, checked by the reader
      if (focus) tiles.get(t.id)!.focus() // which brings it into view
    }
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
    label.append(el('span', 'name', t.name), ...(t.standIn ? [el('span', 'tag', 'Placeholder')] : []))
    tile.append(pic, label)
    tiles.set(t.id, tile)
    mark(t, false)
    return tile
  }

  /** The wall for the kind and the search as they are now. The picked Template is always one on it. */
  const draw = () => {
    shown = find(all, kind, search.value)
    wall.replaceChildren(...shown.map((t) => tiles.get(t.id)!))
    wall.scrollTop = 0
    for (const b of kinds.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.kind === kind))
    $('pick-count').textContent = shown.length === all.length ? `${all.length} Templates` : `${shown.length} of ${all.length}`
    $('pick-none').hidden = shown.length > 0
    $('pick-none').textContent = all.length ? 'No Template fits. Try another word or kind.' : 'No Templates were found. Start without a style and describe the look to your Agent.'
    choose(picked && shown.includes(picked) ? picked : shown[0])
  }

  // The editor is hidden while the screen shows (style-screen.css), so nothing under it takes a click or the focus.
  const show = (on: boolean) => {
    screen.hidden = !on
    screen.classList.toggle('open', on)
  }
  const close = async () => {
    show(false)
    direct()
    closed(await kapecut.templates.style().catch(() => null))
  }
  const useStyle = async () => {
    if (!picked || copying) return
    const { id, name } = picked
    use.disabled = copying = true
    try {
      await kapecut.templates.use(id)
      toast(`${name} is the Style of this Project`)
      await close()
    } catch (e) {
      $('pick-status').textContent = errorText(e)
    } finally {
      copying = false
      use.disabled = !picked
    }
  }
  const open = async () => {
    show(true)
    all = await kapecut.templates.list().catch((e) => (console.error('[kapecut] The Templates could not be read:', e), []))
    const names = kindsOf(all)
    kind = search.value = ''
    picked = hovered = undefined
    shown = []
    direct() // it may be open already: the old tiles go, and their clips with them
    tiles.clear()
    for (const t of all) tileOf(t)
    kinds.replaceChildren(...['', ...names].map((k) => Object.assign(el('button', '', k || 'All'), { onclick: () => ((kind = k), draw()) })))
    ;[...kinds.children].forEach((b, i) => ((b as HTMLElement).dataset.kind = ['', ...names][i]))
    $('pick-finder').hidden = all.length < 2 // nothing to find
    screen.classList.toggle('few', all.length <= FEW)
    draw()
    choose(picked, true)
  }

  wall.addEventListener('pointerover', (e) => ((hovered = tileAt(e)?.id), direct()))
  wall.addEventListener('pointerleave', () => ((hovered = undefined), direct()))
  const tileAt = (e: Event) => {
    const id = (e.target as Element).closest<HTMLElement>('.tile')?.dataset.id
    return shown.find((t) => t.id === id)
  }
  wall.addEventListener('click', (e) => tileAt(e) && choose(tileAt(e), true))
  wall.addEventListener('dblclick', (e) => tileAt(e) && useStyle())
  search.addEventListener('input', draw)
  use.addEventListener('click', useStyle)
  $('pick-blank').addEventListener('click', close)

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
  // On the window, so the keys work before anything on the screen has the focus. The menus and a panel over it keep theirs.
  window.addEventListener('keydown', (e) => {
    if (screen.hidden || e.defaultPrevented || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return
    const typing = isTyping(e.target)
    const onTile = e.target === document.body || wall.contains(e.target as Node)
    if (e.key === 'Escape') {
      if (search.value) ((search.value = ''), draw())
      else void close()
    } else if (typing && e.key === 'ArrowDown') choose(picked, true)
    else if (!onTile || !picked) return
    else if (/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) choose(towards(e.key) ?? picked, true)
    else if (e.key === 'Enter') void useStyle()
    else if (e.key !== ' ') return // Space would scroll the wall
    e.preventDefault()
  })

  show(true) // the editor never flashes up before the wall
  void kapecut.templates.style().catch(() => null).then((style) => (style ? close() : open()))
  return open
}
