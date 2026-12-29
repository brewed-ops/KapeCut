import { $ } from '../dom'
import { provide, type Command } from '../menus/commands'
import { whoSince } from '../menus/turn'
import { frameAt } from '../viewer/project-time'
import { fileOf, playStrip, stripOf, type Strip } from '../viewer/strips'
import { adjust, type How } from './adjust'
import type { EdgeDrag } from './edge-drag'
import type { Select } from './select-ui'
import { placeIn } from './selection'
import type { SnapPoint } from './snap'
import type { Edge } from './strip-edits'
import type { TrimFilm } from './trim'

const NAMES = { roll: 'Roll cut', slip: 'Slip Scene', slide: 'Slide Scene' } as const
const HINTS = { roll: 'Drag to roll the cut: one gets longer, the other shorter', slip: 'Drag to slip: other moments in the same place', slide: 'Drag to slide it between its neighbours' } as const
const secs = (s: number) => `${s.toFixed(2)}s`
const change = (s: number) => `${s < 0 ? '-' : '+'}${secs(Math.abs(s))}`

/**
 * Roll, slip and slide (#97): the drag while T, Y or U is held (strip-tool.ts), and the commands for one picked Strip or its
 * picked end. What each does to the Strips is adjust.ts; the pointer is edge-drag.ts. The blocks follow, and the film is written once it
 * is let go. A roll has the Stage show the Frame at the end in hand, a slide the last one before it, a slip the first of what it plays, with
 * that and the last in small pictures over the Strip. Styles: adjust.css.
 */
export function wireAdjust(o: { fps: number; strips: HTMLElement; drag: EdgeDrag; select: Select; film: TrimFilm; scale(): number; layout(): void }) {
  const { fps, strips, drag, select, film } = o
  const find = (how: How, i: number, edge?: Edge) => adjust(how, film.scenes(), select.rows(), i, fps, edge)
  const block = (i: number) => strips.children[i] as HTMLElement | undefined
  /** The Scene times of the first and the last Frame a Strip shows. */
  const ends = (strip: Strip, total: number) => {
    const { from, speed, frames } = playStrip(strip, total, fps)
    return [from, from + ((frames - 1) / fps) * speed] as const
  }

  // The first and the last Frame of a slip. One pair is drawn at a time, then the newest asked for.
  const pop = $('slip-ends')
  type Asked = { scene: number; file: string; times: readonly number[] }
  let asked: Asked | null = null
  let drawing = false
  const showPair = async ({ scene, times }: Asked, urls: string[]) => {
    const figures = [...pop.querySelectorAll('figure')]
    figures.forEach((figure, n) => {
      figure.hidden = n >= times.length
      if (figure.hidden) return
      const img = figure.querySelector('img')!
      img.hidden = !urls[n]
      if (urls[n]) img.src = urls[n]
      figure.querySelector('figcaption')!.textContent = `${times.length === 1 ? 'Held' : n ? 'Last' : 'First'} ${secs(times[n])}`
    })
    await Promise.all(figures.map((f) => f.querySelector('img')!).filter((img) => img.src && !img.hidden).map((img) => img.decode().catch(() => {}))) // its size is known then
    const [at, view] = [block(scene)?.getBoundingClientRect(), strips.closest('.tl-scroll')!.getBoundingClientRect()]
    if (!asked || !at) return
    if (!pop.matches(':popover-open')) pop.showPopover()
    const middle = (Math.max(at.left, view.left) + Math.min(at.right, view.right)) / 2
    pop.style.left = `${Math.max(8, Math.min(middle - pop.offsetWidth / 2, innerWidth - pop.offsetWidth - 8))}px`
    pop.style.top = `${Math.max(8, at.top - pop.offsetHeight - 6)}px`
  }
  const pair = async (next: Asked | null) => {
    asked = next
    if (!next && pop.matches(':popover-open')) pop.hidePopover()
    if (drawing) return
    drawing = true
    try {
      for (let now: Asked | null = null; asked && asked !== now; ) {
        now = asked
        const urls = await film.pictures({ scene: now.scene, file: now.file, sceneTime: now.times[0] }, now.times)
        if (asked && urls.length) await showPair(now, urls)
      }
    } finally {
      drawing = false
    }
  }

  const idle = () => strips.querySelectorAll('.edge.rolls').forEach((el) => el.classList.remove('rolls'))
  // By key and menu: a Frame, or ten with Shift; a held key is one step.
  let hold = ''
  const one = () => {
    const { strip, sound, part } = select.now()
    return strip.length === 1 && !sound.length && !part.length
  }
  const step = (how: How, way: 1 | -1): Pick<Command, 'run'> => ({
    run(_row, e) {
      if (!e?.repeat) hold = crypto.randomUUID()
      const end = select.edge()
      const i = select.now().strip[0]
      const [found, file] = [find(how, i, end?.edge), fileOf(film.scenes()[i])]
      if (typeof found === 'string') return select.say(found)
      const { scenes, by } = found.to(way * (e?.shiftKey ? 10 : 1))
      if (!by) {
        const whole = !found.least && !found.most
        return select.say(how === 'slip' ? `${file} has nothing more to show that way${whole ? ', as all of it plays here. Trim it first, then slip it' : ''}` : `This is as far as the ${how === 'roll' ? 'cut' : 'Scene'} goes that way: a Scene beside it has nothing more to show, or one Frame left`)
      }
      const row = select.rows(scenes)[i]
      const seek = how === 'roll' ? (end?.edge === 'start' ? row.start : row.end - 1 / fps) : how === 'slip' && select.under() !== i ? row.start : undefined
      select.change(NAMES[how], { scenes }, [], select.now(), seek, { hold: e && hold, keepEnd: true })
    },
  })
  const roll = { enabled: () => !!select.edge(), refused: () => select.say('Click one Scene first to slide it. To roll a cut, press Shift+[ or Shift+] to pick it') }
  const slide = { enabled: one, takesKey: () => !select.edge() } // with an end picked the key rolls that cut
  provide({
    'roll-back': { ...step('roll', -1), ...roll },
    'roll-on': { ...step('roll', 1), ...roll },
    'slip-scene-back': { ...step('slip', -1), enabled: one, takesKey: () => !select.busy() }, // [ and ] are a Note's while one is put in
    'slip-scene-on': { ...step('slip', 1), enabled: one, takesKey: () => !select.busy() },
    'slide-back': { ...step('slide', -1), ...slide },
    'slide-on': { ...step('slide', 1), ...slide },
  })

  return {
    idle,
    /** What a drag of Strip i would do, or why it would do nothing; a roll lights both sides of its cut. */
    hint(how: How, i: number, edge: Edge) {
      idle()
      const found = find(how, i, edge)
      if (typeof found === 'string') return found
      if (how === 'roll') found.places.forEach((j, n) => block(j)?.querySelector(`.edge.${n ? 'start' : 'end'}`)?.classList.add('rolls'))
      return how === 'slip' && !found.least && !found.most ? 'All of it plays here: trim it first, then slip it' : HINTS[how]
    },
    /** Begins one from a press on Strip i, for a roll on its end `edge`. click: it never moved. */
    start(how: How, e: PointerEvent, i: number, edge: Edge, click: (e: PointerEvent) => void) {
      const [before, rows, found] = [film.scenes(), select.rows(), find(how, i, edge)]
      if (typeof found === 'string') return select.say(found)
      const { places } = found
      const { start, end } = rows[i]
      const time = how === 'roll' && edge === 'end' ? end : start
      const by = (t: number) => frameAt(t - time + 0.5 / fps, fps) // the nearest
      // Its neighbours' moments stay where they are in the film; the cuts it moves do not, nor what is inside a Scene that slides.
      const goes = (p: SnapPoint) => /^(cut|beat|part)/.test(p.of) && p.time > time - 1e-6 && p.time < (how === 'slide' ? end : time) + 1e-6
      const who = whoSince()
      let last: number | undefined // Frames along, as it is drawn
      const draw = (frames: number, over: number) => {
        const px = o.scale()
        const along = (frames / fps) * px + over
        strips.classList.add('adjusting')
        for (const j of places) {
          const el = block(j)
          if (!el) continue
          const mine = how !== 'slide' || j === i
          el.classList.add(mine ? 'trimming' : 'giving')
          el.classList.toggle('stop', mine && !!over)
          if (how === 'slip') {
            el.classList.add('slipping')
            el.style.translate = over ? `${over}px` : ''
            continue
          }
          const left = rows[j].start * px + (j === places[0] ? 0 : along)
          const right = rows[j].end * px + (j === places.at(-1) ? 0 : along)
          Object.assign(el.style, { left: `${left + 2}px`, width: `${Math.max(4, right - left - 4)}px` })
        }
        for (let j = places[0]; j < places.at(-1)!; j++) if (!places.includes(j)) block(j)!.style.translate = `${along}px` // the tabs of those that are off, on their cut
        if (how !== 'slip') for (const j of places.slice(1)) document.querySelector<HTMLElement>(`#joins > [data-at="${j}"]`)?.style.setProperty('translate', `${along}px`) // and the join there
      }
      drag.start(e, {
        time,
        least: time + found.least / fps,
        most: time + found.most / fps,
        ...(how === 'slide' && { also: end - start }),
        ...(how === 'slip' && { says: (start + end) / 2 }),
        not: (p) => how === 'slip' || goes(p),
        move(t, over) {
          film.pause()
          const frames = by(t)
          const { scenes } = found.to(frames)
          draw(frames, over)
          const shows = (j: number) => ends(stripOf(scenes[j]), rows[j].total!)
          const fresh = frames !== last
          last = frames
          if (how === 'slip') {
            const [first, final] = shows(i)
            const file = fileOf(scenes[i])
            if (fresh) void pair({ scene: i, file, times: first === final ? [first] : [first, final] })
            const was = ends(stripOf(before[i]), rows[i].total!)[0]
            return `${first === final ? secs(first) : `${secs(first)} to ${secs(final)}`}  ${change(first - was)}`
          }
          const later = how === 'roll' && edge === 'start'
          const j = places[later ? 1 : 0]
          if (fresh) film.peek({ scene: j, file: fileOf(scenes[j]), sceneTime: shows(j)[later ? 0 : 1] })
          const long = (n: number) => rows[n].end - rows[n].start
          return how === 'roll' ? `${secs(long(places[0]) + frames / fps)} | ${secs(long(places[1]) - frames / fps)}  ${change(frames / fps)}` : `Starts at ${secs(start + frames / fps)}  ${change(frames / fps)}`
        },
        drop(t) {
          const now = film.scenes()
          const place = now === before ? i : placeIn(before, now, i)
          const again = place === undefined ? '' : find(how, place, edge)
          // The Agent may have saved meanwhile: only the very Strips the drag was about, still side by side, are changed. What an undo the user asked for made of them is.
          const same = typeof again === 'object' && again.places.length === places.length && (who() === 'Undo' || again.places.every((p, n) => JSON.stringify(now[p]) === JSON.stringify(before[places[n]])))
          const next = same && again.to(by(t))
          if (next && next.by === by(t)) return select.change(NAMES[how], { scenes: next.scenes }, [], select.now())
          select.say(`${who()} changed ${fileOf(before[i])} or a Scene beside it while you dragged, so your drag was not saved. Look at it, then try again`)
          return false
        },
        click,
        end(dropped) {
          if (last === undefined) return
          strips.classList.remove('adjusting')
          void pair(null)
          film.peek(null)
          if (!dropped) o.layout()
        },
      })
    },
  }
}
