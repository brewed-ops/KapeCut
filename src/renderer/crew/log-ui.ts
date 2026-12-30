import { $ } from '../dom'
import { rowsOf, type Line, type Row } from './rows'
import type { Past } from './steps'

// The Crew log's list: what the Crew did (rows.ts) and the steps of the Run that are over (agent/telling-ui.ts), in the order they happened.

const MAX_LINES = 200
const SAME = 10_000 // ms between a step that wrote a file and the save of it

/** A step of the Run. words: the AI's own. wrote: the file that came of it. */
export type StepRow = { text: string; words: string; time: string; at: number; wrote?: string }

let lines: Line[] = []
let steps: StepRow[] = []
let shown: string[] = []
let atEnd = true // scrolled up to read: it stays there
let set = -1 // where it was put: the event of that comes late, when more may be there already
let hand = false // the user has it: the browser scrolls it too, when a new window size leaves less to scroll
const toEnd = () => {
  const scroll = $('crew-lines')
  if (atEnd) (scroll.scrollTop = scroll.scrollHeight), (set = scroll.scrollTop)
}

function rowOf(r: Row | StepRow) {
  const li = document.createElement('li')
  const add = (to: Element, tag: string, text: string) => to.appendChild(Object.assign(document.createElement(tag), { textContent: text })) // a file's name and the AI's words are anyone's: text, never markup
  const dot = (to: Element, member?: string) => {
    const i = add(to, 'i', '')
    if (member) i.style.background = member === 'crew' ? 'var(--dim)' : `var(--crew-${member})`
  }
  if ('member' in r) (dot(li, r.member), add(li, 'b', r.member), (li.title = r.whole))
  else (dot(li), (li.className = 'step'))
  const did = li.appendChild(document.createElement('div'))
  add(did, 'span', r.text)
  if ('words' in r && r.words) add(did, 'q', r.words)
  if ('names' in r && r.names.length) {
    const names = did.appendChild(document.createElement('small'))
    for (const [n, { member, name }] of r.names.entries()) {
      const piece = names.appendChild(document.createElement('span'))
      dot(piece, member)
      piece.append(name)
      if (n < r.names.length - 1) names.append(', ')
    }
  }
  add(li, 'time', r.time)
  return li
}

/** Only rows that are new or different are drawn, so what is there is not read out again. */
function draw() {
  const saves = lines.filter((l) => l.told || !steps.some((s) => s.wrote === l.file && Math.abs(s.at - l.at) < SAME)) // the step says it already
  const rows = [...rowsOf(saves), ...steps].map((r, i) => ({ r, i })).sort((a, b) => a.r.at - b.r.at || a.i - b.i).map(({ r }) => r).slice(-MAX_LINES)
  const keys = rows.map((r) => JSON.stringify(r))
  const list = $('crew-list')
  // The oldest go first once there are too many
  while (shown.length && keys.length && !keys.includes(shown[0])) (shown.shift(), list.firstElementChild?.remove())
  rows.forEach((r, i) => {
    if (shown[i] === keys[i]) return
    const [old, row] = [list.children[i], rowOf(r)]
    if (old) old.replaceWith(row)
    else list.append(row)
  })
  while (list.children.length > rows.length) list.lastElementChild!.remove()
  shown = keys
  $('crew-empty').hidden = rows.length > 0 || !$('tells').hidden
  toEnd()
}

export const crewLog = {
  wire() {
    const scroll = $('crew-lines')
    for (const type of ['wheel', 'pointerdown', 'keydown']) scroll.addEventListener(type, () => (hand = true), { passive: true })
    scroll.addEventListener('scroll', () => {
      if (!scroll.clientHeight || scroll.scrollTop === set) return
      if (hand) atEnd = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 4
      else toEnd()
    })
    scroll.addEventListener('scrollend', () => atEnd && (hand = false))
    new ResizeObserver(toEnd).observe(scroll) // also when its tab comes to the front
  },
  lines: () => lines,
  add(more: Line[]) {
    lines = [...lines, ...more].slice(-MAX_LINES)
    draw()
  },
  /** Takes a line out again: a save the Agent's own line tells now. */
  forget(step: Past) {
    if (!lines.includes(step as Line)) return
    lines = lines.filter((l) => l !== step)
    draw()
  },
  steps(all: StepRow[]) {
    steps = all
    draw()
  },
}
