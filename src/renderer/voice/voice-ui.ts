import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { icon } from '../icons'
import { usesSays, type Account, type Voice } from './voice'

// Who speaks the film (ADR 0030): one window, for a new film and for one that is there. It only picks: no character of the account is used here.

const KIND = {
  none: ['No voice', 'The film stays without one.'],
  me: ['My recording', 'Record yourself with any app, then add the file here. The film follows what you say.'],
} as const
const OWN = 'Only your own voice, or one you have permission for.'

let settle: ((voice: Voice | null) => void) | undefined
let heard: HTMLAudioElement | undefined // the sample that plays
let playing: HTMLButtonElement | undefined

const dialog = () => $('voice') as HTMLDialogElement
const face = (button: HTMLButtonElement, name: string, on: boolean) => {
  button.innerHTML = icon(on ? 'pause' : 'play')
  button.setAttribute('aria-label', on ? `Stop ${name}` : `Hear ${name}`)
}
const hush = () => {
  heard?.pause()
  if (heard) URL.revokeObjectURL(heard.src)
  if (playing) face(playing, playing.dataset.name!, false)
  heard = playing = undefined
}
async function hear(button: HTMLButtonElement, id: string) {
  const again = playing === button
  hush()
  if (again) return
  playing = button
  face(button, button.dataset.name!, true)
  $('voice-status').textContent = ''
  try {
    const data = await kapecut.voice.sample(id)
    if (playing !== button) return // another one meanwhile
    heard = new Audio(URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'audio/mpeg' })))
    heard.onended = hush
    await heard.play()
  } catch (e) {
    if (playing !== button) return
    hush()
    $('voice-status').textContent = errorText(e)
  }
}

const same = (a: Voice | null, b: Voice) => a?.by === b.by && (b.by !== 'elevenlabs' || (a as typeof b).id === b.id)
function rowOf(voice: Voice, name: string, says: string, on: boolean) {
  const row = document.createElement('li')
  const label = document.createElement('label')
  const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'voice', checked: on })
  label.append(radio, Object.assign(document.createElement('b'), { textContent: name }), Object.assign(document.createElement('span'), { textContent: says }))
  row.append(label)
  if (voice.by === 'elevenlabs') {
    const play = Object.assign(document.createElement('button'), { type: 'button' })
    play.dataset.name = name
    face(play, name, false)
    play.addEventListener('click', () => void hear(play, voice.id))
    row.append(play)
  }
  return { row, radio, voice }
}

/** made: the film is there already, so only a voice that can speak it is offered. Resolves to what was picked and kept, null for not now. */
export async function pickVoice(made: boolean): Promise<Voice | null> {
  if (dialog().open) return null
  const [list, status, uses, use, key, own] = ['voice-list', 'voice-status', 'voice-uses', 'voice-use', 'voice-key', 'voice-own'].map($) as [HTMLElement, HTMLElement, HTMLElement, HTMLButtonElement, HTMLButtonElement, HTMLButtonElement]
  let rows: ReturnType<typeof rowOf>[] = []
  let kept: Voice | null = null // what stands picked in the window
  $('voice-title').textContent = made ? 'Which voice speaks this film?' : 'Who speaks in your film?'
  use.textContent = made ? 'Speak the film with it' : 'Use this'
  const ready = () => (use.disabled = !rows.some((r) => r.radio.checked))
  const draw = (account?: Account) => {
    hush()
    const speakers = account?.kind === 'ready' ? account.speakers : []
    rows = [
      ...(made ? [] : (['none', 'me'] as const).map((by) => rowOf({ by }, KIND[by][0], KIND[by][1], same(kept, { by }) || (!kept && by === 'none')))),
      ...speakers.map((s) => rowOf({ by: 'elevenlabs', id: s.id, name: s.name }, s.name, [s.own && 'Your own voice', s.says].filter(Boolean).join(', '), same(kept, { by: 'elevenlabs', id: s.id, name: s.name }))),
    ]
    list.replaceChildren(...rows.map((r) => r.row))
    status.textContent = !account ? 'Asking ElevenLabs for your voices.' : account.kind === 'problem' ? account.says : ''
    const none = account?.kind === 'none'
    $('voice-more').hidden = !none
    uses.textContent = account?.kind === 'ready' ? usesSays(account.left) : ''
    key.hidden = !account
    key.textContent = none ? 'Connect ElevenLabs' : 'Change the key'
    key.className = none ? 'connect' : ''
    own.hidden = $('voice-own-says').hidden = account?.kind !== 'ready'
    ready()
    rows.find((r) => r.radio.checked)?.row.scrollIntoView({ block: 'nearest' })
  }
  $('voice-own-says').textContent = OWN
  const look = async () => {
    draw()
    try {
      const now = await kapecut.voice.look()
      kept ??= now.picked
      draw(now.account)
    } catch (e) {
      draw({ kind: 'problem', says: `${errorText(e)}.`, key: false })
    }
  }
  list.onchange = () => ((kept = rows.find((r) => r.radio.checked)?.voice ?? null), ready())
  own.onclick = () => void kapecut.voice.page()
  key.onclick = async () => {
    key.disabled = true
    await kapecut.voice.key().catch((e) => (status.textContent = `${errorText(e)}.`))
    key.disabled = false
    await look()
  }
  use.onclick = async () => {
    const picked = rows.find((r) => r.radio.checked)?.voice
    if (!picked) return
    use.disabled = true
    try {
      await kapecut.voice.pick(picked)
      settle?.(picked)
      dialog().close()
    } catch (e) {
      status.textContent = `${errorText(e)}.`
      ready()
    }
  }
  $('voice-later').onclick = () => dialog().close()
  dialog().onclose = () => (hush(), settle?.(null))
  dialog().showModal()
  void look()
  return new Promise<Voice | null>((done) => (settle = done)).finally(() => (settle = undefined))
}
