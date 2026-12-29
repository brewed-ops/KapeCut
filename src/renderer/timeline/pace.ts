import { $ } from '../dom'
import { provide, type Command } from '../menus/commands'
import { inTurn } from '../menus/turn'
import type { SceneEntry } from '../viewer/project'
import { frameAt } from '../viewer/project-time'
import { isVoiceOf } from '../viewer/sounds'
import { fileOf, MAX_SPEED, MIN_SPEED, plainEntry, playStrip, stripOf } from '../viewer/strips'
import type { Select } from './select-ui'
import { NONE, only, placeIn, type Selection } from './selection'
import { atSpeed, heldAt } from './strip-edits'

const HOLD = 1 // seconds a new hold lasts, until its ends are dragged
export const speedText = (speed = 1) => `${Number(speed.toFixed(2))}x`

/**
 * How fast a Strip plays, a hold, and a Strip turned off (#98): the commands, the small window a speed is typed in, and the
 * button beside a picked Strip that is off, which is only a thin tab. Each works on the Strips that are picked, or with
 * nothing picked on the one under the playhead. The drag with F held is trim.ts. Styles: pace.css.
 */
export function wirePace(o: { fps: number; select: Select; strips: HTMLElement; scroll: HTMLElement; pause(): void }) {
  const { fps, select } = o
  const scenes = () => select.film().scenes
  const isOff = (i: number) => !!stripOf(scenes()[i]).off
  const named = (what: string, places: readonly number[]) => `${what} ${places.length === 1 ? 'Scene' : `${places.length} Scenes`}`

  /** The Strips a command is for; a text: why there are none. */
  const targets = (): readonly number[] | string => {
    const { strip, sound, part } = select.now()
    if (strip.length) return strip
    if (sound.length || part.length) return 'This works on Scenes. Click a Scene on the Timeline, or select nothing, then try again'
    const i = select.under()
    return i < 0 ? 'Click a Scene on the Timeline first, then try again' : [i]
  }

  /**
   * The Strips at `places` become what `to` makes of them: longer, shorter or out of the film. What is on screen stays on
   * screen, where it is still in the film, unless `seek` says which Strip to go to. False: refused, and why is said.
   */
  const change = (name: string, places: readonly number[], to: (entry: SceneEntry) => SceneEntry, seek?: number, then: Selection = { ...select.now(), strip: places }) => {
    const next = scenes().map((entry, i) => (places.includes(i) ? plainEntry(to(entry)) : entry))
    const [was, is] = [select.rows(), select.rows(next)]
    const lasts = (rows: typeof was, i: number) => rows[i].end - rows[i].start
    const shifts = [...places].reverse().map((i) => ({ at: was[i].start + Math.min(lasts(was, i), lasts(is, i)), by: lasts(is, i) - lasts(was, i) }))
    const on = select.under()
    const time = seek !== undefined ? is[seek].start : on < 0 ? undefined : is[on].start + frameAt(((select.time() - was[on].start) * lasts(is, on)) / lasts(was, on), fps) / fps
    return select.change(name, { scenes: next }, shifts, then, time)
  }

  /** A voice at another speed would not be the one that was filmed, and at its own it would leave its picture: says so. */
  const refuses = (places: readonly number[]) => {
    const spoken = places.find((i) => select.film().audio.some((a) => isVoiceOf(a, fileOf(scenes()[i])) && stripOf(scenes()[i]).hold === undefined))
    if (spoken === undefined) return false
    select.say(`${fileOf(scenes()[spoken])} has a clip with its voice, and a voice only fits its picture at normal speed. Take the voice off the Timeline first, then try again`)
    return true
  }
  /** Strips at `places` play at `speed`; a hold among them stays as it is. */
  const setSpeed = (places: readonly number[], speed: number, then?: Selection) => {
    if (speed !== 1 && refuses(places)) return false
    const moving = places.filter((i) => atSpeed(scenes()[i], speed))
    return moving.length > 0 && change(moving.length === 1 ? 'Change speed' : `Change speed of ${moving.length} Scenes`, moving, (entry) => atSpeed(entry, speed)!, undefined, then)
  }

  // The small window. However it closes, a speed that was typed is set, but for Escape.
  const pop = $('speed-pop') as HTMLFormElement
  const field = pop.querySelector('input')!
  const says = $('speed-says')
  let asked: { given: string; scenes: SceneEntry[]; places: readonly number[] } | undefined // open; given: what the field said before anyone typed; places: the Strips it is for, in that list
  const typed = () => {
    const speed = field.valueAsNumber
    return speed >= MIN_SPEED && speed <= MAX_SPEED ? speed : undefined
  }
  const moving = () => select.now().strip.filter((i) => stripOf(scenes()[i]).hold === undefined)
  const speeds = () => [...new Set(moving().map((i) => stripOf(scenes()[i]).speed ?? 1))]
  /** What the speed in the field would do. */
  const show = () => {
    const [speed, places] = [typed(), moving()]
    const last = places.length === 1 ? select.rows()[places[0]].total : undefined
    const len = (entry: SceneEntry) => `${(playStrip(stripOf(entry), last!, fps).frames / fps).toFixed(2)}s`
    const refused = speed === undefined && field.value !== asked?.given
    pop.classList.toggle('refused', refused)
    field.setAttribute('aria-invalid', String(refused))
    says.textContent = refused || speed === undefined ? `From ${MIN_SPEED} to ${MAX_SPEED}` : last === undefined ? '' : `${len(atSpeed(scenes()[places[0]], speed)!)} long`
    for (const b of pop.querySelectorAll<HTMLButtonElement>('[data-speed]')) b.setAttribute('aria-pressed', String(speeds().length === 1 && Number(b.dataset.speed) === speeds()[0]))
  }
  const fill = () => {
    const now = speeds()
    field.value = now.length === 1 ? String(Number(now[0].toFixed(2))) : ''
    asked = { given: field.value, scenes: scenes(), places: moving() }
    show()
  }
  const close = (keep: boolean) => {
    const was = asked
    asked = undefined // first: hidePopover comes back here
    if (pop.matches(':popover-open')) pop.hidePopover()
    if (pop.contains(document.activeElement)) (document.activeElement as HTMLElement).blur() // hidden it would still take the next key as typing
    const speed = typed()
    if (was && keep && speed !== undefined && field.value !== was.given) inTurn(() => setSpeed(was.places.flatMap((i) => placeIn(was.scenes, scenes(), i) ?? []), speed, select.now())) // the press that closed it may have picked something else
  }
  const ask = () => {
    const places = targets()
    if (typeof places === 'string') return select.say(places)
    if (places.every((i) => stripOf(scenes()[i]).hold !== undefined)) return select.say('A hold shows one moment, so it has no speed. Drag one of its ends to make it longer or shorter')
    if (places.every((i) => (stripOf(scenes()[i]).speed ?? 1) === 1) && refuses(places)) return // before a number is typed for nothing
    if (!select.now().strip.length) select.set(only('strip', places[0]))
    const at = o.strips.children[moving()[0]]?.getBoundingClientRect()
    if (!at) return
    o.pause()
    const n = moving().length
    $('speed-title').textContent = n === 1 ? `Speed of ${fileOf(scenes()[moving()[0]])}` : `Speed of ${n} Scenes`
    fill()
    pop.showPopover()
    const view = o.scroll.getBoundingClientRect()
    const middle = (Math.max(at.left, view.left) + Math.min(at.right, view.right)) / 2
    pop.style.left = `${Math.max(8, Math.min(middle - pop.offsetWidth / 2, innerWidth - pop.offsetWidth - 8))}px`
    pop.style.top = `${Math.max(8, at.top - pop.offsetHeight - 6)}px`
    field.select()
  }
  field.addEventListener('input', show)
  pop.addEventListener('submit', (e) => (e.preventDefault(), typed() === undefined && field.value !== asked?.given ? field.select() : close(true)))
  pop.addEventListener('keydown', (e) => e.key === 'Escape' && (e.preventDefault(), e.stopPropagation(), close(false)))
  pop.addEventListener('beforetoggle', (e) => e.newState === 'closed' && close(true)) // a press outside it
  // It stays open for one of these, so that one after the other can be tried.
  for (const b of pop.querySelectorAll<HTMLButtonElement>('[data-speed]')) b.addEventListener('click', () => inTurn(() => (setSpeed(moving(), Number(b.dataset.speed)), fill())))

  /** One that is on turns all of them off; when all are off they turn on. */
  const toggleOff = (places: readonly number[]) => {
    const off = !places.every(isOff)
    if (off && scenes().every((_, i) => isOff(i) || places.includes(i))) return select.say('A film needs at least one Scene that is on. Turn another one on first')
    const turn = (entry: SceneEntry): SceneEntry => {
      const { off: _, ...rest } = stripOf(entry)
      return off ? { ...rest, off } : rest
    }
    change(named('Turn off', places).replace(/^Turn off(.*)/, `Turn$1 ${off ? 'off' : 'on'}`), places, turn, off ? undefined : places[0])
  }
  const offLabel = () => {
    const places = targets()
    const [some, n] = [typeof places === 'string' ? [] : places, typeof places === 'string' ? 1 : places.length]
    return `Turn ${n === 1 ? 'Scene' : `${n} Scenes`} ${some.length && some.every(isOff) ? 'on' : 'off'}`
  }

  const holdHere = () => {
    const i = select.under()
    const row = select.rows()[i]
    if (!row) return
    const [entry, file] = [scenes()[i], fileOf(scenes()[i])]
    if (row.total === undefined) return select.say(`${file} has not opened, so it cannot be held yet`)
    if (stripOf(entry).hold !== undefined) return select.say('This is a hold already. Drag one of its ends to make it longer or shorter')
    const time = frameAt(select.time(), fps) / fps
    const held = heldAt(entry, row.total, fps, frameAt(time, fps) - frameAt(row.start, fps), HOLD)
    if (!held) return select.say(`There is nothing left of ${file} to hold here: it got shorter than this piece of it`)
    const next = scenes().flatMap((s, j) => (j === i ? held.strips.map(plainEntry) : [s]))
    select.change('Hold picture', { scenes: next }, [{ at: time, by: HOLD }], { ...NONE, ...only('strip', i + held.hold) })
  }

  const onStrips = (run: (places: readonly number[]) => void): Command['run'] => () => {
    const places = targets()
    typeof places === 'string' ? select.say(places) : run(places)
  }
  const any = () => scenes().length > 0
  provide({
    speed: { run: ask, enabled: any },
    hold: { run: holdHere, enabled: () => select.under() >= 0 },
    'scene-off': { run: onStrips(toggleOff), enabled: any, label: offLabel },
  })

  // Beside a picked Strip that is off.
  const button = $('turn-on')
  button.addEventListener('pointerdown', (e) => e.stopPropagation()) // the track would seek
  button.addEventListener('click', () => inTurn(() => select.now().strip.some(isOff) && toggleOff(select.now().strip.filter(isOff))))
  return {
    ask,
    setSpeed,
    /** Turns Strip i on, while the list still has its file there. */
    turnOn: (i: number, file: string) => inTurn(() => select.is('strip', i, file) && isOff(i) && toggleOff([i])),
    /** What is picked, or where it is, changed: the button goes where it belongs. */
    mark() {
      const places = select.now().strip
      const tab = o.strips.children[places[0]] as HTMLElement | undefined
      button.hidden = !tab?.classList.contains('off') || !places.every(isOff)
      if (button.hidden) return
      button.textContent = places.length === 1 ? `Turn on ${fileOf(scenes()[places[0]])}` : `Turn ${places.length} Scenes on`
      const [left, width] = [o.scroll.scrollLeft, o.scroll.clientWidth]
      button.style.left = `${Math.max(left, Math.min(tab!.offsetLeft + 6 - button.offsetWidth / 2, left + width - button.offsetWidth - 28))}px`
      button.style.top = `${o.strips.offsetTop + o.strips.offsetHeight + 3}px`
    },
  }
}
