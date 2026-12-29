import { $ } from '../dom'
import { AUDIO_FILE_TYPE } from '../files/files-ui'
import { icon } from '../icons'
import { provide } from '../menus/commands'
import type { wireNotes } from '../notes/notes-ui'
import { peaks, wavePath, type Lane } from '../viewer/audio'
import type { FilmBeat } from '../viewer/events'
import type { FilmPart } from '../viewer/parts'
import type { Audio, Marker } from '../viewer/project'
import { frameAt, frameCount } from '../viewer/project-time'
import { follow, rubberband, rulerTicks, unrubberband, zoomAt, zoomed } from '../viewer/timeline'
import type { createTransport } from '../viewer/transport'
import { wireMarkers } from './markers'
import { wirePartLanes } from './part-lanes'
import type { Catch, SnapPoint } from './snap'
import { wireSnapping } from './snapping'

/** A Strip as the Timeline draws it: start, end in Project time, both its place when it is off. len: seconds it plays. problem: its Scene got shorter than it. */
export type StripView = { file: string; start: number; end: number; len: number; off?: boolean; speed?: number; hold?: number; problem?: string; thumb?: string; error: boolean }
const PLAYHEAD_HALF = 7 // px: half the playhead's widest part, its 12 px head, plus a pixel
const WAVE_PER_SECOND = 50 // waveform buckets per second of audio: sharp enough at the Timeline's usual zooms

// The Timeline: one block per Strip in Project time under a ruler and a lane of Note markers, one lane per Audio
// file under them. Click or drag anywhere seeks (while adding a Note, a drag also picks a span); zoom by the buttons,
// + / - or Ctrl + wheel. Playing or seeking from elsewhere scrolls it to keep the playhead in view.
// Audio lanes move by drag or arrow keys (a Frame a press) and leave by their remove button or Delete; an audio file
// dragged from the Files panel lands at the drop's Frame. What is dragged catches on what is near (snapping.ts). `audio` is project.json's list as the page has it, and the way to change it: `name` is what Undo calls the edit, `hold` the key
// press it came from (the writes of one held key are one step). `marks` is the same for its markers (markers.ts).
type Edits<T> = { list(): T[]; edit(name: string, list: T[], hold?: string): void }
export function wireTimeline(fps: number, tr: ReturnType<typeof createTransport>, audio: Edits<Audio>, marks: Edits<Marker>) {
  const [timeline, labels, scroll, track, ruler, noteLane, strips, lanes, playhead, dropAt] = ['timeline', 'tl-labels', 'tl-scroll', 'tl-track', 'ruler', 'note-lane', 'strips', 'lanes', 'playhead', 'drop-at'].map($)
  const pad = () => parseFloat(getComputedStyle(scroll).paddingLeft) // .tl-scroll pads both sides alike
  const MAX_PPS = 40 * frameCount(1, fps) // zoomed all the way in, a Frame is 40 px wide
  let pps: number | null = null // px per second; null fits the whole Project in view
  let duration = 0
  let list: StripView[] = []
  let waves: { lane: Lane; wave?: { d: string; n: number } }[] = []
  const waveOf = new WeakMap<AudioBuffer, { d: string; n: number }>()
  // A Timeline block's name, and a short Error badge (it must fit a narrow strip).
  const label = (el: HTMLElement, text: string, error: boolean) => {
    el.append(Object.assign(document.createElement('span'), { textContent: text }))
    if (error) el.append(Object.assign(document.createElement('span'), { className: 'badge', textContent: 'Error' }))
  }
  const goTo = (part: FilmPart) => (tr.pause(), tr.seek(part.firstFrame / fps))
  const parts = wirePartLanes(fps, { goTo, changed: () => layout() })
  let film: FilmPart[] = []
  let beats: FilmBeat[] = []
  let now = 0
  let current = -1
  let settles: { i: number; file: string }[] = [] // lanes let go off their rest, springing back across relayouts
  let dropped = -1 // the lane a drop adds, scrolled into view once it is drawn: past the Timeline's cap it lands under the fold (#56)
  // Lanes held by a drag (one per pointer), and whether a layout waits for the last to let go: a relayout would replace
  // a held block, and its pointer capture and drag with it (a save landing mid-drag, #130).
  let lanesHeld = 0
  let layoutPending = false
  // px per second and seconds the Timeline is drawn at: pointers, Notes and the playhead go by what shows, not a layout
  // to come.
  let drawn = 0
  let drawnLength = 0
  let notes: ReturnType<typeof wireNotes> | undefined
  const fit = () => (duration ? Math.max(0, scroll.clientWidth - 2 * pad()) / duration : 0)
  const k = () => drawn

  // All a drag can catch on; of two at one time, the first here names the line. Only what shows: hidden Part Lanes catch nothing.
  const snapPoints = (): SnapPoint[] => {
    const ends = (label: string, of: string, start: number, end: number) => [{ time: start, label: `Start of ${label}`, of }, { time: end, label: `End of ${label}`, of }]
    const all = [
      { time: Math.min(now, duration), label: 'Playhead', of: 'playhead' },
      ...list.filter((s) => !s.off).map((s) => ({ time: s.start, label: s.start ? 'Cut' : 'Start of the film', of: 'cut' })),
      { time: duration, label: 'End of the film', of: 'cut' },
      ...markers.points(),
      ...(parts.shown() ? beats : []).map((b) => ({ time: b.time, label: `Beat: ${b.name}`, of: 'beat' })),
      ...waves.flatMap(({ lane }, i) => (lane.buffer ? ends(lane.file, `sound ${i}`, lane.start, lane.start + lane.buffer.duration) : [])),
      ...(parts.shown() ? film : []).flatMap((p, i) => ends(p.label, `part ${i}`, p.start, p.end)),
    ]
    return all.filter((p) => p.time <= duration)
  }
  const snapping = wireSnapping({ points: snapPoints, scale: k })
  const holdLayout = (on: boolean) => {
    lanesHeld += on ? 1 : -1
    if (lanesHeld || !layoutPending) return
    layoutPending = false
    layout()
  }
  const markers = wireMarkers({
    fps,
    tr,
    list: marks.list,
    // Shown at once: the page's list has it before main wrote it. A drag's own edit is laid out when it lets go.
    edit: (name, list, hold) => (marks.edit(name, list, hold), layout()),
    scale: k,
    end: () => drawnLength,
    snapping,
    held: holdLayout,
  })

  // Each row's name, at the left of the view: beside its row however far the Lanes are scrolled. A Lane of several rows
  // has it at the first, and it stays in view while any of them is.
  let tall: { el: HTMLElement; top: number; room: number }[] = []
  const placeLabels = () => {
    labels.style.translate = `0 ${-scroll.scrollTop}px`
    for (const { el, top, room } of tall) el.style.translate = `0 ${Math.min(Math.max(0, scroll.scrollTop - top), room)}px`
  }
  const drawLabels = () => {
    const top = track.getBoundingClientRect().top
    tall = []
    labels.replaceChildren(
      ...[...track.querySelectorAll<HTMLElement>('[data-lane]')].map((row) => {
        const el = Object.assign(document.createElement('span'), { textContent: row.dataset.lane })
        const r = row.getBoundingClientRect()
        el.style.top = `${r.top - top}px`
        const high = r.height / (Number(row.style.getPropertyValue('--rows')) || 1)
        el.style.height = `${high}px`
        if (high < r.height) tall.push({ el, top: r.top - top, room: r.height - high })
        el.style.setProperty('--lane', `var(--crew-${row.dataset.lane}, var(--accent))`)
        return el
      }),
    )
    placeLabels()
  }
  // Only layout() calls this.
  const drawTimeline = () => {
    const px = (drawn = pps ?? fit())
    drawnLength = duration
    track.style.width = `${duration * px}px`
    ruler.replaceChildren(
      ...rulerTicks(duration, px).map(({ t, label }) => {
        const tick = Object.assign(document.createElement('span'), { textContent: label })
        tick.style.left = `${t * px}px`
        if (t > 0 && (duration - t) * px < 24) tick.className = 'end' // centred, it would hang past the track's end
        return tick
      }),
    )
    strips.replaceChildren(
      ...list.map((s, i) => {
        const el = document.createElement('div')
        el.style.left = `${s.start * px + 2}px`
        el.style.width = `${Math.max(0, (s.end - s.start) * px - 4)}px`
        if (s.thumb) el.style.backgroundImage = `url("${s.thumb}")`
        if (i === current) el.setAttribute('aria-current', 'true')
        label(el, s.file, s.error)
        const changed = s.hold !== undefined ? ['Hold', 'holds one moment'] : (s.speed ?? 1) !== 1 ? [`${s.speed}x`, `at ${s.speed}x speed`] : undefined
        el.title = [s.file, `${s.len.toFixed(2)}s`, changed?.[1], s.off && 'turned off'].filter(Boolean).join(', ') + (s.problem ? `\n${s.problem}` : '')
        if (s.off) {
          // It takes no time in the film: a tab on the cut it stands at, beside the ones that are off there too.
          const before = list.slice(0, i).reverse().findIndex((x) => !x.off)
          el.className = 'off'
          el.style.left = `${s.start * px + ((before < 0 ? i : before) * 14 - 6)}px`
          el.style.width = ''
          el.setAttribute('role', 'img')
          el.setAttribute('aria-label', el.title)
          return el
        }
        const add = (className: string, textContent: string) => el.append(Object.assign(document.createElement('span'), { className, textContent }))
        if (s.problem) add('badge', 'Too short')
        if (changed) add('mark', changed[0])
        add('len', `${s.len.toFixed(2)}s`)
        return el
      }),
    )
    parts.layout(px)
    parts.at(now, duration)
    markers.layout()
    layoutNotes()
    const focused = [...lanes.children].findIndex((row) => row.contains(document.activeElement)) // a relayout keeps it
    lanes.replaceChildren(
      ...waves.map(({ lane, wave }, i) => {
        const row = document.createElement('div')
        row.dataset.lane = 'sound'
        const remove = row.appendChild(Object.assign(document.createElement('button'), { className: 'remove', title: 'Remove from the Timeline (Delete)' }))
        remove.innerHTML = icon('dismiss')
        remove.setAttribute('aria-label', `Remove ${lane.file} from the Timeline`)
        remove.addEventListener('pointerdown', (e) => e.stopPropagation()) // the track would seek
        remove.addEventListener('click', () => removeLane(i, lane.file))
        const el = row.appendChild(laneControl(lane, i))
        const text = lane.error ?? lane.file
        // Starting at or after the video's end it is never heard; it spans the row so it and its error stay visible.
        const late = lane.start >= duration
        const length = late ? duration : (lane.buffer?.duration ?? duration - lane.start) // a bad file runs to the end, so its error shows
        const left = late ? 0 : lane.start * px
        el.style.left = remove.style.left = `${left}px`
        el.style.width = `${length * px}px`
        if (wave && !late)
          el.innerHTML = `<svg viewBox="0 -1 ${wave.n} 2" width="${length * px}" preserveAspectRatio="none" aria-hidden="true"><path d="${wave.d}" /></svg>`
        label(el, late ? `${text} · starts at ${lane.start}s, after the video ends` : text, !!lane.error)
        return row
      }),
    )
    ;(lanes.children[focused]?.querySelector('.lane') as HTMLElement | null)?.focus({ preventScroll: true })
    if (lanes.children[dropped]) {
      lanes.children[dropped].scrollIntoView({ block: 'nearest' })
      dropped = -1
    }
    playhead.style.left = `${Math.min(now, duration) * px}px`
    drawLabels()
  }
  // Moves an Audio lane's row (its block and remove button) by px; 0 takes it back to its start.
  const shiftRow = (row: Element | null | undefined, px: number) => {
    for (const c of row?.children ?? []) (c as HTMLElement).style.translate = px ? `${px}px` : ''
  }
  // Lays the Timeline out anew. A lane let go off its rest (`settles`) starts its new row where the old one shows,
  // mid-spring included, and springs back from there: its own edit lays the Timeline out more than once.
  const layout = () => {
    if (lanesHeld) return void (layoutPending = true)
    const laneAt = (i: number) => lanes.children[i]?.querySelector<HTMLElement>('.lane')
    const shown = settles.map(({ i, file }) => {
      const old = laneAt(i)
      return old?.getAttribute('aria-label') === `${file} start` ? old.getBoundingClientRect().left : undefined
    })
    drawTimeline()
    settles = settles.filter((s, n) => {
      const el = waves[s.i]?.lane.file === s.file ? laneAt(s.i) : null
      const back = shown[n] === undefined || !el ? 0 : shown[n]! - el.getBoundingClientRect().left
      if (Math.abs(back) < 0.5) return false // settled, or laid out without it
      const row = el!.parentElement!
      row.classList.add('held')
      shiftRow(row, back)
      row.getBoundingClientRect() // the spring's start is laid out before it is let go
      row.classList.remove('held')
      shiftRow(row, 0)
      springsOut(el!, s)
      return true
    })
  }
  // Springs lane i back across relayouts from where it shows (replacing any spring it had).
  const settleLane = (i: number, file: string) => {
    const s = { i, file }
    settles = [...settles.filter((x) => x.i !== i), s]
    return s
  }
  // Its spring done (the block's move, not a press's scale), a later edit moves the lane in one step.
  const springsOut = (el: HTMLElement, s: { i: number; file: string }) => {
    el.ontransitionend = (e) => void (e.propertyName === 'translate' && (settles = settles.filter((x) => x !== s)))
  }
  // A lane acts on its index only while the list still has its file there: a re-read may change the list before the
  // lanes are laid out anew.
  const removeLane = (i: number, file: string) => {
    if (audio.list()[i]?.file === file) audio.edit('Remove sound', audio.list().filter((_, j) => j !== i))
  }
  const moveLane = (i: number, file: string, start: number, hold?: string) => {
    settles = settles.filter((s) => s.i !== i) // a key press moves in one step
    start = Math.max(0, start)
    const a = audio.list()[i]
    if (a?.file === file && a.start !== start) audio.edit('Move sound', audio.list().map((a, j) => (j === i ? { ...a, start } : a)), hold)
  }
  let held = '' // the arrow key press going on; a relayout replaces the lane under it
  // Lane i's start in the list, a save while it was held included; else the start its block was laid out at.
  const listedStart = (i: number, lane: Lane) => {
    const a = audio.list()[i]
    return a?.file === lane.file ? a.start : lane.start
  }
  // One Audio file's block: a slider over its start, in Frames. Dragging previews by transform and writes on release.
  const laneControl = (lane: Lane, i: number) => {
    const el = Object.assign(document.createElement('div'), { className: 'lane', tabIndex: 0, title: 'Drag or arrow keys to move, Delete to remove' })
    el.setAttribute('role', 'slider')
    el.setAttribute('aria-label', `${lane.file} start`)
    el.setAttribute('aria-valuemin', '0')
    el.setAttribute('aria-valuenow', String(lane.start))
    el.setAttribute('aria-valuetext', `${lane.start.toFixed(2)}s`)
    el.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Delete')
    // over: px the block shows past the Timeline's start (rubber-band), which it springs back from on release. far: it
    // went NEAR px or more, so it is a drag, not a click.
    let drag: { x: number; to: number; over: number; far: boolean } | null = null
    // The one pointer dragging this block (counted in lanesHeld): another on it, or a capture on a child (a pen's other
    // button) bubbling here, is ignored.
    let heldBy: number | null = null
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      e.stopPropagation() // the track would seek
      if (heldBy !== null) return
      el.setPointerCapture(e.pointerId)
      heldBy = e.pointerId
      lanesHeld++
      el.focus({ preventScroll: true })
      const row = el.parentElement!
      // Where the block shows, mid-spring included: held (app.css) stops it there, and the drag carries on from it.
      const live = el.getBoundingClientRect().left - (row.getBoundingClientRect().left + el.offsetLeft)
      row.classList.add('held')
      shiftRow(row, live)
      const shown = lane.start * k() + live // px the block's start shows at
      drag = { x: e.clientX - ((shown < 0 ? unrubberband(shown, pad()) : shown) - lane.start * k()), to: lane.start, over: 0, far: false }
    })
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== heldBy || !k()) return
      const dx = e.clientX - drag.x
      const px = lane.start * k() + dx // where the block's start would be
      // A click (under NEAR px) moves nothing, so a start Claude set between Frames is not snapped by it.
      const from = px / k()
      const length = lane.buffer?.duration
      const near = Math.abs(dx) < NEAR
      const caught = near ? snapping.end() : snapping.catchAt(length ? [from, from + length] : [from], e, { not: (p) => p.of === `sound ${i}`, fits: (by) => from + by > -1e-9 })
      drag.to = near ? lane.start : Math.max(0, !caught ? frameAt(from, fps) / fps : caught.edge ? caught.point.time - length! : caught.point.time)
      drag.over = !near && !caught && px < 0 ? rubberband(px, pad()) : 0
      drag.far ||= !near
      shiftRow(el.parentElement, (drag.to - lane.start) * k() + drag.over)
    })
    el.addEventListener('pointerup', (e) => {
      // Nothing to write (a click, or let go where the list has it): it springs back below.
      if (!drag || e.pointerId !== heldBy || !drag.far || drag.to === listedStart(i, lane)) return
      moveLane(i, lane.file, drag.to)
      if (listedStart(i, lane) !== drag.to || audio.list()[i]?.file !== lane.file) return // refused: it springs back below
      // Moved: this block holds where it shows until its own edit lays the lanes out anew (after saveAudio's await,
      // with whatever came meanwhile: loadLanes never rejects), and past the start the new block springs back from
      // there. A layout held back by the drag is dropped: run now, it would jump the block back to its old start.
      if (drag.over) settleLane(i, lane.file) // moveLane dropped any spring it had
      drag = null
      layoutPending = false
    })
    el.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId !== heldBy) return
      heldBy = null
      snapping.end()
      el.parentElement?.classList.remove('held')
      // Off its rest (refused, rubber-banded, let go where it is): a layout during its spring starts the new block where
      // it shows. Settled with no layout, the spring is done.
      if (drag && Math.abs(el.getBoundingClientRect().left - (el.parentElement!.getBoundingClientRect().left + el.offsetLeft)) >= 0.5) {
        springsOut(el, settleLane(i, lane.file))
      }
      if (drag) shiftRow(el.parentElement, 0) // springs back from where it shows
      drag = null
      holdLayout(false)
    })
    el.addEventListener('keydown', (e) => {
      // The list's start, not this block's: a held key presses again before the lanes are laid out anew.
      const start = audio.list()[i]?.start ?? lane.start
      if (!e.repeat) held = crypto.randomUUID()
      // The Frame before or after the start (a start between Frames goes to the nearest one that way).
      if (e.key === 'Delete') removeLane(i, lane.file)
      else if (e.key === 'ArrowLeft') moveLane(i, lane.file, (frameCount(start, fps) - 1) / fps, held)
      else if (e.key === 'ArrowRight') moveLane(i, lane.file, (frameAt(start, fps) + 1) / fps, held)
      else return
      e.preventDefault()
      e.stopPropagation() // not the transport's Frame step
    })
    return el
  }
  // A marker per Note at its time, a bar across a span; clicking one jumps to its Note.
  const layoutNotes = () => {
    if (span && !notes?.picksSpan()) ((span = null), snapping.end()) // Escape or N left it: the rest of the drag only seeks
    const px = k()
    noteLane.replaceChildren(
      ...(notes?.markers() ?? []).map(({ n, done, start, end, draft }) => {
        const [a, b] = [start, end ?? start].map((t) => Math.min(t, drawnLength) * px) // a Note past the end waits at it
        const el = Object.assign(document.createElement('button'), { className: end === undefined ? 'marker' : 'span', textContent: String(n) })
        el.classList.toggle('done', done)
        el.classList.toggle('draft', !!draft)
        el.style.left = `${a}px`
        if (end !== undefined) el.style.width = `${b - a}px`
        el.setAttribute('aria-label', `Note ${n}${end === undefined ? '' : ', span'}${done ? ', done' : ''}`)
        el.addEventListener('pointerdown', (e) => e.stopPropagation()) // the track would seek to the click, not the Note
        el.addEventListener('click', () => (tr.pause(), tr.seek(start)))
        return el
      }),
    )
  }
  const zoom = (by: number | null, at?: number) => {
    // Dropped, like a seek: the pointer belongs to the drag, and the scroll needs a layout that waits for it.
    if (lanesHeld) return
    const [from, left] = [k(), scroll.scrollLeft] // read before the relayout clamps the scroll
    pps = by === null ? null : zoomed(pps, by, fit(), MAX_PPS)
    settles = [] // the lanes move to the new zoom in one step
    layout()
    const x = at === undefined ? undefined : at - scroll.getBoundingClientRect().left
    // Under the pointer the time stays put; else the playhead goes to the middle.
    scroll.scrollLeft = x === undefined || !from ? now * k() + pad() - scroll.clientWidth / 2 : zoomAt(x, left, from, k(), pad())
  }
  const refit = () => {
    if (pps !== null && pps <= fit()) pps = null // the view outgrew this zoom: fit, so the track still fills it
    layout()
  }
  let dragX: number | null = null // cursor x while dragging on the Timeline, else null
  let clipX: number | null = null // cursor x of a press on a Part's clip, until it has moved NEAR px (then it is a drag)
  // While adding a Note: the time and screen x a drag started at, what it caught on there, whether it has moved NEAR px (else
  // a click), and the first and last Frame it covers.
  let span: { from: number; x: number; caught?: Catch; far: boolean; frames: [number, number] } | null = null
  const NEAR = 4
  const timeAt = (x: number) => {
    const r = scroll.getBoundingClientRect()
    x = Math.min(Math.max(x, r.left), r.right) // past an edge, the playhead waits at that edge while the view scrolls
    return (x - track.getBoundingClientRect().left) / k()
  }
  const seekAt = (x: number) => {
    if (!k()) return // no length or no room: every x would be time 0 / 0
    tr.pause()
    tr.seek(frameAt(timeAt(x), fps) / fps) // seek lands on a Frame
  }
  // Not the playhead: it goes along with the pointer.
  const inSpan = { not: (p: SnapPoint) => p.of === 'playhead' }
  // The span's drag is at x now: the Frames it covers, each end up to what it caught on. The picture is the Frame at the end that moves.
  const spanTo = (x: number, e: PointerEvent) => {
    if (!span || !k()) return
    const time = Math.min(Math.max(timeAt(x), 0), duration)
    const caught = snapping.catchAt([time], e, inSpan)
    const [from, to] = [{ time: span.from, caught: span.caught }, { time, caught: caught ?? undefined }]
    const right = time >= span.from
    const [a, b] = right ? [from, to] : [to, from]
    const last = frameCount(duration, fps) - 1
    const first = Math.min(Math.max(0, frameAt(a.caught?.point.time ?? a.time, fps)), last)
    const end = Math.min(b.caught ? frameCount(b.caught.point.time, fps) - 1 : frameAt(b.time, fps), last)
    span.frames = [first, Math.max(first, end)]
    const frame = span.frames[right ? 1 : 0]
    if (frame !== tr.frame) tr.seek(frame / fps)
    notes?.spanDraft(...span.frames)
  }

  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    track.setPointerCapture(e.pointerId)
    track.classList.add('held') // held (app.css): the playhead is at the pointer at once, mid-settle too
    // A press on a Part goes to its start; while adding a Note it picks the time under the pointer, as anywhere else.
    const part = notes?.picksSpan() ? undefined : parts.partAt(e.target)
    if (part) (goTo(part), (clipX = e.clientX))
    dragX = e.clientX
    if (!part) seekAt(e.clientX)
    if (notes?.picksSpan() && k()) span = { from: Math.max(0, timeAt(e.clientX)), x: e.clientX, caught: snapping.find([timeAt(e.clientX)], e, inSpan), far: false, frames: [tr.frame, tr.frame] }
  })
  track.addEventListener('pointerup', () => {
    if (span?.far) notes?.spanDone(...span.frames)
    else if (span) notes?.spanCancel() // a click only seeks
    span = null
  })
  track.addEventListener('lostpointercapture', () => {
    if (span) notes?.spanCancel() // taken back by the OS before pointerup
    dragX = clipX = span = null
    snapping.end()
    track.classList.remove('held')
    playhead.style.translate = '' // springs back to the end it was pulled past
  })
  track.addEventListener('pointermove', (e) => {
    if (dragX === null || (clipX !== null && Math.abs(e.clientX - clipX) < NEAR)) return
    clipX = null
    // Past an edge, moving further out scrolls by as much as the cursor moved, so off-screen time is reachable.
    const r = scroll.getBoundingClientRect()
    const dx = e.clientX - dragX
    dragX = e.clientX
    if (e.clientX > r.right) scroll.scrollLeft += Math.max(0, Math.min(dx, e.clientX - r.right)) // only the part past the edge
    else if (e.clientX < r.left) scroll.scrollLeft += Math.min(0, Math.max(dx, e.clientX - r.left))
    seekAt(e.clientX)
    // Past an end of the Timeline that is in view, the playhead (waiting at the first or last Frame) follows a little,
    // held back the further it goes. Its line and head stay inside the view's padding, so it never widens what the view
    // scrolls.
    const t = track.getBoundingClientRect()
    const past = (e.clientX > t.right && t.right <= r.right) || (e.clientX < t.left && t.left >= r.left)
    const rest = t.left + tr.time * k()
    // Room up to the padding's far edge, or the view's edge when less of the padding is in view.
    const room = (e.clientX > t.right ? Math.min(t.right + pad(), r.right) - rest : rest - Math.max(t.left - pad(), r.left)) - PLAYHEAD_HALF
    playhead.style.translate = past ? `${rubberband(e.clientX - rest, Math.max(0, room))}px` : ''
    if (span && (span.far ||= Math.abs(e.clientX - span.x) >= NEAR)) spanTo(e.clientX, e)
  })
  $('zoom-in').addEventListener('click', () => zoom(2))
  $('zoom-out').addEventListener('click', () => zoom(0.5))
  $('zoom-fit').addEventListener('click', () => zoom(null))
  // An audio file from the Files panel over the Timeline: an amber line marks the Frame it would start at.
  const dropTime = (x: number) => Math.min(Math.max(0, frameAt((x - track.getBoundingClientRect().left) / k(), fps) / fps), tr.end)
  // Where a sound dropped now would start: its length is not known yet, so only its start catches, and never where it is not heard.
  const dropStart = (e: DragEvent) => {
    const time = Math.max(0, (e.clientX - track.getBoundingClientRect().left) / k())
    return snapping.catchAt([time], e, { fits: (by) => time + by <= tr.end })?.point.time ?? dropTime(e.clientX)
  }
  const endDrop = () => ((dropAt.hidden = true), snapping.end(), timeline.classList.remove('dropping'))
  scroll.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes(AUDIO_FILE_TYPE) || !k()) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    dropAt.hidden = false
    dropAt.style.left = `${dropStart(e) * k()}px`
    timeline.classList.add('dropping')
  })
  scroll.addEventListener('dragleave', (e) => !scroll.contains(e.relatedTarget as Node | null) && endDrop())
  document.addEventListener('dragend', endDrop) // dropped elsewhere, or Esc
  scroll.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.getData(AUDIO_FILE_TYPE)
    const start = k() ? dropStart(e) : 0
    endDrop()
    if (!file || !k()) return
    e.preventDefault()
    e.stopPropagation() // not a drop of files from disk
    dropped = audio.list().length
    audio.edit('Add sound', [...audio.list(), { file, start, volume: 1 }])
  })
  scroll.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return
      e.preventDefault() // the Timeline's zoom, not a scroll (the page itself never zooms, #52)
      zoom(2 ** (-e.deltaY / 100), e.clientX) // a wheel notch (100) doubles or halves; a trackpad pinch's small steps zoom smoothly
    },
    { passive: false },
  )
  provide({ 'zoom-in': { run: () => zoom(2) }, 'zoom-out': { run: () => zoom(0.5) }, 'zoom-fit': { run: () => zoom(null) } })
  scroll.addEventListener('scroll', placeLabels)
  labels.parentElement!.addEventListener('wheel', (e) => !scroll.contains(e.target as Node) && (scroll.scrollTop += e.deltaY), { passive: true }) // over the names
  new ResizeObserver(refit).observe(scroll)

  return {
    layoutNotes,
    /** Where a Part's clip is in the window (part-lanes.ts). */
    clipBox: parts.clipBox,
    /** The Notes whose markers the lane shows and whose drags pick spans. */
    showNotes(n: ReturnType<typeof wireNotes>) {
      notes = n
      layoutNotes()
    },
    /** New Scene lengths, thumbnails, Parts or beats, after a reload. */
    scenes(next: StripView[], total: number, nextParts: FilmPart[], nextBeats: FilmBeat[]) {
      ;[list, duration, film, beats] = [next, total, nextParts, nextBeats]
      parts.set(film, beats)
      refit()
    },
    /** New Audio files, decoded or failed. The waveform is worked out here once, not on every zoom. */
    lanes(next: Lane[]) {
      waves = next.map((lane) => {
        const { buffer } = lane
        if (!buffer) return { lane }
        // One pass over the samples per decode (a 3 min stereo file is ~16M samples, tens of ms), not per zoom or edit.
        let wave = waveOf.get(buffer)
        if (!wave) {
          const p = peaks(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)), Math.ceil(buffer.duration * WAVE_PER_SECOND))
          waveOf.set(buffer, (wave = { d: wavePath(p), n: p.length }))
        }
        return { lane, wave }
      })
      layout()
    },
    /**
     * The whole film in view with every Lane, for a Replay build. What it returns puts the user's zoom and Lanes back, runs
     * `seek`, and with `whole` the scroll too.
     */
    showAll() {
      const [zoom, left, top] = [pps, scroll.scrollLeft, scroll.scrollTop]
      pps = null
      parts.force(true)
      layout()
      scroll.scrollTop = 0
      return (seek: () => void, whole: boolean) => {
        pps = zoom
        parts.force(false)
        layout()
        seek()
        if (whole) [scroll.scrollLeft, scroll.scrollTop] = [left, top]
      }
    },
    /** Project time t is on screen, in Scene `scene`. */
    at(t: number, scene: number) {
      const moved = t !== now // a redraw at the same time (after a save or an Export) leaves the user's scroll alone
      now = t
      const x = Math.min(t, drawnLength) * k()
      playhead.style.left = `${x}px`
      parts.at(t, duration)
      markers.at(t)
      if (scene !== current) {
        strips.children[current]?.removeAttribute('aria-current')
        strips.children[scene]?.setAttribute('aria-current', 'true')
        current = scene
      }
      // Any move but a drag on the Timeline itself (the cursor holds the playhead there) brings the playhead into view.
      if (moved && dragX === null) scroll.scrollLeft = follow(x + pad(), scroll.scrollLeft, scroll.clientWidth)
    },
  }
}
