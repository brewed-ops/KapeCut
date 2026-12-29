import type { End } from '../../main/agents'
import { kapecut } from '../bridge'
import { connect, type Ask } from '../connect/connect-ui'
import { $, errorText } from '../dom'
import { waitTools } from '../video-tools/video-tools-ui'
import { heard, lastedSays, runSays, type Next, type RunView } from './run-view'
import { setRunning } from './status-ui'

export const LABEL: Record<Next, string> = { 'go-on': 'Go on', 'sign-in': 'Sign in', another: 'Use another AI' }
/** What connect() has to ask before the user goes on after a Run that ended so. */
export const asked = (next: Next, agent: RunView['agent'], end: End): Ask | undefined => {
  if (next === 'sign-in') return { after: { agent, why: 'needs-sign-in' } }
  if (next === 'another') return end.kind === 'failed' ? { after: { agent, why: 'wrong-plan' } } : { change: true }
}

export type RunOf = ReturnType<typeof wireRun>

/**
 * The one Start (#119), for a film from scratch and one that follows a video: the user's AI is made ready when it is not (connect),
 * then main runs it on the open Project with the film prompt (ADR 0016). While it works the header has Stop in Export's place, and
 * a line under the Stage says what it did last and how a Run ended. A page that reloads hears the Run again, so all of it
 * comes back. prompt: read at each start. film: whether there is a Scene to see.
 */
export function wireRun(o: { prompt: () => string; film: () => boolean }) {
  const [bar, text, did, buttons, stop, shut] = ['run-bar', 'run-text', 'run-did', 'run-next', 'run-stop', 'run-shut'].map($)
  let view: RunView | null = null
  let wrong = '' // why it could not start
  const seen = (run: number) => `run-seen:${run}` // the user closed the line about it
  const working = () => !!view && !view.end

  const draw = () => {
    bar.hidden = !view || (!!view.end && !wrong && !!sessionStorage.getItem(seen(view.run)))
    bar.classList.toggle('on', !bar.hidden)
    stop.hidden = !working()
    document.body.toggleAttribute('data-running', working())
    setRunning(working())
    if (!view) return
    const says = runSays(view, o.film())
    const line = wrong || says.text
    if (text.textContent !== line) text.textContent = line // read out once per change
    did.textContent = view.end ? '' : [view.did, lastedSays(Date.now() - view.from)].filter(Boolean).join(' · ')
    shut.hidden = !view.end || !o.film()
    const key = `${view.run} ${says.next}`
    if (buttons.dataset.key === key) return
    buttons.dataset.key = key
    buttons.replaceChildren(
      ...says.next.map((next, i) => {
        const button = Object.assign(document.createElement('button'), { textContent: LABEL[next], className: i ? 'quiet' : 'primary' })
        const { agent, end } = view!
        button.addEventListener('click', () => void again(button, asked(next, agent, end!)))
        return button
      }),
    )
  }
  let changed = () => {}
  const again = async (button: HTMLButtonElement, ask?: Ask) => {
    button.disabled = true
    if ((await kapecut.footage.list().catch(() => [])).length) await waitTools((text) => ((wrong = text), draw())) // the AI looks into the clips with them
    await start(ask).catch((e) => ((wrong = `${errorText(e)}.`), draw()))
    button.disabled = false
  }
  /** Resolves to true once the AI is at work, to false when the user said not now. Throws a sentence for the user. */
  const start = async (ask?: Ask) => {
    wrong = ''
    const agent = await connect(ask)
    if (!agent) return false
    await kapecut.agent.start(agent, o.prompt())
    return true
  }

  stop.addEventListener('click', async () => {
    ;(stop as HTMLButtonElement).disabled = true
    await kapecut.agent.stop().catch((e) => console.error('[kapecut] The run could not be stopped:', e))
    ;(stop as HTMLButtonElement).disabled = false
  })
  shut.addEventListener('click', () => (view && sessionStorage.setItem(seen(view.run), '1'), draw()))
  setInterval(() => working() && draw(), 10_000) // the minutes
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  setInterval(() => bar.toggleAttribute('data-beat', working() && !calm.matches && !bar.hasAttribute('data-beat')), 900) // alive, also through a long wait
  /** Resolves once a Run from before this page was heard. */
  const ready = kapecut.agent.onNews((news) => {
    if (view?.run !== news.run) wrong = ''
    view = heard(view, news)
    draw()
    changed()
  })
  return { start, working, ready, view: () => view, /** Called on all news, one listener. */ onChange: (cb: () => void) => void (changed = cb) }
}
