import CHANGELOG from '../../../CHANGELOG.md?raw'
import type { UpdateStatus } from '../../main/update-status'
import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { exporting } from '../export/export-ui'
import { isTyping } from '../menus/commands'
import { dayOf, sectionsOf, versionsOf, versionsSince, type Section, type Version } from './changelog'
import { comesUp, noticeView, type Act } from './notice'

const LOOK = 300 // ms between two looks at what goes on
const CALM = 1500 // ms nothing else goes on before something comes up by itself
// Text the user typed that a restart would lose.
const TYPED = '#ask-text, .pop textarea, .pop input[type="text"]'

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', textContent = '') => Object.assign(document.createElement(tag), { className, textContent })

/**
 * What's new in the top bar: the list of all versions (CHANGELOG.md, in the app), and the notice that a newer one is out, which waits until nothing else goes on.
 * The notes of a version that is not installed come from the feed. Everything here is set as text, never as HTML.
 */
export function wireWhatsNew(checked: () => boolean) {
  const [button, notice, card, body, list, all, close] = ['whats-new', 'update-notice', 'news-update', 'news-body', 'news-list', 'news-all', 'news-close'].map($)
  const panel = $('news-panel') as HTMLDialogElement
  const versions = versionsOf(CHANGELOG)
  let now = ''
  let status: UpdateStatus = { state: 'idle' }
  let hidden = false // the download goes on without its notice
  let news: { since: string | null } | null = null // an update since the last launch: shown once

  // What goes on that nothing may lie over.
  let held = false
  window.addEventListener('pointerdown', (e) => (held = !notice.contains(e.target as Node)), true)
  for (const type of ['pointerup', 'pointercancel', 'dragend', 'drop']) window.addEventListener(type, () => (held = false), true)
  window.addEventListener('blur', () => (held = false)) // the window's own: let go outside it
  const seen = (selector: string) => [...document.querySelectorAll(selector)].some((el) => el.checkVisibility())
  const taken = () =>
    !checked() || held || !!exporting() || document.body.matches('[data-running], [data-exporting]') ||
    !!document.querySelector('#play-state.playing, main[data-replay], .files.dropping') ||
    seen('dialog[open], .pop, #menus [role="menu"], #setup, #new, #follow, #study, #pick')

  const say = (box: HTMLElement, text: string) => (box.querySelector('.says')!.textContent = text)
  const act = async (what: Act, box: HTMLElement) => {
    if (what === 'all') return open()
    if (what === 'hide') return (hidden = true), box === card ? panel.close() : look()
    if (what === 'install' && [...document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>(TYPED)].some((el) => el.checkVisibility() && el.value.trim()))
      return say(box, 'You typed something that is not sent yet. Send it or clear it, then press Restart to update.')
    try {
      await kapecut.updates[what]()
      if (what === 'later') panel.close()
    } catch (e) {
      say(box, errorText(e).replace(/\.?$/, '.'))
    }
  }
  // The same words and buttons in the notice and at the top of the list. Drawn anew only when they change, so a click is never lost to a new percent.
  const draw = (box: HTMLElement, within: boolean) => {
    const view = noticeView(status)
    box.hidden = !view
    if (!view) return
    const buttons = view.buttons.filter((b) => !within || b.act !== 'all')
    const key = JSON.stringify([view.title, view.text, buttons, view.leads])
    if (box.dataset.key !== key) {
      box.dataset.key = key
      const sections = within ? sectionsOf(('notes' in status && status.notes) || '') : [{ name: '', lines: view.leads.map((lead) => ({ lead, more: '' })) }]
      const row = make('div', 'row')
      row.append(...buttons.map(({ label, act: what }, i) => {
        const b = make('button', i || what === 'hide' ? '' : 'primary', label)
        b.addEventListener('click', () => void act(what, box))
        return b
      }))
      const bar = make('progress')
      bar.max = 100
      bar.setAttribute('aria-label', view.title)
      bar.hidden = view.percent === undefined
      const says = make('p', 'says', view.text)
      const [title, notes] = [make(within ? 'h3' : 'h2', '', view.title), sectionsEl(sections)]
      box.replaceChildren(...(within ? [title, bar, says, row, ...notes] : [title, ...notes, bar, says, row])) // in the list the notes may be long: the buttons stay in sight
    }
    box.querySelector('progress')!.value = view.percent ?? 0
  }

  const sectionsEl = (sections: Section[]) => sections.filter((s) => s.lines.length).flatMap(({ name, lines }) => {
    const ul = make('ul')
    ul.append(...lines.map(({ lead, more }) => {
      const li = make('li')
      if (lead) li.append(make('b', '', lead), ' ')
      li.append(more)
      return li
    }))
    return name ? [make('h4', '', name), ul] : [ul]
  })
  const fill = (shown: Version[]) => {
    list.replaceChildren(...shown.map((v) => {
      const [li, head] = [make('li'), make('div', 'head')]
      li.dataset.version = v.version
      head.append(make('h3', '', v.version), make('span', 'day', dayOf(v.date)), ...(v.version === now ? [make('span', 'used', 'You have this one')] : []))
      li.append(head, ...sectionsEl(v.sections))
      return li
    }))
    all.hidden = shown.length === versions.length
  }
  const open = (only = versions) => {
    if (panel.open) return
    fill(only)
    body.scrollTop = 0
    panel.showModal()
    panel.focus() // the panel, not the first control: no focus ring on Close
    look()
  }
  button.addEventListener('click', () => open())
  all.addEventListener('click', () => (fill(versions), panel.focus()))
  close.addEventListener('click', () => panel.close())
  panel.addEventListener('keydown', (e) => panel.open && e.stopPropagation()) // the editor's keys are not the panel's, as in the Guide

  let calmSince = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  function look() {
    clearTimeout(timer)
    const busy = taken()
    if (busy) calmSince = Date.now()
    const calm = Date.now() - calmSince >= CALM
    const up = comesUp(status) && !hidden
    if (news && calm && !isTyping(document.activeElement)) {
      const shown = versionsSince(versions, news.since, now)
      news = null
      void kapecut.updates.seen()
      if (shown.length) return open(shown)
    }
    notice.style.setProperty('--at', `${Math.max(14, button.getBoundingClientRect().left)}px`)
    notice.hidden = !up || busy || (notice.hidden && !calm)
    if (news || up) timer = setTimeout(look, LOOK)
  }

  void Promise.all([kapecut.updates.version(), kapecut.updates.news()]).then(([version, since]) => {
    ;[now, news] = [version, since]
    look()
  }).catch((e) => console.error("[kapecut] What's new could not start:", e))
  kapecut.updates.onStatus((s) => {
    if (s.state !== 'downloading') hidden = false // ready, or it failed: worth a notice again
    status = s
    draw(notice, false)
    if (!comesUp(s)) notice.hidden = true
    draw(card, true)
    const waits = noticeView(s) !== null
    button.toggleAttribute('data-new', waits)
    if (waits) button.setAttribute('aria-description', 'A new version of KapeCut is out')
    else button.removeAttribute('aria-description')
    button.title = waits ? 'A new version of KapeCut is out' : 'What is new in KapeCut, version by version'
    look()
  })
}
