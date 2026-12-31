import { clipName } from '../viewer/clip-name'
import { $ } from '../dom'
import { fileOf, type SceneEntry } from '../viewer/strips'
import type { StartDrag } from './drag'
import type { EdgeDrag } from './edge-drag'
import type { Select } from './select-ui'
import { only, placeIn } from './selection'
import { carried, edgeScroll, gapFor, placeAfter, placeOf } from './strip-place'

type Row = { file: string; start: number; end: number; off?: boolean }

/**
 * Carrying a clip along the Timeline to another place in the film (docs/design/editor-by-hand.md, 4). The clip follows the
 * pointer, the others open a gap of just its length where it would land, and a line says which place that is. Near a side
 * of the view the Timeline scrolls. Let go, the film has the new order as one step of Undo, and what was on screen stays there.
 * Begin one from a press on the track; Escape and all else of a drag is drag.ts. Styles: strip-drag.css.
 */
export function wireStripDrag(o: { track: HTMLElement; scroll: HTMLElement; strips: HTMLElement; drag: StartDrag; edges: Pick<EdgeDrag, 'show'>; select: Select; scenes(): SceneEntry[]; time(): number; scale(): number; pause(): void; /** The Timeline is to be laid out when the drag is over. */ layout(): void }) {
  const { track, scroll, strips, select } = o
  const gap = $('strip-gap')
  const block = (j: number) => strips.children[j] as HTMLElement | undefined
  // Where the blocks showed as the last one was let go, and the order they are drawn in next: from there they glide to their places.
  let left: { at: number[]; files: string[]; place: (j: number) => number } | undefined

  return {
    /** The Timeline was laid out anew. */
    laid() {
      if (!left || left.files.length !== strips.children.length || left.files.some((file, j) => block(left!.place(j))?.dataset.file !== file)) return
      const was = left
      left = undefined
      const x = track.getBoundingClientRect().left
      const blocks = was.at.map((_, j) => block(was.place(j))!)
      const by = blocks.map((el, j) => was.at[j] - (el.getBoundingClientRect().left - x))
      blocks.forEach((el, j) => (el.style.translate = Math.abs(by[j]) > 0.5 ? `${by[j]}px` : ''))
      strips.getBoundingClientRect() // they stand where they were let go, then go home
      strips.classList.add('landing')
      for (const el of blocks) el.style.translate = ''
    },
    /** click: it never moved. */
    start(e: PointerEvent, i: number, rows: readonly Row[], click: (e: PointerEvent) => void) {
      left = undefined
      strips.classList.remove('landing')
      const [before, on] = [o.scenes(), rows.filter((r) => !r.off)]
      const grab = e.clientX - track.getBoundingClientRect().left - rows[i].start * o.scale() // px into the clip
      let to = i
      let at: PointerEvent | undefined // the pointer, once it is a drag
      let frame = 0
      const draw = () => {
        if (!at || !o.scale()) return
        const px = o.scale()
        const start = Math.min(Math.max((at.clientX - track.getBoundingClientRect().left - grab) / px, -(rows[i].end - rows[i].start) / 2), rows.at(-1)!.end)
        to = placeOf(rows, i, start - rows[i].start)
        const room = gapFor(rows, i, to)
        for (let j = 0; j < rows.length; j++) if (j !== i) block(j)!.style.translate = room.shift(j) ? `${room.shift(j) * px}px` : ''
        block(i)!.style.translate = `${(start - rows[i].start) * px}px`
        gap.hidden = false
        Object.assign(gap.style, { left: `${room.start * px + 2}px`, width: `${Math.max(4, (rows[i].end - rows[i].start) * px - 4)}px`, top: `${strips.offsetTop}px`, height: `${strips.offsetHeight}px` })
        const place = on.findIndex((r) => r === rows[to])
        o.edges.show((room.start + (rows[i].end - rows[i].start) / 2) * px, rows[i].off || place < 0 ? '' : `Place ${place + 1} of ${on.length}`)
      }
      // The pointer may stand still at a side: the view goes on by itself.
      const scrolls = () => {
        frame = requestAnimationFrame(scrolls)
        const view = scroll.getBoundingClientRect()
        const was = scroll.scrollLeft
        scroll.scrollLeft += edgeScroll(at!.clientX - view.left, view.width)
        if (scroll.scrollLeft !== was) draw()
      }
      o.drag(track, e, {
        move(e) {
          if (!at) {
            o.pause()
            strips.classList.add('carrying')
            block(i)!.classList.add('carried')
            frame = requestAnimationFrame(scrolls)
          }
          at = e
          draw()
        },
        drop(who) {
          if (to === i) return false
          const now = o.scenes()
          const [from, into] = [placeIn(before, now, i), placeIn(before, now, to)]
          if (from === undefined || into === undefined) return select.say(`${who} changed the film while you dragged ${clipName(rows[i].file)}, so it was not moved. Look at it, then try again`), false
          // What is on screen stays on screen, wherever its clip goes.
          const scenes = carried(now, from, into)
          const [under, time] = [select.under(), o.time()]
          const seek = under < 0 ? undefined : select.rows(scenes)[placeAfter(from, into, under)].start + time - select.rows()[under].start
          return select.change('Move Scene', { scenes }, [], only('strip', into), seek)
        },
        click,
        end(dropped) {
          cancelAnimationFrame(frame)
          gap.hidden = true
          if (!at) return
          const x = track.getBoundingClientRect().left
          left = { at: rows.map((_, j) => block(j)!.getBoundingClientRect().left - x), files: before.map(fileOf), place: dropped ? (j) => placeAfter(i, to, j) : (j) => j }
          strips.classList.remove('carrying')
          block(i)?.classList.remove('carried')
          if (!dropped) o.layout()
        },
      })
    },
  }
}
