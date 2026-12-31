import type { AgentName, ProgramName } from '../../main/agents'
import { kapecut } from '../bridge'
import { errorText } from '../dom'
import { icon, type IconName } from '../icons'
import { ais, atWork, freshAis, lookAis, onAis, useAi } from './ais'
import { connect } from './connect-ui'
import { accountSays, blindSays, listSays, nameOf, pickSays, readsSays, switchedSays } from './words'

// Which AI works, seen and changed where it is started: the control beside Start, Study and Ask, and the list it opens, which Settings has too.

let count = 0
/** says: what the user is to know after a pick: from when it counts, or why it was not kept. '' for nothing. */
type On = { says?: (text: string) => void; /** One more row at its foot. */ last?: { label: string; title: string; press: () => void } }

/** Makes a button open the list of them, over or under it. A pick there is the one of Settings. */
export function opensAis(button: HTMLElement, { says, last }: On = {}) {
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

  const rowOf = (role: string, sign: IconName, press: () => unknown) => {
    const row = document.createElement('button')
    row.type = 'button'
    row.tabIndex = -1
    row.setAttribute('role', role)
    row.innerHTML = `${icon(sign)}<b></b><em></em>`
    row.addEventListener('click', () => void press())
    return row
  }
  const more = rowOf('menuitem', 'add', () => (shut(true), connect({ add: ais()!.used as ProgramName }))) // one more account of the AI in use
  const foot = last && rowOf('menuitem', 'plug-disconnected', () => (shut(true), last.press()))
  if (foot) (foot.querySelector('b')!.textContent = last.label), (foot.title = last.title)
  const known = new Map<string, HTMLButtonElement>()
  let rows: HTMLButtonElement[] = []
  const draw = () => {
    rows = listSays(ais()).map(({ agent, account, name, state, on }) => {
      const key = `${agent} ${account ?? ''}`
      const row = known.get(key) ?? rowOf('menuitemradio', 'checkmark', () => pick(agent, account))
      known.set(key, row)
      row.dataset.ai = agent
      row.querySelector('b')!.textContent = name
      row.querySelector('em')!.textContent = state
      row.setAttribute('aria-checked', String(on))
      return row
    })
    const used = ais()?.used
    if (used === 'codex' || used === 'claude') more.querySelector('b')!.textContent = `Add another ${nameOf(used)} account`, rows.push(more)
    if (foot) rows.push(foot)
    if (rows.length !== list.childElementCount || rows.some((row, i) => row !== list.children[i])) list.replaceChildren(...rows)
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
  /** account: the one of it to use, null for the first. Not there: it has one. */
  const pick = async (agent: AgentName, account?: string | null) => {
    shut(true)
    says?.('')
    try {
      if (account !== undefined) await kapecut.connect.useAccount(agent, account), await lookAis()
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
  button.innerHTML = '<span><small>Your AI</small><b></b></span><u></u>' + icon('chevron-down')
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
