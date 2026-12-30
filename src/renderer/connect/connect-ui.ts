import type { AgentName } from '../../main/agents'
import type { Connected } from '../../main/connect-bridge'
import type { Problem, Progress } from '../../main/connect'
import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { ais, lookAis, useAi } from './ais'
import { CHOICES, nameOf, otherReady, pickSays, problemView, progressView, readOn, readsSays } from './words'

// Connect your AI (#112), the one way in: connect(). What each step says is in words.ts, the work is main's.

/** change: the user wants to pick, so ask even when one is ready. to: this one from now on: at once when it is signed in, else by its sign-in. after: how a run ended that the account is to blame for. */
export type Ask = { change?: boolean; to?: AgentName; after?: { agent: AgentName; why: 'needs-sign-in' | 'wrong-plan' | 'old' } }

let open: Promise<AgentName | null> | undefined

/**
 * Resolves to the Agent that is ready to start, or null: not now. When one is ready already nothing is shown, but of two that are
 * ready and none picked yet the user picks one here. Otherwise the dialog installs one and signs in, and resolves by itself once that is done. Never rejects.
 */
export function connect(ask: Ask = {}): Promise<AgentName | null> {
  return (open ??= go(ask)
    .catch((e) => (console.error('[kapecut] Connect your AI could not start:', e), null))
    .finally(() => ((open = undefined), asked && void lookAis().catch(() => {}))))
}
Object.assign(window, { kapecutConnect: connect }) // for the tests; a Scene that calls it can only show the dialog

let asked = false // the dialog was there, so who is signed in may be another
async function go({ change, to, after }: Ask) {
  asked = false
  const look = await lookAis()
  if (to && look.states[to] === 'ready') return await useAi(to), to
  if (look.used && !change && !after && !to) return look.used
  asked = true
  return show(look, after, to)
}
/** What "another AI" is after a run of this one: the other when it is signed in, in one press, else the two choices. */
export const another = (agent: AgentName): Ask => {
  const to = otherReady(ais(), agent)
  return to ? { to } : { change: true }
}

let hear: (p: Progress) => void = () => {}
kapecut.connect.onProgress((p) => hear(p))

function show(look: Connected, after: Ask['after'], to?: AgentName) {
  const dialog = $('connect-ai') as HTMLDialogElement
  const [title, text, choices, read, steps, status, action, later] = ['title', 'text', 'choices', 'read', 'steps', 'status', 'action', 'later'].map((id) => $(`connect-ai-${id}`))
  let ready: AgentName | null = null
  let turn = 0 // an answer to an earlier press says nothing any more
  let again: AgentName | null = null // the one whose sign-in did not count
  let renew: AgentName | null = null // the one that is too old: its installer gets the newest
  let press = () => {}

  const say = (v: { title: string; text: string; status?: string; button?: string; step?: number }) => {
    title.textContent = v.title
    text.textContent = v.text
    status.textContent = v.status ?? ''
    action.hidden = !v.button
    action.textContent = v.button ?? ''
    choices.hidden = read.hidden = true
    steps.hidden = v.step === undefined
    ;[...steps.children].forEach((li, i) => {
      li.classList.toggle('on', i <= (v.step ?? -1)) // the one at work is half lit (connect.css)
      if (i === v.step) li.setAttribute('aria-current', 'step')
      else li.removeAttribute('aria-current')
    })
  }
  const pick = () => {
    turn++
    const { not } = pickSays(look)
    const ready = CHOICES.filter((c) => look.states[c.agent] === 'ready')
    if (look.picked && not && ready.length) say({ title: `${nameOf(look.picked)} ${not === 'not signed in' ? 'is not signed in' : not}`, text: `${ready[0].name} is signed in, so you can go on with it. Or sign in to ${nameOf(look.picked)} again.` })
    else if (ready.length) say({ title: 'Pick your AI', text: ready.length > 1 ? 'Both are signed in. KapeCut keeps your pick, and you can change it at any time.' : 'You can change it at any time.' })
    else say({ title: 'Connect your AI', text: 'KapeCut gets it from its maker, then a sign-in page opens. You use your own account.' })
    choices.hidden = read.hidden = false
    if (ready.length > 1 && !look.picked) title.focus() // an Enter still held down picks nothing
    else choices.querySelector('button')!.focus()
  }
  const begin = async (agent: AgentName) => {
    const mine = ++turn
    let drawn = ''
    let installs = false
    hear = (p) => {
      if (mine !== turn) return
      installs ||= p.kind !== 'signing-in'
      const v = progressView(agent, p)
      say({ ...v, step: installs ? v.step : undefined })
      press = () => void begin(agent)
      if (drawn !== v.title) (drawn = v.title), (v.button ? action : later).focus()
    }
    say({ title: nameOf(agent), text: 'One moment.' })
    later.focus()
    const how = await kapecut.connect.begin(agent, again === agent, renew === agent).catch((e): Problem => (console.error('[kapecut]', errorText(e)), 'install'))
    if (mine !== turn || how === 'stopped') return
    if (how === 'ready') return (ready = agent), dialog.close()
    fail(agent, how)
  }
  const fail = (agent: AgentName, why: Problem) => {
    const v = problemView(agent, why)
    say(v)
    press = v.does === 'pick' ? pick : () => void begin(agent)
    action.focus()
  }

  choices.replaceChildren(
    ...CHOICES.map(({ agent, name, needs }) => {
      const button = document.createElement('button')
      const line = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text })
      const tag = look.used === agent ? 'In use' : look.states[agent] === 'ready' ? 'Signed in' : ''
      button.append(line('b', name), ...(tag ? [line('em', tag)] : []), line('span', needs), ...(agent === 'codex' && readsSays(look) ? [line('span', readsSays(look))] : []))
      button.addEventListener('click', () => void begin(agent))
      return button
    }),
  )
  read.textContent = `As the makers’ own pages said on ${readOn}.`
  action.onclick = () => press()
  later.onclick = () => dialog.close()
  dialog.onkeydown = (e) => e.stopPropagation() // no key here is the editor's
  // Before Settings hears it, which may be open under this one: one Escape closes one window.
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    dialog.close()
  }
  window.addEventListener('keydown', escape, true)

  dialog.showModal()
  if (after?.why === 'old') renew = after.agent
  else if (after) again = after.agent
  if (after?.why === 'wrong-plan') fail(after.agent, 'wrong-plan')
  else if (after) void begin(after.agent)
  else if (to) void begin(to)
  else pick()
  return new Promise<AgentName | null>((done) => {
    dialog.onclose = () => {
      turn++
      hear = () => {}
      window.removeEventListener('keydown', escape, true)
      if (!ready) void kapecut.connect.stop()
      done(ready)
    }
  })
}
