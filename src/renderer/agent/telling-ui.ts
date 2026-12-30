import type { AgentNews } from '../../main/agent-bridge'
import { kapecut } from '../bridge'
import { nameOf } from '../connect/words'
import { crewLog } from '../crew/log-ui'
import { $ } from '../dom'
import { projectUrl } from '../viewer/project'
import { checked, didSays, hearTelling, howLong, nowSays, type Telling } from './telling'

// What the user's AI does now, at the foot of the Crew log (ADR 0027). The line under the Stage and the Crew's cursor ask here, so all three say the same.

const SOON = 250 // ms between two changes of the words while they pour in
const PLAYS = 1000 // the same while the film plays, which has the computer to itself
const OLD = 10_000 // ms after which the AI's words are said to be of a while ago

let telling: Telling | null = null
let scenes: readonly string[] = []
const listeners: ((beat: boolean) => void)[] = []
const says = () => telling && nowSays(telling, Date.now(), scenes, navigator.onLine)
const playing = () => $('play').classList.contains('playing')

let drawnAt = 0
let soon: ReturnType<typeof setTimeout> | undefined
let ticking: ReturnType<typeof setInterval> | undefined
let heard = 0
let steps = ''
const put = (id: string, text: string) => {
  const el = $(id)
  if (el.textContent !== text) el.textContent = text
  el.hidden = !text
}
function draw() {
  clearTimeout(soon)
  soon = undefined
  drawnAt = Date.now()
  const now = says()
  $('tells').hidden = !now
  if (now && !ticking) ticking = setInterval(draw, 1000) // how long it takes
  if (!now) (clearInterval(ticking), (ticking = undefined))
  const beat = !!telling && telling.heard !== heard
  heard = telling?.heard ?? 0
  if (telling) {
    const open = now && telling.now?.does !== 'checks' ? telling.words?.text : undefined // those stand below: not twice
    const key = `${telling.run} ${telling.past.length} ${telling.past.at(-1)?.to} ${scenes.join()} ${open}`
    if (key !== steps) crewLog.steps(telling.past.map((a) => ({ ...didSays(a, scenes, a.doing), ...(a.words && open?.startsWith(a.words) && { words: '' }), at: a.to!, ...(a.does === 'writes' && !a.cut && a.files[0] && { wrote: a.files[0] }) })))
    steps = key
  }
  if (now && telling) {
    put('tells-now', now.label)
    put('tells-since', now.time)
    put('tells-note', now.note)
    const { agent } = telling
    const words = telling.now?.does === 'checks' || (now.picture && telling.words && telling.words.at < telling.now!.from) ? undefined : telling.words // a check is KapeCut's, and a picture has the room of older words
    const age = words ? drawnAt - words.at : 0
    put('tells-words', words?.text ?? '')
    put('tells-who', words ? `${nameOf(agent)}${age > OLD ? `, ${howLong(age)} ago` : ''}` : '')
    if (beat) $('tells').toggleAttribute('data-beat')
    const picture = $('tells-picture') as HTMLImageElement
    const src = now.picture ? projectUrl(now.picture) : ''
    if (!src) (picture.hidden = true), picture.removeAttribute('src')
    else if (picture.getAttribute('src') !== src && !playing()) (picture.src = src)
  }
  for (const cb of listeners) cb(beat)
}
/** quick: what happens now is something else than before. */
const change = (quick: boolean) => {
  const wait = playing() ? PLAYS : quick ? 0 : SOON
  if (drawnAt + wait <= Date.now()) draw()
  else soon ??= setTimeout(draw, drawnAt + wait - Date.now())
}

export const tellings = {
  /** starts: a Run is at work, also one that was so before the page was loaded. */
  wire(starts: () => void) {
    crewLog.wire()
    const picture = $('tells-picture')
    picture.addEventListener('load', () => (picture.hidden = false))
    picture.addEventListener('error', () => (picture.hidden = true)) // gone, or no picture
    void kapecut.agent
      .onNews((news: AgentNews) => {
        const was = telling
        telling = hearTelling(was, news)
        if (telling.now && was?.run !== telling.run) starts()
        change(!['types', 'thought', 'alive'].includes(news.kind))
      })
      .catch((e) => console.error('[kapecut] What your AI does could not be heard:', e))
  },
  /** KapeCut checks the film and is at this Scene. */
  check(at: { n: number; of: number }) {
    telling = checked(telling, at, Date.now())
    change(true)
  },
  /** The pages of the film in order, also those still to come, by which a Scene has its number. */
  scenes(files: readonly string[]) {
    scenes = files
    if (telling) change(true)
  },
  /** For the cursor: a few words. */
  tag: () => says()?.tag ?? '',
  /** For the line under the Stage: the step and how long it takes. */
  line() {
    const now = says()
    return now ? [now.label, now.time].filter(Boolean).join(', ') : ''
  },
  /** Called whenever the words may be others, once a second at least. beat: something was heard since the last time. */
  onChange: (cb: (beat: boolean) => void) => void listeners.push(cb),
}
