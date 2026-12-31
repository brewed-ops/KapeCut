import { asked, labelOf } from '../agent/run-ui'
import { otherAccounts } from '../connect/accounts-ui'
import { lastedSays, nextAfter } from '../agent/run-view'
import { setRunning } from '../agent/status-ui'
import { kapecut } from '../bridge'
import { ais, onAis, setAtWork } from '../connect/ais'
import { connect, type Ask } from '../connect/connect-ui'
import { aiControl, readsLine } from '../connect/pick-ui'
import { nameOf, otherReady, seesSays } from '../connect/words'
import { captionsQuestion } from '../captions/ask-ui'
import { $, errorText, HOLD } from '../dom'
import { focusFirst } from '../menus/commands'
import { openVideo } from '../video/kc-video'
import { onTools, toolsWait } from '../video-tools/video-tools-ui'
import { projectUrl } from '../viewer/project'
import { barSays, LANES, NO_STUDY, notSure, shareOf, timeSays, type Study } from './teardown'
import type { Moment } from '../../main/study/shape'

const PAGE = `
  <div class="study-head"><h2 id="study-title" tabindex="-1"></h2><div class="study-acts"></div></div>
  <div class="study-bar"><progress max="1" aria-labelledby="study-says"></progress><i aria-hidden="true"></i><p id="study-says"></p><span class="part"></span></div>
  <p id="study-why" role="status"></p>
  <div class="study-film" aria-hidden="true"></div>
  <div class="study-lanes" aria-hidden="true">${LANES.map((l) => `<span>${l.name}</span><div class="study-lane" style="--lane: var(--crew-${l.token})"></div>`).join('')}</div>
  <div class="study-tabs"><div role="group" aria-label="Show it as"><button data-view="words" aria-pressed="true">What happens</button><button data-view="json" aria-pressed="false">JSON</button></div><button class="copy">Copy JSON</button></div>
  <div class="study-found" tabindex="0" role="group" aria-label="What was found"><ol></ol><pre hidden></pre></div>
  <div class="study-foot"><button class="back">Back</button><p><span></span> </p></div>`

const GAP = 3 // px between two stills

/**
 * The third screen of a new Project that follows a video (#117, the approved mockup): how far its study is and what was found, as strips and as
 * words or JSON, each moment as it comes. main does the work and keeps it (study-ipc.ts); this shows what it says, also after a reload.
 * back: to the two boxes. start: the one Start (agent/run-ui.ts), here only once all of it is studied. started: the AI is at work on the film.
 */
export function wireStudy(o: { back: () => unknown; start: () => Promise<boolean>; started: () => unknown }) {
  const screen = $('study')
  screen.innerHTML = PAGE
  const part = <T extends HTMLElement>(name: string) => screen.querySelector<T>(name)!
  const [title, acts, bar, dot, says, share, why, film] = [$('study-title'), part('.study-acts'), part<HTMLProgressElement & HTMLElement>('progress'), part('.study-bar i'), $('study-says'), part('.part'), $('study-why'), part('.study-film')]
  const [found, list, json, copy, back, note] = [part('.study-found'), part('ol'), part('pre'), part<HTMLButtonElement>('.copy'), part('.back'), part('.study-foot p > span')]
  const lanes = [...screen.querySelectorAll<HTMLElement>('.study-lane')]
  let study: Study = NO_STUDY
  let most = 0 // the bar never goes back
  let wrong = '' // why a button did nothing
  let asJson = false
  const name = () => (study.agent ? nameOf(study.agent) : 'Your AI')

  // ---- the stills of the strip, from the video itself

  let strip = ''
  const drawStrip = async () => {
    const follow = (await kapecut.brief.get().catch(() => null))?.follow
    if (!follow) return
    const ratio = follow.width / follow.height
    const count = Math.max(4, Math.min(24, Math.round(film.clientWidth / (Math.max(64, film.clientHeight) * ratio + GAP))))
    const key = `${follow.file} ${follow.seconds} ${count} ${study.teardown?.key ?? ''}`
    if (!film.clientWidth || key === strip) return
    strip = key
    film.replaceChildren(...Array.from({ length: count }, () => document.createElement('canvas')))
    const tiles = [...film.querySelectorAll('canvas')]
    light()
    const video = openVideo(new URL(`${projectUrl(follow.file)}?v=${Date.now()}`, location.href).href)
    try {
      await video.ready
      for (const [i, tile] of tiles.entries()) {
        const from = await video.frameAt((video.duration * (i + 0.5)) / count)
        if (key !== strip) return
        const k = 240 / from.height
        Object.assign(tile, { width: Math.round(from.width * k), height: 240 })
        tile.getContext('2d')!.drawImage(from, 0, 0, tile.width, tile.height)
        tile.classList.add('there')
      }
    } catch (e) {
      console.error('[kapecut] The stills of the study could not be drawn:', e) // the study goes on without them
    } finally {
      video.close()
    }
  }
  /** A still lights up once its Frames are measured. */
  const light = () => {
    const done = study.frames && study.at !== 'none' ? study.frames.done / study.frames.of : 0
    const tiles = [...film.children]
    tiles.forEach((t, i) => t.classList.toggle('seen', done > 0 && (i + 1) / tiles.length <= done + 0.001))
  }

  // ---- what was found

  let shown: (Moment | undefined)[] = []
  let of = '' // which video that is of
  const clip = (m: { from: number; to: number }, text: string) => {
    const el = Object.assign(document.createElement('i'), { title: text })
    el.append(Object.assign(document.createElement('span'), { textContent: text }))
    el.style.left = `${(m.from / study.seconds) * 100}%`
    el.style.width = `calc(${((m.to - m.from) / study.seconds) * 100}% - ${study.of > 40 ? 1 : 3}px)`
    return el
  }
  const row = (m: Moment) => {
    const li = document.createElement('li')
    li.dataset.n = String(m.n)
    const text = document.createElement('p')
    text.append(m.happens)
    const unsure = notSure(m)
    if (unsure) text.append(m.happens ? ' ' : '', Object.assign(document.createElement('em'), { textContent: unsure }))
    li.append(Object.assign(document.createElement('time'), { textContent: timeSays(m) }), text)
    return li
  }
  const drawFound = () => {
    const moments = study.teardown?.moments ?? []
    const key = study.teardown?.key ?? ''
    if (key !== of) {
      ;(of = key), (shown = [])
      list.replaceChildren()
      lanes.forEach((l) => l.replaceChildren())
    }
    for (const m of moments) {
      if (shown[m.n]) continue
      shown[m.n] = m
      // In the order of the film, whichever came first.
      list.insertBefore(row(m), [...list.children].find((li) => Number((li as HTMLElement).dataset.n) > m.n) ?? null)
      lanes.forEach((lane, i) => lane.append(clip(m, LANES[i].of(m))))
    }
    if (asJson) {
      const text = JSON.stringify(moments, null, 2)
      if (json.textContent !== text) json.textContent = text
    }
    json.hidden = !asJson
    list.hidden = asJson
    copy.disabled = !moments.length
  }

  // ---- the head: what is going on and the one button

  const draw = () => {
    const { at, working, end, teardown } = study
    screen.classList.toggle('working', working)
    const heading = at === 'done' ? 'Ready to make yours.' : working ? 'Studying your video.' : 'Not finished yet.'
    if (title.textContent !== heading) title.textContent = heading
    most = Math.max(most, shareOf(study))
    bar.value = most
    const text = (working && toolsWait()) || barSays(study, name())
    if (says.textContent !== text) says.textContent = bar.title = text
    bar.setAttribute('aria-valuetext', `${Math.floor(most * 100)}%, ${text}`)
    share.textContent = [working ? lastedSays(Date.now() - study.since) : '', `${Math.floor(most * 100)}%`].filter(Boolean).join(' · ')
    const line = wrong || (working || at === 'done' ? '' : study.wrong || (end && end.kind !== 'done' ? end.message : teardown ? 'What was found so far is kept.' : ''))
    if (why.textContent !== line) why.textContent = line // read out once per change
    const next_ = working ? study.agent : (ais()?.used ?? null)
    note.textContent = seesSays(next_ ? nameOf(next_) : undefined)
    back.hidden = working
    light()
    drawFound()

    const accounts = end && study.agent ? otherAccounts(study.spent ? [study.spent] : []) : []
    const ways =
      end && end.kind !== 'done'
        ? [
            ...accounts.map(({ label, press }) => ({ label, go: async () => begin(await press()) })),
            ...nextAfter(end, !!study.agent && !!otherReady(ais(), study.agent)).filter((n) => n !== 'another' || !accounts.length).map((n) => ({ label: labelOf(n, study.agent!), go: () => begin(asked(n, study.agent!, end)) })),
          ]
        : []
    const next = working ? 'stop' : at === 'done' ? 'start' : ways.length ? ways.map((w) => w.label).join(' ') : study.wrong ? 'again' : 'go-on'
    if (acts.dataset.next === next) return
    const focused = acts.contains(document.activeElement)
    acts.dataset.next = next
    const button = (label: string, press: () => Promise<unknown>, quiet = false) => {
      const el = Object.assign(document.createElement('button'), { textContent: label, className: quiet ? 'quiet' : 'primary' })
      el.addEventListener('click', async () => {
        wrong = ''
        el.disabled = true
        await press().catch((e) => (wrong = `${errorText(e).replace(/\.$/, '')}.`))
        el.disabled = false
        draw()
      })
      return el
    }
    acts.replaceChildren(
      ...(working
        ? [button('Stop', kapecut.study.stop, true)]
        : at === 'done'
          ? [button('Start', film_)]
          : ways.length
            ? ways.map(({ label, go }, i) => button(label, go, i > 0))
            : [button(study.wrong ? 'Try again' : 'Go on', () => begin())]),
    )
    if (focused) acts.querySelector('button')!.focus() // the one that had it is gone
  }
  const captions = captionsQuestion({ wrong: (e) => ((wrong = `Your answer could not be saved: ${errorText(e)}`), draw()) })
  const film_ = async () => {
    if (!(await captions.settled(acts))) return // a clip that came in after Study was pressed
    if (!(await o.start())) return
    show(false)
    o.started()
  }

  const show = (on: boolean) => {
    screen.hidden = !on
    screen.classList.toggle('open', on)
    if (!on) return captions.leave()
    draw()
    void drawStrip()
  }
  const hear = (news: Study) => {
    if (news.at === 'measuring' && !news.frames) most = 0 // from the start again: another video, or none measured yet
    if (study.working && !news.working) wrong = '' // from when another AI counts is no news any more
    study = news
    setRunning(study.working && study.at === 'describing')
    setAtWork('study', study.working ? study.agent : null)
    if (!screen.hidden) draw()
  }
  /** Makes the user's AI ready, then studies the video, from where it stopped. False: not now. */
  const begin = async (ask?: Ask) => {
    const agent = await connect(ask)
    if (!agent) return false
    await kapecut.study.start(agent)
    if (screen.hidden) {
      wrong = ''
      show(true)
      title.focus()
    }
    return true
  }

  note.parentElement!.append(readsLine())
  acts.before(aiControl({ says: (text) => ((wrong = text), draw()) }))
  onAis(() => !screen.hidden && draw())
  kapecut.study.onNews(hear)
  onTools(() => !screen.hidden && draw())
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  setInterval(() => {
    const beat = !screen.hidden && study.working
    dot.toggleAttribute('data-beat', beat && !calm.matches && !dot.hasAttribute('data-beat')) // alive, also through a long wait
  }, 900)
  setInterval(() => !screen.hidden && study.working && draw(), 10_000) // the minutes
  new ResizeObserver(() => !screen.hidden && void drawStrip()).observe(film)
  for (const tab of screen.querySelectorAll<HTMLButtonElement>('[data-view]'))
    tab.addEventListener('click', () => {
      asJson = tab.dataset.view === 'json'
      for (const t of screen.querySelectorAll<HTMLButtonElement>('[data-view]')) t.setAttribute('aria-pressed', String(t === tab))
      found.scrollTop = 0
      drawFound()
    })
  let copied: ReturnType<typeof setTimeout> | undefined
  copy.addEventListener('click', async () => {
    await kapecut.study.copy().then(() => (copy.textContent = 'Copied'), (e) => ((wrong = `${errorText(e)}.`), draw()))
    clearTimeout(copied)
    copied = setTimeout(() => (copy.textContent = 'Copy JSON'), HOLD)
  })
  back.addEventListener('click', () => (show(false), o.back()))

  return {
    showing: () => !screen.hidden,
    working: () => study.working,
    hide: () => show(false),
    begin: () => begin(),
    /** Shows how it stands. False: this video was never studied. */
    async open() {
      const now = await kapecut.study.get().catch((e) => (console.error('[kapecut] The study could not be read:', e), NO_STUDY))
      if (!study.working) hear(now)
      if (study.at === 'none') return false
      show(true)
      focusFirst(title)
      return true
    },
  }
}
