import type { AgentName, ProgramName, Spent } from '../../main/agents'
import type { Connected } from '../../main/connect-bridge'
import type { Problem, Progress } from '../../main/connect'
import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { ais, lookAis, useAi } from './ais'
import { CHOICES, choices as offered, nameOf, otherReady, pickSays, problemView, progressView, readOn, readsSays, takenSays } from './words'

// Connect your AI (#112), the one way in: connect(). What each step says is in words.ts, the work is main's.

/** add: one more account of that AI. change: the user wants to pick, so ask even when one is ready. key: to put in an API key, or take it out. to: this one from now on: at once when it is signed in, else by its sign-in. after: how a run ended that the account is to blame for. */
export type Ask = { add?: ProgramName; change?: boolean; key?: boolean; to?: AgentName; after?: { agent: AgentName; why: 'needs-sign-in' | 'wrong-plan' | 'old' } }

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
async function go({ add, change, key, to, after }: Ask) {
  asked = false
  const look = add ? (ais() ?? (await lookAis())) : await lookAis()
  if (add) return (asked = true), show(look, undefined, undefined, add)
  if (to && look.states[to] === 'ready') return await useAi(to), to
  if (look.used && !change && !key && !after && !to) return look.used
  asked = true
  return show(look, after, key ? 'key' : to)
}
/** What "another AI" is after a run of this one: another that is signed in, in one press, else the choices. */
export const another = (agent: AgentName, spent?: Spent[]): Ask => {
  const to = otherReady(ais(), agent, spent)
  return to ? { to } : { change: true }
}

let hear: (p: Progress) => void = () => {}
kapecut.connect.onProgress((p) => hear(p))

function show(look: Connected, after: Ask['after'], to?: AgentName, add?: ProgramName) {
  const dialog = $('connect-ai') as HTMLDialogElement
  const [title, text, choices, read, steps, status, action, later] = ['title', 'text', 'choices', 'read', 'steps', 'status', 'action', 'later'].map((id) => $(`connect-ai-${id}`))
  let ready: AgentName | null = null
  let turn = 0 // an answer to an earlier press says nothing any more
  let again: ProgramName | null = null // the one whose sign-in did not count
  let renew: ProgramName | null = null // the one that is too old: its installer gets the newest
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
    if (look.picked && look.states[look.picked] === 'unknown') say({ title: `${nameOf(look.picked)} could not be checked`, text: `It did not answer in time. Press it to try once more${ready.length ? `, or go on with ${nameOf(ready[0].agent)}` : ''}.` })
    else if (look.picked && not && ready.length) say({ title: `${nameOf(look.picked)} ${not === 'not signed in' ? 'is not signed in' : not}`, text: `${nameOf(ready[0].agent)} is ready, so you can go on with it. Or ${look.picked === 'key' ? 'put in your key' : `sign in to ${nameOf(look.picked)}`} again.` })
    else if (ready.length) say({ title: 'Pick your AI', text: ready.length > 1 ? `${['Two', 'Three', 'All'][ready.length - 2]} of these are ready. KapeCut keeps your pick, and you can change it at any time.` : 'You can change it at any time.' })
    else say({ title: 'Connect your AI', text: 'KapeCut gets it from its maker, then a sign-in page opens. You use your own account.' })
    choices.hidden = read.hidden = false
    if (ready.length > 1 && !look.picked) title.focus() // an Enter still held down picks nothing
    else choices.querySelector('button')!.focus()
  }
  /** The key is typed in a window of its own, over this one. refused: the one there is does not do. alone: nothing was here before it. */
  const askKey = async (alone: boolean, refused = false) => {
    const mine = ++turn
    say({ title: 'Use an API key', text: 'Your key goes in a window of its own, out of reach of the films you open.' })
    later.focus()
    const taken = await kapecut.connect.key(refused).catch((e) => (console.error('[kapecut]', errorText(e)), false))
    if (mine !== turn) return
    look = await lookAis()
    if (mine !== turn) return
    if (!taken) return alone ? dialog.close() : pick()
    ready = 'key'
    const says = takenSays(look.key)
    if (!says) return dialog.close()
    say({ title: `${nameOf('key')} is ready`, text: says, button: 'Go on' })
    press = () => dialog.close()
    action.focus()
  }
  const begin = async (agent: AgentName) => {
    if (agent === 'key') return look.states.key === 'ready' && !after && to !== 'key' ? useKey() : askKey(to === 'key')
    const mine = ++turn
    let drawn = ''
    let installs = false
    hear = (p) => {
      if (mine !== turn) return
      installs ||= p.kind !== 'signing-in'
      const v = progressView(agent, p, !!add)
      say({ ...v, step: installs ? v.step : undefined })
      press = () => void begin(agent)
      if (drawn !== v.title) (drawn = v.title), (v.button ? action : later).focus()
    }
    say({ title: nameOf(agent), text: 'One moment.' })
    later.focus()
    const how = await (add ? kapecut.connect.add(add) : kapecut.connect.begin(agent, again === agent, renew === agent)).catch((e): Problem => (console.error('[kapecut]', errorText(e)), 'install'))
    if (mine !== turn || how === 'stopped') return
    if (how === 'ready') return (ready = agent), dialog.close()
    fail(agent, how)
  }
  const useKey = async () => {
    await useAi('key')
    ready = 'key'
    dialog.close()
  }
  const fail = (agent: ProgramName, why: Problem) => {
    const v = problemView(agent, why)
    say(v)
    press = v.does === 'pick' && !add ? pick : () => void begin(agent)
    action.focus()
  }

  choices.replaceChildren(
    ...offered(look).map(({ agent, name, needs }) => {
      const choice = document.createElement('button')
      const mine = agent === 'key' && look.key
      const line = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text })
      const tag = look.used === agent ? 'In use' : look.states[agent] !== 'ready' ? '' : mine ? 'With your key' : 'Signed in'
      choice.append(line('b', mine ? mine.name : name), ...(tag ? [line('em', tag)] : []), line('span', needs), ...(agent === 'codex' && readsSays(look) ? [line('span', readsSays(look))] : []))
      choice.addEventListener('click', () => void begin(agent))
      return choice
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
  if (after?.agent === 'key') void askKey(true, after.why === 'needs-sign-in')
  else if (after) {
    if (after.why === 'old') renew = after.agent
    else again = after.agent
    if (after.why === 'wrong-plan') fail(after.agent, 'wrong-plan')
    else void begin(after.agent)
  }
  else if (add) void begin(add)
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
