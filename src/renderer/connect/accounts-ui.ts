import type { Spent } from '../../main/agents'
import { kapecut } from '../bridge'
import { errorText } from '../dom'
import { ais, lookAis, onAis } from './ais'
import { connect, type Ask } from './connect-ui'
import { nameOf } from './words'

// More than one account of the same AI (ADR 0035): the list in Settings, and the way on with another one once a plan is used up. KapeCut never changes the account by itself.
// The page knows the names the user gave them. Whose they are is said in a window of the system.

type Account = NonNullable<ReturnType<typeof ais>>['accounts'][number]

/** One that is signed in, or may be. */
const isHere = (a: Account) => !!a.id || ['ready', 'wrong-plan', 'unknown'].includes(a.state)

const use = async (a: Account) => {
  await kapecut.connect.useAccount(a.agent, a.id)
  await lookAis()
}

/** A button for each other account that can go on, two at most, where those of `spent` cannot. The one that ran, not the one in use: the user may have picked another meanwhile. press: makes it the one in use; then the Run goes on where it stopped. */
export const otherAccounts = (spent: Spent[] = []): { label: string; press: () => Promise<Ask> }[] =>
  (ais()?.accounts ?? [])
    .filter((a) => a.state === 'ready' && spent.some((s) => s.agent === a.agent) && !spent.some((s) => s.agent === a.agent && s.account === a.id))
    .slice(0, 2)
    .map((a) => ({ label: `Use ${nameOf(a.agent)}, ${a.name}`, press: async () => (await use(a), { to: a.agent }) }))

/** Fills the card in Settings. say: a line for the user. */
export function wireAccounts(section: HTMLElement, say: (text: string) => void) {
  const card = section.querySelector<HTMLElement>('.card')!
  const button = (text: string, press: () => Promise<unknown>, label = text) => {
    const el = Object.assign(document.createElement('button'), { type: 'button', textContent: text })
    el.setAttribute('aria-label', label)
    el.addEventListener('click', async () => {
      say('')
      el.disabled = true
      await press().catch((e) => say(`${errorText(e)}.`))
      el.disabled = false
    })
    return el
  }
  const row = (...of: (Node | string)[]) => {
    const el = Object.assign(document.createElement('div'), { className: 'row' })
    el.append(...of)
    return el
  }
  const text = (title: string, says: string) => {
    const el = document.createElement('div')
    el.append(Object.assign(document.createElement('span'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: says }))
    return el
  }
  const rowOf = (a: Account) => {
    const ai = nameOf(a.agent)
    const name = Object.assign(document.createElement('input'), { value: a.name, maxLength: 30, spellcheck: false, autocomplete: 'off' })
    name.setAttribute('aria-label', `Name of ${ai}, ${a.name}`)
    name.addEventListener('keydown', (e) => e.key === 'Enter' && name.blur())
    name.addEventListener('change', async () => {
      say('')
      await kapecut.connect.nameAccount(a.agent, a.id, name.value).then(lookAis, (e) => ((name.value = a.name), say(`${errorText(e)}.`)))
    })
    const about = document.createElement('div')
    about.append(name, Object.assign(document.createElement('p'), { textContent: a.id ? `${ai}, added in KapeCut` : `${ai}, the one on this computer` }))
    const acts = Object.assign(document.createElement('div'), { className: 'acts' })
    const called = `${ai}, ${a.name}`
    if (a.used) acts.append(Object.assign(document.createElement('em'), { textContent: a.state === 'ready' ? 'In use' : a.state === 'unknown' ? 'In use, could not check' : 'In use, not signed in' }))
    else if (a.state === 'ready') acts.append(button('Use this one', () => use(a), `Use ${called}`))
    else acts.append(Object.assign(document.createElement('em'), { textContent: a.state === 'unknown' ? 'Could not check' : 'Not signed in' }))
    if (a.id) acts.append(button('Remove', async () => (await kapecut.connect.removeAccount(a.agent, a.id!)) && lookAis(), `Remove ${called} from KapeCut`))
    return row(about, acts)
  }
  let shown = ''
  const draw = () => {
    const all = ais()?.accounts ?? []
    section.hidden = !all.some(isHere)
    const says = JSON.stringify(all)
    if (says === shown || (card.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement)) return // never a name that is being typed
    shown = says
    const agents = [...new Set(all.map((a) => a.agent))]
    card.replaceChildren(
      ...agents.flatMap((agent) => {
        const its = all.filter((a) => a.agent === agent)
        if (!its.some(isHere)) return []
        const ai = nameOf(agent)
        return [...its.map(rowOf), row(text(`Another ${ai} account`, 'It is added beside the others, and nothing is signed out.'), button('Add', async () => void (await connect({ add: agent })), `Add another ${ai} account`))]
      }),
      row(text('Whose they are', 'The address and the plan, as each AI says them.'), button('Show', () => kapecut.connect.whose(), 'Show whose accounts these are')),
    )
  }
  onAis(draw)
  card.addEventListener('focusout', () => setTimeout(draw))
  draw()
}
