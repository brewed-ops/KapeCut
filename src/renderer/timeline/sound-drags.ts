import { toast } from '../dom'
import { inTurn } from '../menus/turn'
import { secondsOf, type PlacedLane } from '../viewer/audio'
import type { Audio } from '../viewer/project'
import { gainAt, playSound, volumeLine } from '../viewer/sounds'
import type { Select } from './select-ui'
import { placeIn } from './selection'
import type { SnapPoint } from './snap'
import type { EdgeDrag } from './edge-drag'
import type { StartDrag } from './drag'
import { NEAR } from './press'
import type { Snapping } from './snapping'
import { faded, leftAlone, lineMoved, pointAdded, pointMoved, pointRange, pointRemoved, slipped, slipRange, trimmed, trimRange, voiceLike, type End } from './sound-edits'
import { readoutOf } from './trim'

const GRIPS = [
  ['trim start', 'Drag to trim the start'],
  ['trim end', 'Drag to trim the end'],
  ['fade-grip start', 'Drag to fade in'],
  ['fade-grip end', 'Drag to fade out'],
  ['slip', 'Drag to play another bit of this sound in the same place'],
] as const
const POINT = 'Drag for its volume and its time, with Shift in small steps. Double-click or Delete takes it out'
const LINE = 'Drag up or down for the volume, with Shift in small steps. Double-click for a volume point'
const RISE = 2 // px up or down that are a drag of the volume: the whole way from silent to full may be 18 px
/** The values of `next` that are not as in `was`; one it has no more is undefined. */
const changesOf = (was: Audio, next: Audio): Partial<Audio> =>
  Object.fromEntries((Object.keys({ ...was, ...next }) as (keyof Audio)[]).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(next[k])).map((k) => [k, next[k]]))
const svg = (tag: string, className: string) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  el.setAttribute('class', className)
  return el
}

/**
 * Trim, fade and slip of a sound by mouse (#99), and its volume (#100): the handles on its block and the line over its wave. A drag shows what it does on the block and is written
 * when it lets go, as one step. The keys for the same are
 * commands (select-ui.ts), what each does is sound-edits.ts. Styles: sound-edits.css.
 * scale: px a second takes. end: seconds the film lasts as drawn. saved: an edit was made, so a layout that waits from before it is dropped; the block stays as the drag left it until its own comes.
 */
export function wireSoundDrags(o: { fps: number; edges: EdgeDrag; scale(): number; end(): number; snapping: Snapping; select: Select; drag: StartDrag; saved(): void }) {
  const blockOf = (row: HTMLElement) => row.querySelector<HTMLElement>('.lane')! // a clip's voice has one for each piece, the first is where it begins
  /** Puts the block of a sound where `a` has it. Its wave is of the whole file and stands still, whatever piece the block shows. */
  const place = (row: HTMLElement, a: Audio, duration: number, el = blockOf(row)) => {
    const px = o.scale()
    const { from, len, fadeIn, fadeOut } = playSound(a, duration)
    el.style.left = `${a.start * px}px`
    if (el === blockOf(row)) row.querySelector<HTMLElement>('.remove')!.style.left = el.style.left
    el.style.width = `${len * px}px`
    const wave = el.querySelector<SVGElement>(':scope > svg')
    if (wave) wave.style.left = `${-from * px}px`
    const sizes = { len, shown: Math.min(len, o.end() - a.start), in: fadeIn, out: fadeOut }
    for (const [name, seconds] of Object.entries(sizes)) el.style.setProperty(`--${name}`, `${seconds * px}px`)
    drawVolume(el, a, { from, len }, px, duration)
  }
  /** The volume line, in the wave's own drawing (as many units wide as it has buckets, from -1 full to 1 silent), and its points. */
  const drawVolume = (el: HTMLElement, a: Audio, play: { from: number; len: number }, px: number, duration: number) => {
    const wave = el.querySelector<SVGSVGElement>('.volume')
    if (!wave) return
    wave.classList.toggle('plain', !a.points && a.volume === 1)
    const line = volumeLine(a, play)
    const unit = wave.viewBox.baseVal.width / duration // a second
    const corners = [...line, { time: play.len, gain: line.at(-1)!.gain }].map((p) => `${((play.from + p.time) * unit).toFixed(3)},${(1 - 2 * Math.min(1, p.gain)).toFixed(4)}`).join(' ')
    for (const el of wave.querySelectorAll('polyline')) el.setAttribute('points', corners)
    for (const point of el.querySelectorAll<HTMLElement>('.point')) {
      const { time, volume } = a.points![Number(point.dataset.n)]
      point.style.left = `${(time - play.from) * px}px`
      point.style.setProperty('--down', String(Math.max(0, 1 - volume)))
    }
  }
  /** What a drag of the volume has it at, beside the pointer: x px into the block. */
  const readOut = (el: HTMLElement, x: number, volume: number, time?: number) => {
    const chip = el.querySelector<HTMLElement>('.level') ?? el.appendChild(Object.assign(document.createElement('b'), { className: 'level' }))
    chip.textContent = `${Math.round(volume * 100)}%${time === undefined ? '' : ` at ${time.toFixed(2)}s`}`
    const room = parseFloat(el.style.getPropertyValue('--shown'))
    chip.style.left = `${x + 10 + chip.offsetWidth <= room ? x + 10 : Math.max(0, x - 10 - chip.offsetWidth)}px`
  }

  let held = '' // the press of a key on a volume point: its writes are one step, also as each layout draws the point anew

  /** The fades and the volume line of sound i's block, and its handles unless it is locked. hit: seconds into its file of its loudest beat, which a slip catches by.
   *  whole: `lane` is a piece of this clip's voice, drawn in `el`: only its volume has handles, as its times are its picture's (ADR 0017). */
  const grips = (row: HTMLElement, lane: PlacedLane, i: number, hit?: number, whole?: Audio, el = blockOf(row)) => {
    const duration = secondsOf(lane)!
    const { buffer: _, voice: __, error: ___, entry: ____, ...sound } = lane
    /** What is saved when the drawn one becomes `next`, and the drawn one when the saved one is `a`. */
    const saved = (next: Audio) => (whole ? voiceLike(whole, sound, next)! : next)
    const drawn = (a: Audio): Audio => (whole ? { ...sound, volume: a.volume, points: a.points } : a)
    const { from, len, fadeIn, fadeOut } = playSound(sound, duration)
    const own = { not: (p: SnapPoint) => p.of === `sound ${i}` }
    const inside = (raw: number, [least, most]: readonly [number, number]) => ({ ...own, fits: (by: number) => raw + by >= least - 1e-9 && raw + by <= most + 1e-9 })
    /** Where an edge the drag has at `raw` goes: on what it caught, else on a Frame. */
    const edgeAt = (raw: number, range: readonly [number, number], e: PointerEvent) => o.snapping.catchAt([raw], e, inside(raw, range))?.point.time ?? Math.round(raw * o.fps) / o.fps
    const past = sound.start + len > o.end() + 1e-6 // it goes on after the film ends

    const trim = (end: End) => (by: number, e: PointerEvent) => {
      const edge = end === 'start' ? sound.start : Math.min(sound.start + len, o.end())
      return trimmed(sound, duration, end, edgeAt(edge + by, trimRange(sound, duration, end, 1 / o.fps), e), 1 / o.fps)
    }
    const fade = (end: End) => (by: number, e: PointerEvent) => {
      // A fade out after the film ends is not heard: the sound then ends with the film.
      const a = end === 'end' && past ? trimmed(sound, duration, 'end', o.end(), 1 / o.fps) : sound
      const stop = a.start + playSound(a, duration).len
      const [corner, range] = end === 'start' ? [a.start + fadeIn, [a.start, stop - fadeOut] as const] : [stop - (past ? 0 : fadeOut), [a.start + fadeIn, stop] as const]
      const time = edgeAt(corner + by, range, e)
      const length = end === 'start' ? time - a.start : stop - time
      return faded(a, duration, end, length < 0.5 / o.fps ? 0 : length)
    }
    const slip = (by: number, e: PointerEvent) => {
      const [least, most] = slipRange(sound, duration)
      const at = hit === undefined ? undefined : sound.start + hit - from
      const caught = at === undefined ? undefined : o.snapping.catchAt([at + by], e, {
        ...own,
        fits: (more) => by + more >= least - 1e-9 && by + more <= most + 1e-9 && at + by + more >= sound.start && at + by + more < sound.start + len,
      })
      return slipped(sound, duration, caught ? caught.point.time - at! : by)
    }
    const drags = [[trim('start'), 'Trim sound'], [trim('end'), 'Trim sound'], [fade('start'), 'Fade sound'], [fade('end'), 'Fade sound'], [slip, 'Slip sound']] as const

    const shade = (end: End) => Object.assign(document.createElement('i'), { className: `fade ${end}` })
    const volume = el.querySelector<SVGSVGElement>(':scope > svg')!
    volume.classList.add('volume')
    const edge = svg('polyline', 'edge') // what takes the press
    edge.append(svg('title', ''))
    edge.firstElementChild!.textContent = LINE
    volume.append(edge, svg('polyline', 'line'))
    el.append(shade('start'), shade('end'))
    if (sound.locked) return

    /** What the readout says of a drag, and where; the volume has its own, beside the pointer. */
    const saysOf = (a: Audio, name: string): [number, string] | undefined => {
      const [is, was] = [playSound(a, duration), playSound(sound, duration)]
      const at = (time: number) => (a.start + time) * o.scale()
      if (name === 'Trim sound') return [at(a.start === sound.start ? is.len : 0), readoutOf(is.len, was.len)]
      if (name === 'Slip sound') return [at(is.len / 2), `From ${readoutOf(is.from, was.from)}`]
      if (name !== 'Fade sound') return
      const end = is.fadeOut !== was.fadeOut
      return [at(end ? is.len - is.fadeOut : is.fadeIn), `Fade ${(end ? is.fadeOut : is.fadeIn).toFixed(2)}s`]
    }
    type Change = (by: number, e: PointerEvent, up: number) => Audio
    const sideways = (dx: number) => Math.abs(dx) >= NEAR
    /**
     * A handle's drag: what it returns begins one from its press. up: how far it went up, in px, less with Shift. moves: whether the
     * pointer went far enough to change something.
     */
    const wire = (grip: Element, change: Change, name: string, moves: (dx: number, dy: number) => boolean = sideways) => (press: PointerEvent) => {
      const before = o.select.film().audio
      let next: Audio = sound
      let up = 0
      row.classList.add('held', 'editing')
      o.drag(grip, press, {
        far: moves,
        move(e, last) {
          if (!o.scale()) return
          const [dx, dy] = [e.clientX - press.clientX, e.clientY - press.clientY]
          up += (last.clientY - e.clientY) * (e.shiftKey ? 0.2 : 1)
          next = moves(dx, dy) ? change(dx / o.scale(), e, up) : (o.snapping.end(), sound)
          place(row, next, duration, el)
          const says = saysOf(next, name)
          if (says) o.edges.show(...says, el)
        },
        drop(who) {
          if (JSON.stringify(next) === JSON.stringify(sound)) return false
          const { audio } = o.select.film()
          const at = placeIn(before, audio, i) ?? i
          // An undo of this very sound came between: what the drag changed goes on it as it is now.
          const undone = who === 'Undo' && audio[at]?.file === lane.file
          const done = o.select.changeSound(at, undone ? audio[at] : saved(sound), undone ? { ...audio[at], ...changesOf(sound, next) } : saved(next), name)
          if (done) o.saved() // its own layout is the one that counts
          return done
        },
        click: (e) => o.select.click('sound', i, e), // one of many: now it alone
        end(dropped) {
          if (!dropped) place(row, sound, duration, el)
          el.querySelector('.level')?.remove()
          row.classList.remove('held', 'editing')
        },
      })
    }
    /** Has a press on the handle begin its drag. */
    const press = (grip: HTMLElement, begin: ReturnType<typeof wire>, focus: HTMLElement) =>
      grip.addEventListener('pointerdown', (e) => {
        // Shift or Mod adds the sound to what is picked: the block's own press does that.
        if (e.button !== 0 || o.select.adds(e) || !o.select.is('sound', i, lane.file)) return
        e.stopPropagation()
        if (!o.select.has('sound', i)) o.select.click('sound', i, e)
        begin(e)
        focus.focus({ preventScroll: true })
      })

    const [least, most] = slipRange(sound, duration)
    for (const [n, [className, title]] of GRIPS.entries()) {
      if (whole || (className === 'slip' && most - least < 1e-3)) continue // all of the file plays
      const grip = el.appendChild(Object.assign(document.createElement('i'), { className: `grip ${className}`, title }))
      const [change, name] = drags[n]
      press(grip, wire(grip, change, name), el)
    }

    /** An edit by a key or a double-click, of the sound as it is by then: a held key presses again before the Lanes are laid out anew. */
    const save = (change: (a: Audio) => Audio | undefined, name: string, hold?: string, says?: (a: Audio) => string | undefined) =>
      inTurn(() => {
        const a = o.select.sound(i, lane.file)
        const next = a && change(drawn(a))
        const done = next && o.select.changeSound(i, a, saved(next), name, hold)
        const text = done && says?.(a)
        if (text) toast(text)
      })
    const full = () => volume.getBoundingClientRect().height || 1 // px from silent to full
    const shift = (dx: number, dy: number) => sideways(dx) || Math.abs(dy) >= RISE
    for (const [n, p] of (sound.points ?? []).entries()) {
      if (p.time < from - 1e-6 || p.time > from + len + 1e-6) continue // not in the piece that plays
      const grip = el.appendChild(Object.assign(document.createElement('i'), { className: 'grip point', title: POINT, tabIndex: -1 }))
      grip.dataset.n = String(n)
      grip.setAttribute('aria-label', `Volume point, ${Math.round(p.volume * 100)}% at ${(sound.start + p.time - from).toFixed(2)}s`)
      const time = sound.start + p.time - from
      const move: Change = (by, e, up) => {
        const at = sideways(by * o.scale()) ? edgeAt(time + by, pointRange(sound, duration, n), e) : (o.snapping.end(), time)
        const next = pointMoved(sound, duration, n, at, Math.round((p.volume + up / full()) * 100) / 100)
        const now = next.points![n]
        readOut(el, (now.time - from) * o.scale(), now.volume, sound.start + now.time - from)
        return next
      }
      press(grip, wire(grip, move, 'Move volume point of sound', shift), grip)
      const remove = () => save((a) => (a.points?.[n] ? pointRemoved(a, n) : undefined), 'Remove volume point of sound', undefined, leftAlone)
      grip.addEventListener('dblclick', remove)
      // A point just clicked has the keys: Delete is for it, not for its sound.
      grip.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        const by = { ArrowUp: [0, 0.05], ArrowDown: [0, -0.05], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
        if (!e.repeat) held = crypto.randomUUID()
        if (by) save((a) => {
          const p = a.points?.[n]
          return p && pointMoved(a, duration, n, a.start + p.time - (a.from ?? 0) + by[0] / o.fps, p.volume + by[1])
        }, 'Move volume point of sound', held)
        else if (e.key !== 'Delete' && e.key !== 'Backspace') return
        else if (!e.repeat) remove()
        e.preventDefault()
        e.stopPropagation()
      })
    }

    // The line lies across the whole block, so a press on it is the block's own until it goes up or down: sideways it still moves
    // the sound. Its own drag then takes over from the block's, which has not moved yet.
    const at = (x: number) => sound.start + (x - el.getBoundingClientRect().left) / o.scale()
    let taken: PointerEvent | undefined
    const pull = wire(volume, (_, __, up) => {
      const time = at(taken!.clientX)
      const next = lineMoved(sound, duration, time, Math.round((up / full()) * 100) / 100)
      readOut(el, (time - sound.start) * o.scale(), gainAt(volumeLine(next, { from, len }), time - sound.start))
      return next
    }, 'Change volume of sound', (_, dy) => Math.abs(dy) >= RISE)
    let onLine = false
    let waiting = false // for which way it goes
    el.addEventListener('pointerdown', (e) => {
      onLine = e.target === edge
      taken = onLine && e.button === 0 && !o.select.adds(e) && o.select.is('sound', i, lane.file) ? e : undefined
      waiting = !!taken
    })
    el.addEventListener('pointermove', (e) => {
      if (!waiting || e.pointerId !== taken!.pointerId) return
      const [dx, dy] = [Math.abs(e.clientX - taken!.clientX), Math.abs(e.clientY - taken!.clientY)]
      if (dx >= NEAR && dx >= dy) waiting = false
      else if (dy >= RISE && dy > dx) {
        waiting = false
        pull(taken!)
      }
    })
    for (const name of ['pointerup', 'lostpointercapture'] as const) el.addEventListener(name, () => (waiting = false))
    el.addEventListener('dblclick', (e) => {
      const time = Math.round(at(e.clientX) * o.fps) / o.fps
      if (onLine && !(e.target as Element).closest('.grip')) save((a) => pointAdded(a, duration, time), 'Add volume point to sound')
    })
  }

  /** Which volume point has the focus: a new layout draws it anew, and refocus gives it back in the same Lane. */
  const pointWithFocus = () => (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.lane > .point')?.dataset.n
  const refocus = (row: Element | undefined, n: string | undefined) => n !== undefined && row?.querySelector<HTMLElement>(`.point[data-n="${n}"]`)?.focus({ preventScroll: true })
  return { place, grips, pointWithFocus, refocus }
}
