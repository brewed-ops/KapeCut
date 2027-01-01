import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { icon } from '../icons'
import { projectUrl } from '../viewer/project'
import { MAX_ASK } from './film'
import { allOf, movePick, picksSay, REASONS, type Pick, type Picks, type Shown, type Still } from './picks'

const PAGE = `
  <div class="head"><h2 id="picks-title" tabindex="-1">The moments for your film</h2><p id="picks-long" role="status"></p></div>
  <div class="list" role="group" aria-label="The moments in order"></div>
  <form class="others"><label for="picks-ask">Something missing? Ask for it.</label><input id="picks-ask" maxlength="${MAX_ASK}" placeholder="More of the beach, less talking" autocomplete="off" /><button class="quiet" disabled>Ask</button></form>
  <div class="foot"><p id="picks-wait"></p><button class="primary">Make the film</button></div>`

/**
 * The moments the AI picked from many clips, before KapeCut cuts the film from them (#152, ADR 0045): a strip of pictures for each chapter. The user takes some out, moves or plays
 * them, asks for others, or presses on; when they do nothing the film is made by itself. main holds them (film/choosing.ts), so a page that loads again shows them as they were.
 */
export function wirePicks() {
  const screen = $('picks')
  screen.innerHTML = PAGE
  const [list, long, waits] = [screen.querySelector<HTMLElement>('.list')!, $('picks-long'), $('picks-wait')]
  const [form, ask, send, go] = [screen.querySelector<HTMLFormElement>('.others')!, $('picks-ask') as HTMLInputElement, screen.querySelector<HTMLButtonElement>('.others button')!, screen.querySelector<HTMLButtonElement>('.foot .primary')!]
  let shown: Shown | null = null
  let until: number | null = null // when the film is made by itself
  let wrong = ''

  // ---- one that is played: the clip without its sound, and its voice beside it

  let stop = () => {}
  const play = async (pick: Pick, pic: HTMLElement, button: HTMLButtonElement) => {
    stop()
    const video = Object.assign(document.createElement('video'), { src: projectUrl(pick.file), muted: true, currentTime: pick.from, disablePictureInPicture: true })
    const voice = !pick.silent && shown?.voices[pick.file]
    const sound = voice ? Object.assign(new Audio(projectUrl(voice)), { currentTime: pick.from }) : null
    const name = (on: boolean) => {
      button.innerHTML = icon(on ? 'pause' : 'play')
      button.setAttribute('aria-pressed', String(on))
    }
    stop = () => {
      stop = () => {}
      for (const el of [video, sound]) el?.pause(), el?.removeAttribute('src'), el?.load()
      video.remove()
      name(false)
    }
    const mine = stop
    name(true)
    pic.append(video)
    video.addEventListener('timeupdate', () => video.currentTime >= pick.to && stop === mine && stop())
    video.addEventListener('ended', () => stop === mine && stop())
    video.addEventListener('error', () => stop === mine && (stop(), (wrong = 'This one cannot be played here. It can still be in the film.'), drawFoot()))
    await Promise.all([video.play(), sound?.play()]).catch(() => {}) // stopped before it began
  }

  // ---- the strip

  const picture = (still: Still | undefined, pick: Pick) => {
    const pic = Object.assign(document.createElement('div'), { className: 'pic' })
    pic.classList.toggle('tall', !!still?.tall)
    if (still) {
      const look = document.createElement('i')
      look.style.backgroundImage = `url("${projectUrl(still.url)}")`
      if (still.rows) Object.assign(look.style, { backgroundSize: `100% ${still.rows * 100}%`, backgroundPosition: `0 ${still.rows > 1 ? (still.row! / (still.rows - 1)) * 100 : 0}%` })
      pic.append(look)
    }
    pic.append(Object.assign(document.createElement('span'), { className: 'long', textContent: `${Math.round((pick.to - pick.from) * 10) / 10} s` }))
    return pic
  }
  const button = (name: string, say: string, look: string, press: (b: HTMLButtonElement) => unknown) => {
    const b = Object.assign(document.createElement('button'), { className: name, title: say, innerHTML: look })
    b.setAttribute('aria-label', say)
    b.addEventListener('click', () => void press(b))
    return b
  }
  const change = (picks: Picks, focus?: () => HTMLElement | null | undefined) => {
    if (!shown) return
    stop()
    shown = { ...shown, picks }
    until = null
    draw()
    focus?.()?.focus()
    kapecut.agent.touchPicks(picks).catch((e) => ((wrong = errorText(e)), drawFoot()))
  }
  const tile = (pick: Pick, c: number, i: number) => {
    const picks = shown!.picks
    const li = document.createElement('li')
    li.classList.toggle('out', !!pick.out)
    const pic = picture(shown!.stills[`${pick.file} ${pick.from}`], pick)
    const at = (c: number, i: number) => () => list.querySelectorAll('ol')[c]?.children[i]
    const set = (out: boolean) => {
      const chapters = picks.chapters.map((ch, x) => (x !== c ? ch : { ...ch, picks: ch.picks.map((p, y) => (y !== i ? p : { ...p, out: out || undefined })) }))
      change({ ...picks, chapters }, () => at(c, i)()?.querySelector<HTMLElement>('.take'))
    }
    const to = (by: 1 | -1) => {
      const moved = movePick(picks, c, i, by)
      if (moved) change(moved.picks, () => {
        const acts = at(moved.chapter, moved.at)()
        return acts?.querySelector<HTMLButtonElement>(by > 0 ? '.on:not(:disabled)' : '.back:not(:disabled)') ?? acts?.querySelector<HTMLElement>('.take')
      })
    }
    const [back, on] = [button('back', 'Move it earlier', icon('chevron-down'), () => to(-1)), button('on', 'Move it later', icon('chevron-down'), () => to(1))]
    back.disabled = !movePick(picks, c, i, -1)
    on.disabled = !movePick(picks, c, i, 1)
    const acts = Object.assign(document.createElement('div'), { className: 'acts' })
    const video = `${pick.file} ${pick.from}` in shown!.stills && shown!.stills[`${pick.file} ${pick.from}`].rows !== undefined
    if (!pick.out) acts.append(back, ...(video ? [button('play', 'Play it', icon('play'), (b) => (b.getAttribute('aria-pressed') === 'true' ? stop() : play(pick, pic, b)))] : []), on)
    acts.append(button('take', pick.out ? 'Put it back' : 'Take it out', pick.out ? icon('arrow-undo') : icon('dismiss'), () => set(!pick.out)))
    pic.append(acts)
    const why = Object.assign(document.createElement('p'), { textContent: pick.why, title: pick.why })
    li.append(pic, Object.assign(document.createElement('b'), { textContent: pick.out ? 'Taken out' : REASONS[pick.reason] }), why)
    return li
  }
  const draw = () => {
    if (!shown) return
    const top = list.scrollTop
    list.replaceChildren(
      ...shown.picks.chapters.flatMap((chapter, c) => {
        const ol = document.createElement('ol')
        ol.setAttribute('aria-label', chapter.name)
        ol.append(...chapter.picks.map((p, i) => tile(p, c, i)))
        return [...(shown!.picks.chapters.length > 1 ? [Object.assign(document.createElement('h3'), { textContent: chapter.name })] : []), ol]
      }),
    )
    list.scrollTop = top
    long.textContent = picksSay(shown.picks)
    go.disabled = !allOf(shown.picks).length
    drawFoot()
  }
  const drawFoot = () => {
    const s = until === null ? 0 : Math.max(0, Math.ceil((until - Date.now()) / 1000))
    const says = wrong || (until === null ? 'KapeCut cuts it from these. Your AI then adds titles and the rest.' : `If you do nothing, it goes on by itself in ${s} s.`)
    if (waits.textContent !== says) waits.textContent = says
  }

  // ---- while they wait

  let tick: ReturnType<typeof setInterval> | undefined
  const close = () => {
    clearInterval(tick)
    stop()
    shown = null
    screen.hidden = true
    screen.classList.remove('open')
  }
  const open = async () => {
    const now = await kapecut.agent.picks().catch(() => null)
    if (!now) return close()
    shown = now
    wrong = ''
    until = now.wait === null ? null : Date.now() + now.wait
    ask.value = ''
    send.disabled = true
    list.scrollTop = 0
    screen.hidden = false
    screen.classList.add('open')
    draw()
    clearInterval(tick)
    tick = setInterval(drawFoot, 500)
    $('picks-title').focus()
  }
  // Somebody who reads them or scrolls is there: it waits anew, without a word to main for each move of the mouse.
  let told = 0
  const there = () => {
    if (until === null || Date.now() - told < 2000) return
    told = Date.now()
    void kapecut.agent.touchPicks().then((ms) => until !== null && (until = ms === null ? null : Date.now() + ms), () => {}) // changed meanwhile: it waits for a word now
  }
  for (const e of ['pointermove', 'wheel', 'keydown', 'pointerdown'] as const) screen.addEventListener(e, there, { passive: true })
  ask.addEventListener('input', () => {
    send.disabled = !ask.value.trim()
    if (until !== null && shown) (until = null), void kapecut.agent.touchPicks(shown.picks).catch(() => {}), drawFoot()
  })
  const take = async (button: HTMLButtonElement, request?: string) => {
    if (!shown) return
    stop()
    button.disabled = true
    await kapecut.agent.takePicks(shown.picks, request).catch((e) => ((wrong = errorText(e)), (button.disabled = false), drawFoot()))
  }
  go.addEventListener('click', () => void take(go))
  form.addEventListener('submit', (e) => (e.preventDefault(), ask.value.trim() && void take(send, ask.value.trim())))
  void kapecut.agent.onNews((news) => {
    if (news.kind === 'step' && news.doing === 'choose') void open()
    else if (shown && ['step', 'done', 'failed', 'needs-sign-in', 'plan-used-up', 'started'].includes(news.kind)) close()
  })
}
