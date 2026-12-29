import type { ToolsState } from '../../main/video-tools'
import { kapecut } from '../bridge'
import { $ } from '../dom'
import { barSays, waitSays } from './words'

// The video tools on the page (#121): a line under the header while they are fetched, or with one button when that did not work. What needs
// them waits in main and goes on by itself.

let now: ToolsState = { kind: 'ready' }
const heard = new Set<() => void>()
/** Called on every change. */
export const onTools = (cb: () => void) => void heard.add(cb)
/** What a step that needs them says while it waits, '' when they are there. */
export const toolsWait = () => waitSays(now)
/** Resolves once they are there. say: what to show meanwhile, on every change, and '' at the end. signal: gives up, and rejects. */
export function waitTools(say: (text: string) => void, signal?: AbortSignal) {
  if (!toolsWait()) return Promise.resolve()
  return new Promise<void>((done, fail) => {
    const look = () => {
      say(toolsWait())
      if (!toolsWait()) heard.delete(look), done()
    }
    heard.add(look)
    signal?.addEventListener('abort', () => (heard.delete(look), fail(signal.reason)), { once: true })
    look()
    void kapecut.videoTools.begin()
  })
}

export function wireVideoTools() {
  const [box, text, bar, button] = [$('video-tools'), $('video-tools-text'), $('video-tools-bar') as HTMLProgressElement, $('video-tools-do')]
  const begin = () => void kapecut.videoTools.begin()
  const draw = (state: ToolsState) => {
    now = state
    const says = barSays(state)
    box.hidden = !says
    bar.hidden = state.kind !== 'getting'
    if (state.kind === 'getting') bar.value = state.done
    if (says && text.textContent !== says.text) (text.textContent = says.text), (button.textContent = says.button) // read out once per change
    if (says) button.onclick = says.does === 'stop' ? () => void kapecut.videoTools.stop() : begin
    heard.forEach((cb) => cb())
  }
  let told = false
  kapecut.videoTools.onNews((state) => ((told = true), draw(state)))
  void kapecut.videoTools.state().then((state) => told || draw(state))
  window.addEventListener('online', () => now.kind === 'problem' && now.why === 'offline' && begin())
}
