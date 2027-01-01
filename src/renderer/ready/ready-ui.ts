import type { Ready } from '../../main/getting-ready'
import { kapecut } from '../bridge'
import { ais, lookAis, onAis } from '../connect/ais'
import { connect } from '../connect/connect-ui'
import { pickSays } from '../connect/words'
import { $, errorText, toast } from '../dom'
import { icon, type IconState } from '../icons'
import { isStuck, rowsOf, type Row } from './words'

// The window that gets KapeCut ready (ADR 0044): what is here, what still comes, and whether it works on this computer.

const MARKS: Record<Row['is'], [icon: IconState, label: string]> = { ok: ['checkmark-circle', 'OK'], now: ['arrow-sync', 'Working'], wait: ['subtract', 'Next'], no: ['dismiss-circle', 'Problem'], opt: ['add', 'Optional'] }

/**
 * It opens by itself on the first start, and when something does not work, but never over a film. alone: resolves to whether no film is open.
 * lets: whether a film may be begun; if not, the window opens and says why. shut: once it is closed, or will not open by itself.
 */
export function wireReady(alone: Promise<boolean>) {
  const box = $('ready') as HTMLDialogElement
  const [title, about, list, status] = ['ready-title', 'ready-about', 'ready-list', 'ready-status'].map($)
  const [go, copy, pass] = ['ready-go', 'ready-copy', 'ready-pass'].map($) as HTMLButtonElement[]
  let now: Ready | null = null
  let told = false // closed by the user: it opens by itself again only for trouble they have not seen
  let free = false
  const rows = new Map<Row['id'], HTMLLIElement>()
  let shutNow = () => {}
  const shut = new Promise<void>((done) => (shutNow = done))

  const ai = () => {
    const { name, not, act } = pickSays(ais())
    return act === 'Change' && !not ? name : null
  }
  const rowOf = (id: Row['id']) => {
    const li = document.createElement('li')
    li.dataset.step = id
    li.innerHTML = '<span class="eyebrow state"></span><b></b><p></p><progress max="1" aria-label="Downloading the video tools" hidden></progress>'
    if (id === 'ai') {
      const button = Object.assign(document.createElement('button'), { textContent: 'Connect' })
      button.addEventListener('click', () => void connect())
      li.append(button)
    }
    list.append(li)
    rows.set(id, li)
    return li
  }
  const text = (el: Element, says: string) => el.textContent === says || (el.textContent = says) // read out once per change
  const draw = () => {
    if (!now) return
    for (const r of rowsOf(now, ai())) {
      const li = rows.get(r.id) ?? rowOf(r.id)
      if (li.className !== r.is) (li.className = r.is), (li.querySelector('.state')!.innerHTML = icon(MARKS[r.is][0]) + MARKS[r.is][1])
      text(li.querySelector('b')!, r.name)
      text(li.querySelector('p')!, r.says)
      const bar = li.querySelector('progress')!
      bar.hidden = r.done === undefined
      bar.value = r.done ?? 0
      const button = li.querySelector('button')
      if (button) button.hidden = r.is === 'ok'
    }
    const stuck = isStuck(now)
    title.innerHTML = now.done ? 'KapeCut is <b>ready.</b>' : 'Getting KapeCut <b>ready.</b>'
    text(about, now.done ? 'All it needs is here, and it works on this computer.' : stuck ? 'Something did not work. Try again. If it stays, copy the details and send them to us.' : 'This happens once. You can look around meanwhile.')
    text(go, now.done ? 'Start' : stuck ? 'Try again' : 'Look around')
    go.classList.toggle('primary', now.done || stuck)
    copy.hidden = pass.hidden = !stuck || now.done
  }
  const open = () => {
    draw()
    if (!box.open) box.showModal(), go.focus()
    void lookAis().catch(() => {}) // asks each AI who is signed in, so only once the window is there
  }
  /** Not over the Setup window, which says something else first. */
  const openByItself = () => {
    const setup = $('setup')
    if (setup.hidden) return open()
    const watch = new MutationObserver(() => setup.hidden && (watch.disconnect(), open()))
    watch.observe(setup, { attributes: true, attributeFilter: ['hidden'] })
  }
  const hear = (next: Ready) => {
    const was = now
    now = next
    draw()
    if (!free || now.passed || box.open) return
    if ((isStuck(now) && !(was && isStuck(was))) || (now.first && !now.done && !told)) openByItself()
  }

  onAis(draw)
  box.addEventListener('close', () => ((told = true), (status.textContent = ''), shutNow()))
  // Keys in it are not the transport's or the Notes'.
  box.addEventListener('keydown', (e) => box.open && e.stopPropagation())
  const say = (e: unknown) => void (status.textContent = errorText(e))
  go.addEventListener('click', () => (now && !now.done && isStuck(now) ? void kapecut.ready.again().catch(say) : box.close()))
  copy.addEventListener('click', () => void kapecut.ready.copy().then(() => toast('Details copied'), say))
  pass.addEventListener('click', () => void kapecut.ready.pass().then(() => box.close(), say))

  let heard = false
  kapecut.ready.onNews((next) => ((heard = true), hear(next)))
  void Promise.all([kapecut.ready.state(), alone]).then(([state, none]) => {
    if (!state) return shutNow()
    free = none
    if (!heard) now = state
    const at = now!
    if (none && !at.passed && (isStuck(at) || (at.first && !at.done))) openByItself()
    else shutNow()
  }).catch((e) => (console.error('[kapecut] Whether KapeCut is ready could not be read:', e), shutNow()))

  return {
    lets: () => !now || now.done || now.passed || (open(), false),
    /** From Settings: all of it again. */
    again: () => (open(), void kapecut.ready.again().catch(say)),
    shut,
  }
}
