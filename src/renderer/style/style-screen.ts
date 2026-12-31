import { kapecut } from '../bridge'
import { $, errorText, toast } from '../dom'
import { isOurs, onOurs } from '../agent/ours'
import { icon } from '../icons'
import { ownTemplateActions } from './own-template'
import { offerPack } from './pack-ui'
import { offerReference } from './reference-ui'
import type { Style } from './template'
import { useTemplate } from './use-template'
import { createWall, wallHtml } from './wall'

const FEW = 3 // up to this many stand as tall as the window; more make rows that scroll

const PAGE = `
  <div class="wall">
    <h2 id="pick-title">Pick how it moves.</h2>
    <p>Your AI follows this look for the whole video.</p>${wallHtml('pick')}
  </div>
  <div class="gets">
    <div id="pick-details">
      <h2 id="pick-name"></h2>
      <p id="pick-line"></p>
      <dl>
        <dt>Good for</dt><dd id="pick-good"></dd>
        <dt>You bring</dt><dd id="pick-bring"></dd>
        <dt id="pick-by">Look by</dt><dd id="pick-credit"></dd>
        <dt>Formats</dt><dd id="pick-formats"></dd>
        <dt>Your AI gets</dt><dd>A written guide, finished example Scenes, fonts and motion code</dd>
      </dl>
      <div id="pick-colors" aria-hidden="true"></div>
    </div>
    <button class="primary" id="pick-use">Use this look</button>
    <p id="pick-status" role="status"></p>
    <div id="pick-own"></div>
    <button id="pick-blank">Back</button>
  </div>`

/**
 * The style screen (#80): a wall of the Templates on this computer, over the editor of a Project with no Scenes yet.
 * Using one has main copy it into the Project. closed: called whenever the screen leaves, with the Style the Project has
 * then. follow: a video of the user's own is what the film should look like. open: from the From scratch screen (#119) and File > New from template.
 */
export function wireStyleScreen(closed: (style: Style | null) => void, follow: () => unknown) {
  const screen = $('pick')
  screen.innerHTML = PAGE
  const use = $('pick-use') as HTMLButtonElement
  let copying = false

  // The editor is hidden while the screen shows (style-screen.css), so nothing under it takes a click or the focus.
  const show = (on: boolean) => {
    screen.hidden = !on
    screen.classList.toggle('open', on)
  }
  const close = async () => {
    show(false)
    wall.direct()
    closed(await kapecut.templates.style().catch(() => null))
  }
  const own = ownTemplateActions($('pick-details'), () => open())
  const useStyle = async () => {
    const t = wall.picked()
    if (!t || copying) return
    use.disabled = copying = true
    try {
      if (await useTemplate(t)) {
        toast(`${t.name} is the look of your film now`)
        await close()
      }
    } catch (e) {
      $('pick-status').textContent = errorText(e)
    } finally {
      copying = false
      use.disabled = !wall.picked()
    }
  }
  const wall = createWall('pick', {
    scroller: $('pick-wall'),
    showing: () => !screen.hidden,
    none: 'No Templates were found. Go back and say in your own words how it should look.',
    chose: (t) => {
      $('pick-details').hidden = !t
      use.disabled = !t || copying
      own(t)
      $('pick-status').textContent = ''
      if (!t) return
      const said = { name: t.name, line: t.line, good: t.goodFor, bring: t.bring, credit: t.credit ?? '', formats: t.formats.join(', ') }
      for (const [id, text] of Object.entries(said)) $(`pick-${id}`).textContent = text
      $('pick-by').hidden = $('pick-credit').hidden = !t.credit
      $('pick-colors').replaceChildren(...t.colors.map((color) => Object.assign(document.createElement('i'), { style: `background: ${color}` }))) // hex, checked by the reader
    },
    use: useStyle,
  })
  const open = async (first?: string) => {
    show(true)
    const all = await kapecut.templates.list().catch((e) => (console.error('[kapecut] The Templates could not be read:', e), []))
    screen.classList.toggle('few', all.length <= FEW)
    wall.fill(all, all.find((t) => t.id === first))
    wall.focus()
  }

  use.addEventListener('click', useStyle)
  offerReference($('pick-own'), null, () => !screen.hidden && close())
  const instead = Object.assign(document.createElement('button'), { className: 'own-entry', innerHTML: `${icon('video')}<b>Follow a video</b><span>Have one you like? Your film moves like it.</span>` })
  instead.addEventListener('click', () => (show(false), wall.direct(), follow()))
  onOurs(() => (instead.hidden = !isOurs()))
  $('pick-own').append(instead)
  offerPack($('pick-own'), (id) => !screen.hidden && open(id))
  $('pick-blank').addEventListener('click', close)
  // On the window, so the keys work before anything on the screen has the focus. The menus and a panel over it keep theirs.
  window.addEventListener('keydown', (e) => {
    if (screen.hidden || e.defaultPrevented || document.querySelector('dialog[open]')) return
    if (wall.key(e, true) || e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    void close()
  })
  return { open: () => open() }
}
