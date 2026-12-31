import type { End, Spent } from '../../main/agents'
import { kapecut } from '../bridge'
import { otherAccounts } from '../connect/accounts-ui'
import { ais, onAis, setAtWork } from '../connect/ais'
import { another, connect, type Ask } from '../connect/connect-ui'
import { nameOf, otherReady } from '../connect/words'
import { $, errorText } from '../dom'
import { waitTools } from '../video-tools/video-tools-ui'
import { wireAsk } from './ask-ui'
import type { Left } from './film'
import { onOurs } from './ours'
import { faultsSay, heard, lastedSays, leftSays, mendAsk, runSays, undone, type Next, type RunView } from './run-view'
import { setRunning } from './status-ui'
import { tellings } from './telling-ui'

const LABEL: Record<Next, string> = { 'by-hand': 'Go on by hand', 'go-on': 'Go on', 'sign-in': 'Sign in', update: 'Get the new one', another: 'Use another AI', mend: 'Put it right' }
/** The other AI by its name, when it is signed in. */
export const labelOf = (next: Next, agent: RunView['agent'], spent?: Spent[]) => {
  const other = next === 'another' && otherReady(ais(), agent, spent)
  return other ? `Use ${nameOf(other)}` : next === 'sign-in' && agent === 'key' ? 'Put in a key' : LABEL[next]
}
/** What connect() has to ask before the user goes on after a Run that ended so. */
export const asked = (next: Next, agent: RunView['agent'], end: End, spent?: Spent[]): Ask | undefined => {
  if (next === 'sign-in') return { after: { agent, why: 'needs-sign-in' } }
  if (next === 'update') return { after: { agent, why: 'old' } }
  if (next === 'another') return end.kind === 'failed' && end.reason === 'wrong-plan' ? another(agent).to ? another(agent) : { after: { agent, why: 'wrong-plan' } } : another(agent, spent)
}

export type RunOf = ReturnType<typeof wireRun>

/**
 * The one Start (#119), for a film from scratch and one that follows a video: the user's AI is made ready when it is not (connect),
 * then main runs it on the open Project with the film prompt (ADR 0016). While it works the header has Stop in Export's place, and
 * a line under the Stage says what it does (telling-ui.ts) and how a Run ended. A page that reloads hears the Run again, so all of it
 * comes back. prompt: read at each start. film: whether there is a Scene to see. Once there is a film, a change can be asked for at any time.
 */
export function wireRun(o: { prompt: () => Promise<string>; film: () => boolean; broken: () => boolean }) {
  const [bar, text, did, faults, buttons, stop, shut] = ['run-bar', 'run-text', 'run-did', 'run-faults', 'run-next', 'run-stop', 'run-shut'].map($)
  let view: RunView | null = null
  let wrong = '' // why it could not start
  const seen = (run: number) => `run-seen:${run}` // the user closed the line about it
  const closed = () => !!view && !!sessionStorage.getItem(seen(view.run))
  const working = () => !!view && !view.end
  let left: Left = null // what was not done when KapeCut closed
  let progress: () => string = () => ''
  const asking = wireAsk({ working, changed: () => draw() })

  /** leaves: closing it also says that the film stays as it is. */
  const nameShut = (leaves: boolean) => {
    shut.title = leaves ? 'Close, and leave the film as it is' : 'Close'
    shut.setAttribute('aria-label', leaves ? shut.title : 'Close this message')
  }
  const drawDid = () => {
    if (!view) return
    const [line, all] = [tellings.line(), lastedSays(Date.now() - view.from)]
    const says = view.end ? (view.end.about === 'film' && view.end.said) || '' : [line, view.doing === 'ask' ? asking.now() : view.doing || /clip \d/i.test(line) ? '' : progress(), all && `${all} in all`].filter(Boolean).join(' · ')
    if (did.textContent !== says) did.textContent = says
  }
  const draw = () => {
    asking.show(working() || o.film())
    if (!view) return drawLeft()
    bar.hidden = !!view.end && !wrong && (closed() || (view.end.kind === 'done' && view.end.about !== 'ask' && o.broken())) // no "ready" under a film that does not open
    bar.classList.toggle('on', !bar.hidden)
    stop.hidden = !working()
    document.body.toggleAttribute('data-running', working())
    setRunning(working())
    setAtWork('run', working() ? view.agent : null)
    const spent = view.end?.spent
    const other = !!otherReady(ais(), view.agent, spent)
    const says = runSays(view, o.film(), asking.answer(), other)
    const line = wrong || says.text
    if (text.textContent !== line) text.textContent = line // read out once per change
    drawDid()
    faults.textContent = view.end?.kind === 'done' && o.film() ? faultsSay(view.end.faults) : ''
    shut.hidden = !view.end || !o.film()
    nameShut(undone(view.end))
    settle()
    const accounts = otherAccounts(spent)
    const next = says.next.filter((n) => n !== 'another' || !accounts.length)
    const key = `${view.run} ${next} ${other} ${accounts.map((a) => a.label)}`
    if (buttons.dataset.key === key) return
    buttons.dataset.key = key
    buttons.replaceChildren(
      ...accounts.map(({ label, press }, i) => {
        const button = Object.assign(document.createElement('button'), { textContent: label, className: i ? 'quiet' : 'primary' })
        button.addEventListener('click', () => void again(button, press))
        return button
      }),
      ...next.map((next, i) => {
        const button = Object.assign(document.createElement('button'), { textContent: labelOf(next, view!.agent, spent), className: i || accounts.length ? 'quiet' : 'primary' })
        const { agent, end } = view!
        button.addEventListener('click', () => void (next === 'by-hand' ? goByHand() : next === 'mend' ? askFor(mendAsk(end!.faults!)) : again(button, asked(next, agent, end!, spent))))
        return button
      }),
    )
  }
  /** KapeCut opened on a film that is not done: one button goes on where it stopped. */
  const drawLeft = () => {
    bar.hidden = !left && !wrong
    bar.classList.toggle('on', !bar.hidden)
    if (bar.hidden) return
    text.textContent = wrong || leftSays(left!)
    did.textContent = faults.textContent = ''
    shut.hidden = !o.film()
    nameShut(!!left)
    settle()
    if (buttons.dataset.key === 'left') return
    buttons.dataset.key = 'left'
    const button = Object.assign(document.createElement('button'), { textContent: LABEL['go-on'], className: 'primary' })
    button.addEventListener('click', () => void again(button))
    const hand = Object.assign(document.createElement('button'), { textContent: LABEL['by-hand'], className: 'quiet' })
    hand.addEventListener('click', () => void goByHand())
    buttons.replaceChildren(button, hand)
  }
  // What the AI said has two lines under the picture, so the picture keeps its size (run.css). More of it on a click.
  const [box, all] = [$('run-says'), $('run-all')]
  const fit = () => {
    const open = box.classList.contains('open')
    all.hidden = true
    all.hidden = !open && box.scrollHeight <= box.clientHeight + 1
    all.textContent = open ? 'Show less' : 'Read all'
    all.setAttribute('aria-expanded', String(open))
  }
  all.addEventListener('click', () => (box.classList.toggle('open'), (box.scrollTop = 0), fit(), all.focus()))
  new ResizeObserver(fit).observe(box)
  let said = ''
  const settle = () => {
    const now = [view?.run, text.textContent, faults.textContent, view?.end && did.textContent].join('\n')
    if (now !== said) (said = now), box.classList.remove('open')
    bar.classList.toggle('steady', !!view && !wrong && (!view.end || view.end.kind === 'done'))
    bar.classList.toggle('answer', view?.end?.kind === 'done' && view.end.about === 'ask' && !wrong)
    fit()
  }
  let changed = () => {}
  const askFor = async (request: string) => {
    const kept = await asking.ask(request)
    const why = $('ask-says')
    if (!kept && why.textContent && !why.checkVisibility()) (wrong = why.textContent), draw() // no film to see, so no box either
    return kept
  }
  const again = async (button: HTMLButtonElement, ask?: Ask | (() => Promise<Ask>)) => {
    button.disabled = true
    if ((await kapecut.footage.list().catch(() => [])).length) await waitTools((text) => ((wrong = text), draw())) // the AI looks into the clips with them
    await (async () => start(typeof ask === 'function' ? await ask() : ask))().catch((e) => ((wrong = `${errorText(e)}.`), draw()))
    button.disabled = false
  }
  /** Resolves to true once the AI is at work, to false when the user said not now. Throws a sentence for the user. */
  const start = async (ask?: Ask) => {
    wrong = ''
    const agent = await connect(ask)
    if (!agent) return false
    await kapecut.agent.start(agent, await o.prompt())
    return true
  }

  stop.addEventListener('click', async () => {
    ;(stop as HTMLButtonElement).disabled = true
    await kapecut.agent.stop().catch((e) => console.error('[kapecut] The run could not be stopped:', e))
    ;(stop as HTMLButtonElement).disabled = false
  })
  onOurs(draw)
  onAis(() => view?.end && draw()) // the other one may be signed in by now
  let handed = () => {}
  const close = async () => {
    wrong = ''
    try {
      if (view ? undone(view.end) : left) await kapecut.agent.leave()
      if (view) sessionStorage.setItem(seen(view.run), '1')
      left = null
    } catch (e) {
      wrong = `${errorText(e)}.`
    }
    draw()
    changed() // nothing is still to come
  }
  shut.addEventListener('click', close)
  /** Without an AI from here on (ADR 0031): what was not done stays undone, and nothing asks for it. */
  const goByHand = async () => {
    await close()
    if (!wrong) handed()
  }
  tellings.onChange((beat) => {
    if (!working()) return
    drawDid()
    if (beat) bar.toggleAttribute('data-beat') // only when something was heard
  })
  /** Resolves once a Run from before this page was heard. */
  const ready = kapecut.agent.onNews((news) => {
    if (view?.run !== news.run) wrong = ''
    if (['types', 'thinks', 'thought', 'readies', 'waits', 'alive'].includes(news.kind)) return // for telling-ui.ts and the Crew
    view = heard(view, news)
    draw()
    changed()
  }).then(async () => {
    if (!view) left = await kapecut.agent.left()
    draw()
  })
  return {
    /** Asks for a change in the words of a button. False: not now, or the line says why not. */
    ask: askFor,
    start, working, ready, view: () => view,
    /** The film is not all there yet: it is being made, or that was cut short. */
    making: () => (view ? (view.end ? view.end.kind !== 'done' && view.end.about !== 'ask' && !closed() : !view.doing) : left === 'film'),
    /** How far the film is, beside what was done last. */
    progress: (says: typeof progress) => ((progress = says), draw()),
    writing: asking.writing, where: asking.where, about: asking.about, /** Called on all news, one listener. */ onChange: (cb: () => void) => void (changed = cb),
    /** The user goes on without an AI. */
    onByHand: (cb: () => void) => void (handed = cb),
  }
}
