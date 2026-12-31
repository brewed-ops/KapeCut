import type { AgentName } from '../../main/agents'
import { errorText } from '../dom'
import { icon } from '../icons'
import { ais, atWork, freshAis, lookAis, onAis, useAi } from './ais'
import { connect } from './connect-ui'
import { accountSays, blindSays, listSays, nameOf, pickSays, readsSays, switchedSays } from './words'

// Which AI works, seen and changed where it is started: the control beside Start, Study and Ask, and the list it opens, which Settings has too.

let count = 0
/** says: what the user is to know after a pick: from when it counts, or why it was not kept. '' for nothing. */
type On = { says?: (text: string) => void }

/** Makes a button open the list of them, over or under it. A pick there is the one of Settings. */
export function opensAis(button: HTMLElement, { says }: On = {}) {
  const pop = Object.assign(document.createElement('div'), { className: 'pop ai-list', popover: 'manual', id: `ai-list-${++count}` })
  const list = document.createElement('div')
  const note = Object.assign(document.createElement('p'), { id: `${pop.id}-note` })
  list.setAttribute('role', 'menu')
  list.setAttribute('aria-label', 'Your AI')
  list.setAttribute('aria-describedby', note.id)
  pop.append(list, note)
  button.after(pop) // in the same dialog, when it is in one
  button.setAttribute('aria-haspopup', 'menu')
  button.setAttribute('aria-expanded', 'false')
  button.setAttribute('aria-controls', pop.id)

  const all = listSays(null).map(({ agent }) => {
    const row = document.createElement('button')
    row.dataset.ai = agent
    row.type = 'button'
    row.tabIndex = -1
    row.setAttribute('role', 'menuitemradio')
    row.innerHTML = `${icon('checkmark')}<b></b><em></em>`
    row.addEventListener('click', () => void pick(agent))
    return row
  })
  let rows = all
  const draw = () => {
    const says = listSays(ais())
    rows = all.filter((row) => says.some((s) => s.agent === row.dataset.ai))
    if (list.childElementCount !== rows.length) list.replaceChildren(...rows)
    says.forEach(({ name, state, on }, i) => {
      rows[i].querySelector('b')!.textContent = name
      rows[i].querySelector('em')!.textContent = state
      rows[i].setAttribute('aria-checked', String(on))
    })
    const at = atWork()
    note.textContent = [at && `${nameOf(at)} is at work. Another pick counts from the next thing you ask for.`, readsSays(ais()), ais()?.used === 'key' && blindSays(ais()?.key)].filter(Boolean).join(' ')
    if (pop.matches(':popover-open')) place()
  }
  onAis(draw)
  draw()

  const place = () => {
    const at = button.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: h } = pop
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.right - w))}px`
    pop.style.top = `${at.bottom + 6 + h < innerHeight - 8 ? at.bottom + 6 : Math.max(8, at.top - 6 - h)}px`
  }
  const outside = (e: Event) => !pop.contains(e.target as Node) && !button.contains(e.target as Node) && shut()
  const gone = () => shut()
  // Before anything else hears it: one Escape closes one thing.
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    shut(true)
  }
  const shut = (back = false) => {
    if (!pop.matches(':popover-open')) return
    pop.hidePopover()
    button.setAttribute('aria-expanded', 'false')
    window.removeEventListener('keydown', escape, true)
    window.removeEventListener('pointerdown', outside, true)
    window.removeEventListener('resize', gone)
    if (back) button.focus()
  }
  const open = () => {
    pop.showPopover()
    button.setAttribute('aria-expanded', 'true')
    place()
    window.addEventListener('keydown', escape, true)
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', gone)
    ;(rows.find((r) => r.getAttribute('aria-checked') === 'true') ?? rows[0]).focus()
    lookAis().catch((e) => console.error('[kapecut] Which AI is signed in could not be asked:', e))
  }
  const pick = async (agent: AgentName) => {
    shut(true)
    says?.('')
    try {
      if (ais()?.states[agent] === 'ready') await useAi(agent)
      else if ((await connect({ to: agent })) !== agent) return button.focus()
      button.focus()
      says?.(switchedSays(agent, atWork()))
    } catch (e) {
      says?.(`${errorText(e)}.`)
    }
  }
  button.addEventListener('click', () => (pop.matches(':popover-open') ? shut(true) : open()))
  button.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    e.stopPropagation()
    if (!pop.matches(':popover-open')) open()
  })
  pop.addEventListener('keydown', (e) => {
    e.stopPropagation() // no key here is the editor's
    if (e.key === 'Tab') return shut(true) // and on from the button
    const at = rows.indexOf(document.activeElement as HTMLButtonElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    rows.at(to % rows.length)!.focus()
  })
}

/** The control: names the AI that will work, and opens the list. It stands where its screen puts `el`. */
export function aiControl(on: On = {}) {
  const el = Object.assign(document.createElement('div'), { className: 'ai-pick' })
  const button = document.createElement('button')
  button.type = 'button'
  button.innerHTML = '<span><small>Your AI</small><b></b></span><u></u>'
  el.append(button)
  const [name, act] = [button.querySelector('b')!, button.querySelector('u')!]
  const draw = () => {
    const says = pickSays(ais())
    name.textContent = !ais() ? 'Checking' : [says.name, says.not ?? accountSays(ais(), ais()?.used)].filter(Boolean).join(', ')
    act.textContent = says.act
    button.setAttribute('aria-label', `Your AI: ${name.textContent}. ${says.act}`)
    button.title = `The AI that works on your film, with your own ${ais()?.used === 'key' ? 'key' : 'account'}`
  }
  opensAis(button, on)
  onAis(draw)
  draw()
  new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && freshAis()).observe(el) // only where it is seen
  return el
}

/** For beside Start: what the AI that will work, or is at work, can read beyond the film, or that it sees no pictures, and the way to a newer one that cannot. Empty when there is nothing to say. */
export function readsLine() {
  const el = Object.assign(document.createElement('span'), { className: 'reads' })
  const says = document.createElement('span')
  const renew = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Get the new one' })
  renew.addEventListener('click', () => void connect({ after: { agent: 'codex', why: 'old' } }))
  const draw = () => {
    const now = ais()
    const who = atWork() ?? now?.used ?? now?.picked
    const its = who === 'codex' && now?.readsAll
    const blind = who === 'key' ? blindSays(now?.key) : ''
    says.textContent = blind || readsSays(now)
    el.replaceChildren(...(blind ? [says] : its ? [says, ...(its === 'old' && !atWork() ? [' ', renew] : [])] : []))
  }
  onAis(draw)
  draw()
  return el
}
