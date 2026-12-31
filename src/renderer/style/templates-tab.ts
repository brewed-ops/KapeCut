import { kapecut } from '../bridge'
import { $, errorText, toast } from '../dom'
import { onSaved } from '../files/saves'
import { icon } from '../icons'
import { ASK_LABELS } from '../agent/asks'
import { isOurs, onOurs } from '../agent/ours'
import { menusChanged, provide } from '../menus/commands'
import { ownTemplateActions } from './own-template'
import { offerPack } from './pack-ui'
import { offerReference } from './reference-ui'
import type { ListedTemplate, Style } from './template'
import { useTemplate } from './use-template'
import { createWall, wallHtml } from './wall'

const PAGE = `
  <p id="templates-now"></p>
  <div class="tpl-scroll" id="templates-scroll">${wallHtml('templates')}</div>
  <div class="tpl-foot">
    <div id="templates-details"><b id="templates-name"></b><p id="templates-line"></p><p class="about" id="templates-good"></p><p class="about" id="templates-bring"></p><p class="about" id="templates-credit"></p></div>
    <p id="templates-status" role="status"></p>
    <button class="primary" id="templates-use"></button>
    <button class="primary" id="templates-prompt" title="Your AI redraws the Scenes in this Style"></button>
  </div>`

type Options = {
  /** The film's Scenes, none in the Set-up state. */
  scenes(): string[]
  /** Has the user's AI redraw them in this Style: asks it, or copies the prompt for it. */
  redraw(style: Style): unknown
  /** Another Style is in the Project: its files are new on disk. */
  changed(style: Style | null): unknown
}

/**
 * The Templates tab beside the Library (#83): the style screen's wall in a narrow column, with the Project's Style marked.
 * Using another one changes the Style only. KapeCut never redraws a Scene: the Restyle prompt has the user's Agent do it.
 */
export function wireTemplatesTab(o: Options) {
  const panel = $('templates')
  panel.insertAdjacentHTML('beforeend', PAGE)
  const [use, prompt, status] = [$('templates-use') as HTMLButtonElement, $('templates-prompt'), $('templates-status')]
  const front = () => !panel.hidden && !panel.classList.contains('behind')
  let all: ListedTemplate[] | undefined // read when the tab first comes forward
  let style: Style | null = null
  let copying = false
  // By name: the copy keeps its card. A Style made by hand, or from a Template that is gone, is on no tile.
  const current = () => (style?.name ? all?.find((t) => t.name === style!.name) : undefined)

  const foot = () => {
    const t = wall.picked()
    const now = !!t && t === current()
    $('templates-details').hidden = !t
    if (t) for (const [id, text] of Object.entries({ name: t.name, line: t.line, good: `Good for: ${t.goodFor}`, bring: `You bring: ${t.bring}`, credit: t.credit ? `Look by: ${t.credit}` : '' })) $(`templates-${id}`).textContent = text
    use.hidden = !t || now
    use.disabled = copying
    use.textContent = style ? 'Change to this look' : 'Use this look'
    prompt.hidden = !now || !o.scenes().length
    own(t)
  }
  const own = ownTemplateActions($('templates-details'), () => reread())
  const wall = createWall('templates', {
    scroller: $('templates-scroll'),
    showing: front,
    none: 'No Templates were found.',
    chose: () => ((status.textContent = ''), foot()),
    use: () => change(),
  })
  let reads = 0 // the last read wins
  const refresh = async () => {
    const me = ++reads
    const read = await kapecut.templates.style().catch(() => null)
    if (me !== reads) return
    style = read
    $('templates-now').textContent = style ? `Look: ${style.name ?? 'your own'}` : 'No look yet'
    wall.current(current())
    foot()
    menusChanged()
  }
  const change = async () => {
    const t = wall.picked()
    if (!t || copying || t === current()) return
    use.disabled = copying = true
    status.textContent = ''
    try {
      if (!(await useTemplate(t))) return
      await refresh()
      await o.changed(style)
      if (o.scenes().length) status.textContent = isOurs() ? 'Your Scenes are still in the old look and may not draw. Your AI can redraw them:' : 'Your Scenes are still in the old look and may not draw. Paste this into your AI:'
      else toast(`${t.name} is the look of your film now`)
    } catch (e) {
      status.textContent = errorText(e)
    } finally {
      copying = false
      foot()
    }
  }
  const copy = async () => {
    await refresh() // as it is on disk now
    if (style) await o.redraw(style)
  }

  use.addEventListener('click', change)
  offerReference(panel.querySelector('.tpl-foot')!, panel, async (now) => (await refresh(), o.changed(now)))
  offerPack($('templates-scroll'), (id) => reread(id))
  prompt.addEventListener('click', copy)
  panel.addEventListener('keydown', (e) => void wall.key(e)) // handled here, so the arrows and Space do not reach the transport
  provide({ 'restyle-prompt': { run: copy, enabled: () => !!style && o.scenes().length > 0, label: () => (isOurs() ? ASK_LABELS.redraw : 'Copy Restyle prompt') } })
  onOurs(() => (prompt.innerHTML = isOurs() ? 'Ask your AI to redraw' : `${icon('copy')}Restyle prompt`))
  onSaved('style', ({ what }) => what === 'style' && void refresh())

  /** The Templates on disk are others now (#85). The picked one stays picked, unless `to` is. */
  const reread = async (to?: string) => {
    if (!all) return // never read yet
    const was = to ?? wall.picked()?.id
    all = await kapecut.templates.list()
    await refresh()
    wall.fill(all, all.find((t) => t.id === was) ?? current())
    wall.current(current())
  }
  // tabs.ts brings the panel forward and back by its class: the clips play only while it is seen.
  const seen = async () => {
    if (front() && !all) {
      all = []
      all = await kapecut.templates.list().catch((e) => (console.error('[kapecut] The Templates could not be read:', e), []))
      await refresh()
      wall.fill(all, current())
      wall.current(current())
    } else if (front()) void refresh()
    wall.direct()
  }
  let was = false
  new MutationObserver(() => front() !== was && ((was = !was), void seen())).observe(panel, { attributeFilter: ['class', 'hidden'] })
  panel.hidden = false
  void refresh()
  return { refresh, reread }
}
