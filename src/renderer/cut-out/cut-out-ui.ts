import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { dialogSays, inDialog, lineSays, type CutAsk, type CutOut, type CutState } from './cut-out'

/**
 * "Cut out the speaker" on the page (ADR 0033): a dialog up to the still and its Go on, then a line under the header while main works. place: puts what is done
 * into the film, or throws why not. ground: the colour that will be behind the speaker.
 */
export function wireCutOut(o: { place(ask: CutAsk, cut: CutOut): Promise<void>; ground(page: string): string; say(text: string): void }) {
  const dialog = $('cut-out') as HTMLDialogElement
  const [still, text, bar, detail, cancel, go] = [$('cut-out-still') as HTMLImageElement, $('cut-out-text'), $('cut-out-bar') as HTMLProgressElement, $('cut-out-detail'), $('cut-out-cancel'), $('cut-out-go')]
  const [line, lineText, lineBar, first, second] = [$('cut-out-line'), $('cut-out-line-text'), $('cut-out-line-bar') as HTMLProgressElement, $('cut-out-line-do'), $('cut-out-line-other')]
  let now: CutState = { kind: 'none' }
  let shown = '' // the address of the still
  let placing = false
  const run = (what: 'go' | 'stop') => void kapecut.cutOut[what]().catch((e) => o.say(errorText(e)))
  const put = (el: HTMLElement, says: string) => el.textContent !== says && (el.textContent = says) // read out once per change

  const picture = (state: CutState) => {
    if (shown) URL.revokeObjectURL(shown)
    shown = state.kind === 'asks' ? URL.createObjectURL(new Blob([new Uint8Array(state.still)], { type: 'image/png' })) : ''
    still.hidden = !shown
    if (state.kind !== 'asks') return still.removeAttribute('src')
    still.src = shown
    still.style.background = o.ground(state.ask.page)
  }
  const draw = (state: CutState) => {
    const before = now
    now = state
    const open = inDialog(state)
    if (open) {
      const says = dialogSays(state)
      put(text, says.text)
      put(detail, says.detail ?? '')
      bar.hidden = says.done === undefined
      bar.value = says.done ?? 0
      go.hidden = !says.go
      put(go, says.go ?? '')
      put(cancel, state.kind === 'nobody' ? 'OK' : 'Cancel')
      if (state.kind !== before.kind) picture(state)
      if (!dialog.open) dialog.showModal()
      if (state.kind === 'asks' && before.kind !== 'asks') go.focus()
    } else if (dialog.open) (picture(state), dialog.close())
    const says = lineSays(state)
    line.hidden = !says
    put(lineText, says?.text ?? '')
    lineBar.hidden = says?.done === undefined
    lineBar.value = says?.done ?? 0
    for (const [i, el] of [first, second].entries()) {
      const does = says?.buttons[i]
      el.hidden = !does
      put(el, does?.says ?? '')
      el.onclick = does ? () => run(does.does) : null
    }
    if (state.kind === 'done' && !state.placed && !placing) {
      placing = true
      const { ask, cut } = state
      o.place(ask, cut)
        .then(() => kapecut.cutOut.placed(), (e) => (o.say(`${errorText(e)}. Then press Cut out the speaker again: it is ready`), kapecut.cutOut.stop()))
        .finally(() => (placing = false))
    }
  }
  go.addEventListener('click', () => run('go'))
  cancel.addEventListener('click', () => run('stop'))
  dialog.addEventListener('cancel', (e) => (e.preventDefault(), run('stop'))) // Escape: main says when it is over, and that closes it
  let told = false
  kapecut.cutOut.onNews((state) => ((told = true), draw(state)))
  void kapecut.cutOut.state().then((state) => told || draw(state))
  return { start: (ask: CutAsk) => void kapecut.cutOut.start(ask).catch((e) => o.say(errorText(e))) }
}
