import type { AgentName } from '../../main/agents'
import { kapecut } from '../bridge'
import { connect } from '../connect/connect-ui'
import { aiControl } from '../connect/pick-ui'
import { $, errorText } from '../dom'
import { runCommand } from '../menus/commands'
import { skillsControl } from '../skills/skills-ui'
import { WHOLE, type About } from './about'
import type { Ask } from './film'

// The box under the Stage (#118): the user asks for a change of the film in plain words, while it is made or later. Main keeps what is asked,
// so nothing is lost by a reload or a crash; here are only the words not sent yet.

const DRAFT = 'ask-draft'
const STATE = { waiting: 'Waits for its turn.', working: 'Being made now.', done: '' }

/** working: a run is at work. name: of the AI in use, for what it said. */
export function wireAsk(o: { working: () => boolean; changed: () => void }) {
  const [bar, log, list, past, says] = ['ask-bar', 'ask-log', 'ask-list', 'ask-past', 'ask-says'].map($)
  const text = $('ask-text') as HTMLTextAreaElement
  const send = $('ask-send') as HTMLButtonElement
  const [chip, ideas] = ['ask-about', 'ask-ideas'].map($)
  ideas.before(aiControl({ says: (text) => ((says.className = text ? 'noted' : ''), (says.textContent = text)), last: { label: 'Connect my AI program', title: $('connect-warning').textContent!, press: () => runCommand('connect') } }), skillsControl(true))
  let asks: Ask[] = []
  let on: () => { scene: string; sceneTime: number } | undefined = () => undefined
  let about = WHOLE
  let sending = false

  const shut = (back = false) => {
    if (log.hidden) return
    log.hidden = true
    past.setAttribute('aria-expanded', 'false')
    if (back) past.focus()
  }
  const drawList = () => {
    past.hidden = !asks.length
    past.textContent = `${asks.length} asked`
    if (!asks.length) shut()
    list.replaceChildren(
      ...asks.map((ask) => {
        const li = document.createElement('li')
        const said = document.createElement('p')
        said.append(ask.state === 'done' ? (ask.answer ?? 'Done.') : STATE[ask.state])
        li.append(Object.assign(document.createElement('b'), { textContent: ask.text }), said)
        li.dataset.state = ask.state
        if (ask.state === 'waiting') {
          const back = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: 'Take back' })
          back.addEventListener('click', () => (log.focus(), void kapecut.agent.dropAsk(ask.id).catch((e) => (says.textContent = `${errorText(e)}.`))))
          li.append(back)
        }
        return li
      }),
    )
  }
  const ready = () => (send.disabled = sending || !text.value.trim())
  const draft = () => (sessionStorage.setItem(DRAFT, text.value), ready())
  text.value = sessionStorage.getItem(DRAFT) ?? '' // the page loads anew when the first Scene comes in
  ready()

  const drawAbout = (next: About) => {
    about = next
    chip.querySelector('span')!.textContent = next.label
    ;(chip as HTMLButtonElement).disabled = !!next.whole
    chip.setAttribute('aria-label', next.whole ? 'Asks about the whole film' : `Asks about: ${next.label}. Ask about the whole film instead`)
    ideas.replaceChildren(
      ...next.ideas.map((idea) => {
        const button = Object.assign(document.createElement('button'), { type: 'button', textContent: idea })
        button.addEventListener('click', () => void ask(idea, true))
        return button
      }),
    )
  }

  chip.addEventListener('click', () => (drawAbout(WHOLE), text.focus()))
  drawAbout(WHOLE)

  /** given: the words of a button (#122); else those in the box. here: they are about what is picked or on the Stage, as typed ones are. True once it is kept. */
  const ask = async (given?: string, here = !given) => {
    const words = given ?? text.value.trim()
    if (!words || sending) return false
    const at = here ? on() : undefined
    sending = true
    ready()
    says.textContent = ''
    try {
      const agent: AgentName | null = await connect()
      if (!agent) return false
      const when = await kapecut.agent.ask(agent, words, at?.scene, at?.sceneTime, here ? about.picked : undefined)
      if (!given && text.value.trim() === words) text.value = ''
      draft()
      says.className = when === 'waits' ? 'noted' : ''
      says.textContent = when === 'waits' ? 'Noted. It comes next, after what is being made now.' : ''
      return true
    } catch (e) {
      says.className = ''
      says.textContent = `${errorText(e)}.`
      return false
    } finally {
      sending = false
      ready()
    }
  }
  text.addEventListener('input', () => ((says.textContent = ''), draft()))
  text.addEventListener('keydown', (e) => {
    e.stopPropagation() // no key here is the editor's
    if (e.key === 'Escape') text.blur()
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
    e.preventDefault()
    void ask()
  })
  bar.addEventListener('submit', (e) => (e.preventDefault(), void ask()))
  past.addEventListener('click', () => {
    if (!log.hidden) return shut()
    log.hidden = false
    past.setAttribute('aria-expanded', 'true')
    log.focus()
    log.scrollTop = log.scrollHeight // the newest
  })
  log.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') shut(true)
  })
  document.addEventListener('pointerdown', (e) => !log.contains(e.target as Node) && !past.contains(e.target as Node) && shut(), true)
  kapecut.agent.onAsks((all) => {
    asks = all
    if (!asks.some((a) => a.state === 'waiting') && says.textContent?.startsWith('Noted')) says.textContent = ''
    drawList()
    o.changed()
  })

  return {
    ask,
    show: (yes: boolean) => void (bar.hidden = !yes),
    /** What the AI said to the last one that is done. */
    answer: () => [...asks].reverse().find((a) => a.state === 'done')?.answer,
    /** The one being made. */
    now: () => asks.find((a) => a.state === 'working')?.text,
    /** Words are being written. */
    writing: () => !!text.value.trim(),
    /** What is on the Stage, which "this" means. */
    where: (at: typeof on) => void (on = at),
    /** Something else is picked, and the next ask is about it. */
    about: drawAbout,
  }
}
