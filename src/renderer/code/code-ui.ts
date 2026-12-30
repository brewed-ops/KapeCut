import { $, HOLD } from '../dom'
import { onSaved } from '../files/saves'
import { changedLines } from './changed-lines'
import { colour, type Kind, type Piece } from './colour'
import { createLiveCode } from './live-code'

const LINE = 17 // px, the height of a .ln in code.css
const BLOCK = 100 // lines drawn at a time
const CUT = 1000 // characters of one line on screen: a minified library or a picture in a data: URL would stop the page
const BROUGHT = 1.6 // s in which a page that came in all at once is written out
const TRIES = 5 // a file its writer still holds (Windows) is a 500 for a moment

// The colours are drawn over the text (code.css), so the page holds plain text only, whatever the file says.
const paints = Object.fromEntries((['comment', 'word', 'value'] as const).map((k) => {
  const paint = new Highlight()
  CSS.highlights.set(`code-${k}`, paint)
  return [k, paint]
})) as Record<Kind, Highlight>

/** How many columns a line takes in the mono font: a tab is 2 (code.css), a wide letter 2, a cut line's note 24. */
const columns = (line: string) => (line.length > CUT ? CUT + 24 : line.length) + (line.slice(0, CUT).match(/[\t\u1100-\uffff]/g)?.length ?? 0)

/**
 * The Code panel (#71): the file of the Scene on screen, as it is on disk, read only. Only the lines near the view are in
 * the page, a block at a time, so a very long file costs what is looked at.
 */
export function wireCode(urlOf: (file: string) => string) {
  const [panel, name, view, body, problem] = ['code', 'code-file', 'code-text', 'code-lines', 'code-problem'].map($)
  let wanted = '' // the Scene file on screen
  let loads = 0 // a later load wins
  let shown: string | undefined // the file `text` came from
  let text = ''
  let lines: string[] = []
  let starts: number[] = [] // where each line starts in text
  let pieces: Piece[] = []
  let rest: Iterator<Piece> | undefined // the colouring not asked for yet
  let changed = new Set<number>()
  let before: string[] | undefined // the lines before the marks on screen, so two quick saves mark both
  let marked: ReturnType<typeof setTimeout> | undefined
  const note = panel.querySelector<HTMLElement>('.titlebar .note')!
  const own = note.textContent
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const live = createLiveCode($('code-live'), () => calm.matches)
  let writing: { file: string; over?: string; base?: Promise<string>; text: string; saved?: true } | undefined // the page that is written over the one on screen
  let touched = 0 // the first line the last save changed, from 1; 0: none known

  const read = async (file: string) => {
    for (let n = 1; ; n++) {
      const res = await fetch(urlOf(file), { cache: 'no-store' }).catch(() => null)
      if (res?.ok) return res.text()
      if (res?.status === 404) throw new Error(`${file} is not in the Project folder.`)
      if (n === TRIES) throw new Error(`${file} could not be read.`)
      await new Promise((r) => setTimeout(r, 100))
    }
  }

  // The first piece that ends after `at`: they are in order.
  const pieceAt = (at: number) => {
    let [lo, hi] = [0, pieces.length]
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (pieces[mid].to > at) hi = mid
      else lo = mid + 1
    }
    return lo
  }
  const paint = (first: number, rows: Element[]) => {
    const end = starts[first + rows.length] ?? text.length
    while (rest && !(pieces.length && pieces[pieces.length - 1].from >= end)) {
      const next = rest.next()
      if (next.done) rest = undefined
      else pieces.push(next.value)
    }
    let i = pieceAt(starts[first])
    for (const [n, row] of rows.entries()) {
      const node = row.firstChild
      const start = starts[first + n]
      const stop = start + (node?.nodeValue?.length ?? 0)
      while (i < pieces.length && pieces[i].to <= start) i++
      for (let p = i; node && p < pieces.length && pieces[p].from < stop; p++) {
        const { from, to, kind } = pieces[p]
        paints[kind].add(new StaticRange({ startContainer: node, startOffset: Math.max(from, start) - start, endContainer: node, endOffset: Math.min(to, stop) - start }))
      }
    }
  }
  const fill = (block: Element, first: number) => {
    const rows = lines.slice(first, first + BLOCK).map((line, i) => {
      const row = Object.assign(document.createElement('div'), { className: 'ln', textContent: line.slice(0, CUT) })
      row.dataset.n = String(first + i + 1)
      if (line.length > CUT) {
        const more = Object.assign(document.createElement('span'), { className: 'more' })
        more.dataset.more = `+${(line.length - CUT).toLocaleString('en')} characters`
        row.append(more)
      }
      row.classList.toggle('changed', changed.has(first + i))
      return row
    })
    block.append(...rows)
    try {
      paint(first, rows)
    } catch (e) {
      rest = undefined // a file the colouring cannot take still shows, plain
      console.warn('[kapecut] Code colouring stopped:', e)
    }
  }
  // The blocks in view and one either side, drawn once each.
  const draw = () => {
    const size = BLOCK * LINE
    const last = Math.min(body.children.length - 1, Math.floor((view.scrollTop + view.clientHeight) / size) + 1)
    for (let b = Math.max(0, Math.floor(view.scrollTop / size) - 1); b <= last; b++) if (!body.children[b].firstChild) fill(body.children[b], b * BLOCK)
  }
  view.addEventListener('scroll', draw, { passive: true })
  new ResizeObserver(draw).observe(view)

  const show = (file: string, next: string) => {
    const same = shown === file
    if (same && next === text) return
    clearTimeout(marked)
    before = same ? (before ?? lines) : undefined
    const top = same ? view.scrollTop : 0
    ;[shown, text] = [file, next]
    const raw = text.split('\n')
    starts = []
    for (let i = 0, at = 0; i < raw.length; at += raw[i++].length + 1) starts.push(at)
    lines = raw.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
    ;[pieces, rest] = [[], colour(text)]
    for (const p of Object.values(paints)) p.clear()
    changed = before ? changedLines(before, lines) : new Set()
    body.style.setProperty('--columns', String(lines.reduce((most, l) => Math.max(most, columns(l)), 0)))
    body.replaceChildren(
      ...Array.from({ length: Math.ceil(lines.length / BLOCK) }, (_, b) => {
        const block = document.createElement('div')
        block.style.height = `${Math.min(BLOCK, lines.length - b * BLOCK) * LINE}px`
        return block
      }),
    )
    view.scrollTop = top
    if (!same) view.scrollLeft = 0
    const [first] = changed
    touched = first === undefined ? 0 : ([...changed].find(inView) ?? first) + 1
    if (first !== undefined && ![...changed].some(inView)) reveal(first + 1)
    draw()
    marked = setTimeout(() => {
      before = undefined
      changed.clear()
      for (const row of body.querySelectorAll('.changed')) row.classList.remove('changed')
    }, HOLD)
  }
  const load = async (file: string) => {
    const me = ++loads
    let next = ''
    let failed = ''
    try {
      next = await read(file)
    } catch (e) {
      failed = (e as Error).message
    }
    if (me !== loads) return
    problem.textContent = failed
    problem.hidden = !failed
    view.hidden = !!failed
    if (!writing) name.textContent = name.title = file
    panel.hidden = false
    if (failed) {
      shown = undefined
      body.replaceChildren()
    } else show(file, next)
    settle()
  }
  const say = () => {
    panel.toggleAttribute('data-writing', !!writing)
    name.textContent = name.title = writing?.file ?? wanted
    note.textContent = writing ? 'being written' : own
  }
  const drop = () => {
    if (!writing) return
    writing = undefined
    live.hide()
    say()
    if (!wanted) panel.hidden = true // before the first Scene there is no other code
  }
  /** Once a page is written out and saved, and the panel has it, the file is what one sees, at the place where the writing ended. */
  const settle = () => {
    if (!writing?.saved || shown !== writing.file || !live.done()) return
    const from = writing.over === undefined && !changed.size
    drop()
    if (from) (view.scrollTop = view.scrollHeight), draw()
  }
  const put = async (now: NonNullable<typeof writing>, within?: number) => {
    const { text, over } = now
    // An Edit is written at its place in the file as it is; when that is not found, by itself
    const base = over === undefined ? '' : await (now.base ??= read(now.file).catch(() => ''))
    if (now !== writing || text.length < now.text.length) return
    const at = over ? base.indexOf(over) : -1
    live.show({ before: at < 0 ? '' : base.slice(0, at), text, after: at < 0 ? '' : base.slice(at + over!.length) }, within)
  }
  /** Shows a page as it is written: its text so far, and for an Edit the words it takes the place of. */
  const write = (file: string, text: string, over?: string, within?: number) => {
    if (writing?.file !== file || writing.over !== over || !text.startsWith(writing.text)) writing = { file, over, text }
    else writing.text = text
    panel.hidden = false
    say()
    void put(writing, within)
  }
  // On its own, not in the viewer's reload queue: a slow Scene or an Export does not hold the code back.
  onSaved('code', ({ file }) => file === wanted && void load(file))

  const inView = (i: number) => i * LINE >= view.scrollTop && (i + 1) * LINE <= view.scrollTop + view.clientHeight
  /** Scrolls line n (from 1) to the middle of the panel. */
  const reveal = (n: number) => (view.scrollTop = (n - 0.5) * LINE - view.clientHeight / 2)

  // The page holds a part of the file, so Copy and Select all work on the file itself.
  const offset = (node: Node, at: number) => {
    const row = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('.ln')
    if (!row) {
      // Between rows or blocks: the start of the one after it, the end of the file past the last.
      const next = node.childNodes[at] as HTMLElement | undefined
      if (node === body) return starts[at * BLOCK] ?? text.length
      if (node.parentNode === body) return next?.dataset?.n ? starts[Number(next.dataset.n) - 1] : (starts[([...body.children].indexOf(node as Element) + 1) * BLOCK] ?? text.length)
      return body.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING || node.contains(body) && at === 0 ? 0 : text.length
    }
    const i = Number(row.dataset.n) - 1
    const column = node instanceof Text ? at : node === row && !at ? 0 : CUT
    return starts[i] + (column >= CUT ? lines[i].length : Math.min(column, lines[i].length))
  }
  view.addEventListener('copy', (e) => {
    const range = document.getSelection()?.rangeCount ? document.getSelection()!.getRangeAt(0) : undefined
    if (!range || range.collapsed) return
    e.clipboardData?.setData('text/plain', text.slice(offset(range.startContainer, range.startOffset), offset(range.endContainer, range.endOffset)))
    e.preventDefault()
  })
  view.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'a' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
    e.preventDefault()
    document.getSelection()?.selectAllChildren(body)
  })

  /** Where line n (from 1) of the file shown is in the window now, past the panel's edges when scrolled away. */
  const line = (n: number): DOMRect | undefined => {
    if (view.hidden || !lines[n - 1]) return
    const { x, y } = body.getBoundingClientRect()
    return new DOMRect(x, y + (n - 1) * LINE, view.clientWidth, LINE)
  }

  return {
    write,
    /** All of that page is in the folder now. */
    written(file: string) {
      if (writing?.file !== file) return
      writing.saved = true
      const wait = setInterval(() => (writing?.saved ? settle() : clearInterval(wait)), 100)
    },
    /** A page that came in whole is written out quickly, so one sees what came. */
    async bring(file: string) {
      const text = await read(file).catch(() => '')
      if (!text || writing) return
      write(file, text, undefined, BROUGHT)
      this.written(file)
    },
    /** Shows the code of the Scene on the Stage again. */
    drop,
    /** Where the last letter written is, undefined while nothing is being written or it cannot be seen. */
    caret: () => (writing && $('code-live').checkVisibility({ visibilityProperty: true }) ? live.caret() : undefined),
    writing: () => writing?.file,
    /** Scene page `file` is on screen at its own time `sceneTime`; called on every draw. */
    at(file: string, _sceneTime: number) {
      if (file !== wanted) void load((wanted = file))
    },
    /** Scrolls line n (from 1) of the file shown into view. */
    reveal,
    line,
    /** Where the last save changed `file`, its top line when that is not known; undefined while another file is shown. */
    touched: (file: string) => (file === shown && !writing ? line(touched || 1) : undefined),
  }
}
