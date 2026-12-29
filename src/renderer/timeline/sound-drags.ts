import type { Lane } from '../viewer/audio'
import type { Audio } from '../viewer/project'
import { playSound } from '../viewer/sounds'
import type { Select } from './select-ui'
import type { SnapPoint } from './snap'
import type { Snapping } from './snapping'
import { faded, slipped, slipRange, trimmed, trimRange, type End } from './sound-edits'

const NEAR = 4 // px: a press that moves less is a click
const GRIPS = [
  ['trim start', 'Drag to trim the start'],
  ['trim end', 'Drag to trim the end'],
  ['fade-grip start', 'Drag to fade in'],
  ['fade-grip end', 'Drag to fade out'],
  ['slip', 'Drag to play another bit of this sound in the same place'],
] as const

/**
 * Trim, fade and slip of a sound by mouse (#99): the handles on its block. A drag shows what it does on the block and is written
 * when it lets go, as one step; Escape, or the OS taking the pointer back, leaves the sound as it was. The keys for the same are
 * commands (select-ui.ts), what each does is sound-edits.ts. Styles: sound-edits.css.
 * scale: px a second takes. end: seconds the film lasts as drawn. hold: the Timeline waits with a new layout while one goes on.
 * free: false while another drag has it. saved: the block stays as the drag left it until its own edit lays the Lanes out.
 */
export function wireSoundDrags(o: { fps: number; scale(): number; end(): number; snapping: Snapping; select: Select; hold(on: boolean): void; free(): boolean; saved(): void }) {
  /** Puts the block of a sound where `a` has it. Its wave is of the whole file and stands still, whatever piece the block shows. */
  const place = (row: HTMLElement, a: Audio, duration: number) => {
    const px = o.scale()
    const { from, len, fadeIn, fadeOut } = playSound(a, duration)
    const [el, remove] = [row.querySelector<HTMLElement>('.lane')!, row.querySelector<HTMLElement>('.remove')!]
    el.style.left = remove.style.left = `${a.start * px}px`
    el.style.width = `${len * px}px`
    const wave = el.querySelector<SVGElement>(':scope > svg')
    if (wave) wave.style.left = `${-from * px}px`
    const sizes = { len, shown: Math.min(len, o.end() - a.start), in: fadeIn, out: fadeOut }
    for (const [name, seconds] of Object.entries(sizes)) el.style.setProperty(`--${name}`, `${seconds * px}px`)
  }

  let cancel: (() => void) | undefined // of the drag going on
  // First, so Escape does nothing else.
  window.addEventListener('keydown', (e) => e.key === 'Escape' && cancel && (e.preventDefault(), e.stopImmediatePropagation(), cancel()), true)

  /** The handles of sound i's block. hit: seconds into its file of its loudest beat, which a slip catches by. */
  const grips = (row: HTMLElement, lane: Lane, i: number, hit: number | undefined) => {
    const el = row.querySelector<HTMLElement>('.lane')!
    const duration = lane.buffer!.duration
    const { buffer: _, error: __, ...sound } = lane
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
    el.append(shade('start'), shade('end'))
    const [least, most] = slipRange(sound, duration)
    for (const [n, [className, title]] of GRIPS.entries()) {
      if (className === 'slip' && most - least < 1e-3) continue // all of the file plays
      const grip = el.appendChild(Object.assign(document.createElement('i'), { className: `grip ${className}`, title }))
      const [change, name] = drags[n]
      let drag: { id: number; x: number; far: boolean; next: Audio; saved?: boolean } | undefined
      grip.addEventListener('pointerdown', (e) => {
        // Shift or Mod adds the sound to what is picked: the block's own press does that.
        if (e.button !== 0 || o.select.adds(e) || !o.free() || !o.select.is('sound', i, lane.file)) return
        e.stopPropagation()
        if (!o.select.has('sound', i)) o.select.click('sound', i, e)
        grip.setPointerCapture(e.pointerId)
        o.hold(true)
        el.focus({ preventScroll: true })
        row.classList.add('held', 'editing')
        drag = { id: e.pointerId, x: e.clientX, far: false, next: sound }
        cancel = () => {
          if (drag) drag.far = false
          grip.releasePointerCapture(e.pointerId)
        }
      })
      grip.addEventListener('pointermove', (e) => {
        if (e.pointerId !== drag?.id || !o.scale()) return
        const dx = e.clientX - drag.x
        drag.far ||= Math.abs(dx) >= NEAR
        if (!drag.far) return
        drag.next = Math.abs(dx) < NEAR ? (o.snapping.end(), sound) : change(dx / o.scale(), e)
        place(row, drag.next, duration)
      })
      grip.addEventListener('pointerup', (e) => {
        if (e.pointerId !== drag?.id) return
        if (!drag.far) o.select.click('sound', i, e) // one of many: now it alone
        else if (JSON.stringify(drag.next) !== JSON.stringify(sound)) drag.saved = o.select.changeSound(i, sound, drag.next, name)
      })
      grip.addEventListener('lostpointercapture', (e) => {
        if (e.pointerId !== drag?.id) return
        const { saved } = drag
        drag = cancel = undefined
        o.snapping.end()
        if (saved) o.saved()
        else place(row, sound, duration)
        row.classList.remove('held', 'editing')
        o.hold(false)
      })
    }
  }
  return { place, grips }
}
