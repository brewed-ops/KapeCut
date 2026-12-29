import { colour, type Kind, type Piece } from './colour'

const CUT = 1000 // characters of one line on screen, as in code-ui.ts
const REST = 0.7 // how far down the panel the line that is written stands
const CATCH_UP = 0.16 // s in which what came in is written out: the pieces come some 12 times a second
const { ceil, max, min } = Math

/** A page as it is written: its text so far, between what the file has before and after that place (an Edit; '' for a whole page). */
export type Writing = { before: string; text: string; after: string }

const paints = Object.fromEntries((['comment', 'word', 'value'] as const).map((k) => {
  const paint = new Highlight()
  CSS.highlights.set(`live-${k}`, paint)
  return [k, paint]
})) as Record<Kind, Highlight>

/**
 * The code that is being written (ADR 0022), over the Code panel: each letter where it goes, in the panel's colours, the view along with it. Lines are folded, so
 * all that is written is seen in a narrow panel. Text only, whatever the page says. Only the lines near the view are in the page.
 */
export function createLiveCode(box: HTMLElement, still: () => boolean) {
  const sheet = box.appendChild(document.createElement('div'))
  let now: Writing | null = null
  let full = ''
  let starts: number[] = []
  let pieces: Piece[] = []
  let [out, pace] = [0, 0] // letters of now.text that are written out, and how many a second at least
  let rows = new Map<number, { el: HTMLElement; ranges: [Highlight, StaticRange][]; whole: boolean }>()
  let tail: HTMLElement[] = [] // the lines after the place of an Edit
  let [y, placed] = [0, 0] // placed: where the sheet was put last
  let [frame, last] = [0, 0]
  let caret: DOMRect | undefined

  const lineAt = (at: number) => {
    let [lo, hi] = [0, starts.length - 1]
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid] <= at) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  const textOf = (from: number, to: number) => full.slice(from, min(to, from + CUT)).replace(/\r?\n$/, '')
  /** Colours a row whose text is that of the page from `from` on. */
  const paint = (el: HTMLElement, from: number, ranges: [Highlight, StaticRange][] = []) => {
    const node = el.firstChild
    const long = node?.nodeValue?.length ?? 0
    let [lo, hi] = [0, pieces.length]
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (pieces[mid].to > from) hi = mid
      else lo = mid + 1
    }
    for (let i = lo; node && i < pieces.length && pieces[i].from < from + long; i++) {
      const { from: a, to: b, kind } = pieces[i]
      const range = new StaticRange({ startContainer: node, startOffset: max(a, from) - from, endContainer: node, endOffset: min(b, from + long) - from })
      paints[kind].add(range)
      ranges.push([paints[kind], range])
    }
    return ranges
  }
  const row = (n: number) => {
    const el = Object.assign(document.createElement('div'), { className: 'ln' })
    el.dataset.n = String(n + 1)
    el.append('')
    return el
  }
  const clear = () => {
    for (const p of Object.values(paints)) p.clear()
    rows = new Map()
    tail = []
    sheet.replaceChildren()
  }
  const draw = (seconds: number) => {
    if (!now) return
    const long = now.text.length
    out = still() ? long : min(long, out + max(pace, (long - out) / CATCH_UP, 60) * seconds)
    const at = now.before.length + Math.floor(out)
    const line = lineAt(at)
    const tall = box.clientHeight
    const room = ceil(tall / 16) + 2 // a line is 16.5 px
    const first = max(0, line - room)
    const known = [...rows.keys()]
    if (known.length && (known.at(-1)! > line || known.at(-1)! < first)) clear() // another place, or far behind
    // All that is measured is measured at once, before or after the page changes: in between, the browser lays the whole panel out for each
    const gone = [...rows.keys()].filter((n) => n < first)
    for (const n of gone) y += rows.get(n)!.el.offsetHeight
    for (const n of gone) {
      const { el, ranges } = rows.get(n)!
      for (const [p, r] of ranges) p.delete(r)
      el.remove()
      rows.delete(n)
    }
    const fresh = !rows.size
    for (let n = fresh ? first : [...rows.keys()].at(-1)!; n <= line; n++) {
      let it = rows.get(n)
      if (!it) {
        it = { el: row(n), ranges: [], whole: false }
        rows.set(n, it)
        sheet.insertBefore(it.el, tail[0] ?? null)
      }
      if (it.whole) continue
      for (const [p, r] of it.ranges) p.delete(r)
      const text = n < line ? textOf(starts[n], starts[n + 1]) : textOf(starts[n], at)
      if (it.el.firstChild!.nodeValue !== text) it.el.firstChild!.nodeValue = text
      it.el.classList.toggle('written', n === line || (!!(now.before || now.after) && starts[n] + text.length > now.before.length))
      it.ranges = paint(it.el, starts[n])
      it.whole = n < line
    }
    const here = rows.get(line)!.el
    if (now.after && !tail.length) {
      // What stands after it: the rest of the line, then the lines that follow
      const from = now.before.length + long
      let n = lineAt(from)
      for (let i = 0, start = from; i < room && start <= full.length; i++, n++) {
        const el = row(n)
        el.firstChild!.nodeValue = textOf(start, starts[n + 1] ?? full.length)
        if (!i) delete el.dataset.n
        if (i || el.textContent) (tail.push(el), sheet.append(el), paint(el, start))
        start = starts[n + 1] ?? Infinity
      }
    }
    const wants = min(0, tall * REST - here.offsetTop - here.offsetHeight)
    y = fresh || still() ? wants : y + (wants - y) * (1 - Math.exp(-seconds / 0.09))
    // The end of what is written, by the page's own layout: a line may be folded
    const node = here.firstChild as Text
    const end = document.createRange()
    end.setStart(node, max(0, node.length - 1))
    end.setEnd(node, node.length)
    const mark = node.length ? [...end.getClientRects()].at(-1) : undefined
    const r = here.getBoundingClientRect()
    const by = y - placed // the sheet moves after it is measured
    caret = mark ? new DOMRect(mark.right, mark.top + by, 0, mark.height) : new DOMRect(r.left + 44, r.top + by, 0, r.height)
    sheet.style.transform = `translateY(${(placed = y).toFixed(2)}px)`
    if (out < long || Math.abs(wants - y) > 0.5) wake()
  }
  const wake = () => {
    if (frame) return
    frame = requestAnimationFrame((t) => {
      frame = 0
      const seconds = min(0.05, max(0, t - last) / 1000)
      last = t
      draw(seconds)
    })
  }
  new ResizeObserver(() => now && wake()).observe(box)

  return {
    /** Shows this. More of the same text goes on from where it is; within: seconds in which all of it is written out. */
    show(next: Writing, within?: number) {
      const same = !!now && next.before === now.before && next.after === now.after && next.text.startsWith(now.text)
      if (same && next.text.length === now!.text.length) return
      if (!same) (clear(), ([out, y] = [0, 0]))
      now = next
      full = next.before + next.text + next.after
      starts = [0]
      for (let i = full.indexOf('\n'); i >= 0; i = full.indexOf('\n', i + 1)) starts.push(i + 1)
      try {
        pieces = [...colour(full)]
      } catch (e) {
        pieces = [] // it still shows, plain
        console.warn('[kapecut] Code colouring stopped:', e)
      }
      pace = within ? next.text.length / within : 0
      if (!same) last = performance.now()
      box.hidden = false
      wake()
    },
    /** Nothing of it is left. */
    hide() {
      if (!now) return
      now = null
      caret = undefined
      cancelAnimationFrame(frame)
      frame = 0
      clear()
      box.hidden = true
    },
    /** All that came is written out. */
    done: () => !now || out >= now.text.length,
    /** Where the last letter is in the window. */
    caret: () => caret,
  }
}
