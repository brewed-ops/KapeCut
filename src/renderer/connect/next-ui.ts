import type { AgentName } from '../../main/agents'
import type { NextAis } from '../../main/next-ai'
import { kapecut } from '../bridge'
import { errorText } from '../dom'
import { icon } from '../icons'
import { ais, onAis } from './ais'
import { accountSays, choices, nameOf, nextSays, secondSays, twinSays } from './words'

// The list in Settings of who goes on when an AI is used up (ADR 0042). Off until the user turns it on. An entry is an AI, with the account of it that is in use.

/** say: a line for the user. */
export function wireNext(section: HTMLElement, say: (text: string) => void) {
  const card = section.querySelector<HTMLElement>('.card')!
  const on = section.querySelector<HTMLElement>('[role="switch"]')!
  const list = document.createElement('ol')
  const rest = document.createElement('div')
  card.append(list, rest)
  let next: NextAis = { on: false, order: [] }
  let turn = 0

  const keep = async (to: NextAis) => {
    turn++
    say('')
    try {
      next = await kapecut.settings.setNext(to.on, to.order)
    } catch (e) {
      say(`${errorText(e)}.`)
    }
    draw()
  }
  const button = (label: string, inner: string, press: () => NextAis) => {
    const el = Object.assign(document.createElement('button'), { type: 'button', innerHTML: inner })
    el.setAttribute('aria-label', label)
    el.addEventListener('click', () => (el.focus(), void keep(press())))
    return el
  }
  const rowOf = (tag: 'li' | 'div', title: string, says: string, ...acts: HTMLElement[]) => {
    const row = Object.assign(document.createElement(tag), { className: 'row' })
    const about = document.createElement('div')
    about.append(Object.assign(document.createElement('span'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: says }))
    const its = Object.assign(document.createElement('div'), { className: 'acts' })
    its.append(...acts)
    row.append(about, its)
    return row
  }
  const draw = () => {
    const now = ais()
    on.setAttribute('aria-checked', String(next.on))
    list.hidden = rest.hidden = !next.on
    if (!now) return
    const had = [list, rest].some((l) => l.contains(document.activeElement)) ? (document.activeElement as HTMLElement) : null
    const { order } = next
    const called = (a: AgentName) => [nameOf(a), accountSays(now, a)].filter(Boolean).join(', ')
    const of = (row: HTMLElement, agent: AgentName) => ((row.dataset.ai = agent), row)
    list.replaceChildren(
      ...order.map((a, i) => {
        const up = () => ({ ...next, order: [...order.slice(0, i - 1), a, order[i - 1], ...order.slice(i + 1)] })
        const acts = [...(i ? [button(`Up ${called(a)}`, icon('arrow-up'), up)] : []), button(`Remove ${called(a)} from the list`, 'Remove', () => ({ ...next, order: order.filter((b) => b !== a) }))]
        if (i) (acts[0].title = 'Move up'), (acts[0].className = 'icon')
        return of(rowOf('li', `${i + 1}. ${called(a)}`, nextSays(now, a), ...acts), a)
      }),
    )
    rest.replaceChildren(
      ...choices(now)
        .map((c) => c.agent)
        .filter((a) => !order.includes(a) && (a !== 'key' || now.key))
        .map((a) => {
          const twin = twinSays(now, order, a)
          return of(rowOf('div', called(a), twin || nextSays(now, a), ...(twin ? [] : [button(`Add ${called(a)} to the list`, 'Add', () => ({ ...next, order: [...order, a] }))])), a)
        }),
      ...now.accounts.filter((a) => !a.used && a.id !== undefined && now.accounts.some((b) => b.agent === a.agent && b.used)).map((a) => rowOf('div', `${nameOf(a.agent)}, ${a.name}`, secondSays)),
    )
    if (!had) return
    // The rows are new: the keyboard stays with the AI it was at, and with what it was about to do there
    const its = card.querySelector(`.row[data-ai="${had.closest<HTMLElement>('.row')!.dataset.ai}"]`)
    ;(its?.querySelector<HTMLElement>(`button[aria-label^="${had.getAttribute('aria-label')!.split(' ')[0]} "]`) ?? its?.querySelector('button') ?? on).focus()
  }
  const look = async () => {
    const mine = ++turn
    const now = await kapecut.settings.next()
    if (mine === turn) (next = now), draw()
  }
  on.addEventListener('click', () => void keep({ ...next, on: !next.on }))
  onAis(() => void look().catch((e) => console.error('[kapecut] The list of the next AIs could not be read:', e))) // another key, account or sign-in
  void look().catch((e) => console.error('[kapecut] The list of the next AIs could not be read:', e))
}
