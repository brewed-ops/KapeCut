import { kapecut } from '../bridge'
import { $ } from '../dom'
import { choiceSays, lineSays, type CaptionsNews } from './says'

// Captions on the page (#120): the line under the header while they get ready, shared with the video tools' place, and the words of the choice.

let now: CaptionsNews | undefined
const heard = new Set<() => void>()
/** Called on every change. */
export const onCaptions = (cb: () => void) => void heard.add(cb)
/** The words under the choice. clips: how many have a voice. */
export const choiceNow = (choice: { on: boolean; clips: number }) => (now ? choiceSays(now, choice) : '')

export function wireCaptions() {
  const [box, text, bar, button] = [$('captions-line'), $('captions-line-text'), $('captions-line-bar') as HTMLProgressElement, $('captions-line-do')]
  const draw = (news: CaptionsNews) => {
    now = news
    const says = lineSays(news)
    box.hidden = !says
    bar.hidden = says?.done === undefined
    bar.value = says?.done ?? 0
    button.hidden = !says?.button
    if (says && text.textContent !== says.text) text.textContent = says.text // read out once per change
    if (says?.button && button.textContent !== says.button) button.textContent = says.button
    button.onclick = says?.does ? () => void kapecut.captions[says.does!]() : null
    heard.forEach((cb) => cb())
  }
  let told = false
  kapecut.captions.onNews((news) => ((told = true), draw(news)))
  void kapecut.captions.state().then((news) => told || draw(news))
  window.addEventListener('online', () => now?.wanted && now.waits && now.tools.kind === 'problem' && now.tools.why === 'offline' && void kapecut.captions.begin())
}
