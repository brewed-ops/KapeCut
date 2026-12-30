import { kapecut } from '../bridge'
import { isSpoken } from '../footage/footage'
import { captionsNow, onCaptions } from './captions-ui'
import { yesSays } from './says'

/**
 * The question of captions (#120), asked once per Project and only when a clip or a sound file has a voice: two equal answers, none chosen. `el` stands where the
 * screen puts it, and the answer is changed there. main keeps it in the brief, and a Yes fetches what it needs at once.
 */
export function captionsQuestion(o: { wrong: (e: unknown) => void }) {
  const el = Object.assign(document.createElement('div'), { className: 'captions-ask', tabIndex: -1, hidden: true })
  const asks = 'Captions from what you say?'
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', asks)
  el.innerHTML = `<p aria-hidden="true">${asks}</p><div><button></button><button>No captions</button></div><small>KapeCut listens on this computer. Your AI gets the words as text.</small>`
  const [yes, no] = el.querySelectorAll('button')
  let answer: boolean | undefined
  let saving = 0
  let said: Promise<unknown> = Promise.resolve() // the last answer, once it is on the disk
  let settle: ((goOn: boolean) => void) | undefined

  const draw = () => {
    const news = captionsNow()
    const text = news ? yesSays(news) : 'Yes'
    if (yes.textContent !== text) yes.textContent = text
    yes.setAttribute('aria-pressed', String(answer === true))
    no.setAttribute('aria-pressed', String(answer === false))
  }
  const say = async (on: boolean) => {
    answer = on
    draw()
    saving++
    try {
      await (said = kapecut.brief.set({ captions: on }))
      settle?.(true)
    } catch (e) {
      answer = undefined
      draw()
      o.wrong(e)
    } finally {
      saving--
    }
  }
  yes.addEventListener('click', () => void say(true))
  no.addEventListener('click', () => void say(false))
  onCaptions(() => {
    const told = captionsNow()?.told
    if (told !== undefined && !saving) answer = told // Stop is a No
    draw()
  })

  return {
    el,
    /** voices: how many of the user's files have one. */
    show(voices: number) {
      el.hidden = !voices
      if (!voices) settle?.(true) // nothing to ask about any more
    },
    set: (told: boolean | undefined) => ((answer = told), draw()),
    /** Before the film goes on: asks in host when the question is still open. False: they went elsewhere. */
    async settled(host: HTMLElement, before: Element | null = null) {
      await said.catch(() => {})
      const [brief, clips, files] = await Promise.all([kapecut.brief.get(), kapecut.footage.list(), kapecut.footage.files()])
      if (brief?.captions !== undefined || ![...clips, ...files].some(isSpoken)) return true
      const [home, next] = [el.parentElement, el.nextSibling]
      host.insertBefore(el, before)
      el.hidden = false
      draw()
      el.focus()
      const goOn = await new Promise<boolean>((done) => (settle = done))
      settle = undefined
      if (home) home.insertBefore(el, next)
      else el.remove()
      return goOn
    },
    leave: () => settle?.(false),
  }
}
