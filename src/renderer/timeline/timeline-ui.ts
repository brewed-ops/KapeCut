import { clipName } from '../viewer/clip-name'
import { $ } from '../dom'
import { AUDIO_FILE_TYPE } from '../files/files-ui'
import { icon } from '../icons'
import { provide } from '../menus/commands'
import { inTurn } from '../menus/turn'
import type { wireNotes } from '../notes/notes-ui'
import { pathBetween, peaks, peaksBetween, secondsOf, strongestHit, wavePath, type Lane } from '../viewer/audio'
import { WAVE_PER_SECOND } from '../viewer/voices'
import type { OverFilm } from '../viewer/effects'
import type { FilmBeat } from '../viewer/events'
import type { FilmPart } from '../viewer/parts'
import type { Audio, Marker } from '../viewer/project'
import { frameAt, frameCount, frameNear } from '../viewer/project-time'
import { isSoftSound, plainSound, playSound, type Placed } from '../viewer/sounds'
import { follow, rubberband, rulerTicks, unrubberband, zoomAt, zoomed, zoomFrom, zoomPlace } from '../viewer/timeline'
import type { createTransport } from '../viewer/transport'
import { wireAdjust } from './adjust-ui'
import { startDrag, type StartDrag } from './drag'
import { wireEdgeDrag } from './edge-drag'
import { wireJoins, type JoinFilm } from './join-ui'
import { soundRows } from './sound-rows'
import { wireMarkers } from './markers'
import { wireMarquee } from './marquee'
import { speedText, wirePace } from './pace'
import { wireActs } from './acts'
import { wireStretches } from './stretch-lane'
import { wirePartDrag, type SoundsAlong } from './part-drag'
import { partName, type PartEdits } from './part-edits'
import { rowName, wirePartLanes } from './part-lanes'
import { wirePartPoints } from './part-points'
import type { PartMove } from './part-times'
import { NEAR, NO_KEYS } from './press'
import { wireRange } from './range-ui'
import type { Select } from './select-ui'
import { placeIn, type Together } from './selection'
import type { Catch, SnapPoint } from './snap'
import { wireSnapping } from './snapping'
import { wireSoundDrags } from './sound-drags'
import type { Edge } from './strip-edits'
import { wireStripDrag } from './strip-drag'
import { takesWhole, wireStripTool } from './strip-tool'
import { OWN_FILES_TYPE, type PutIn } from '../by-hand/put-in'
import { isVoice, nearestCut } from './film-edits'
import { wireToCome, type Coming } from './to-come'
import { readoutOf, wireTrim, type TrimFilm } from './trim'

/** A Strip as the Timeline draws it: start, end in Project time, both its place when it is off. len: seconds it plays. problem: its Scene got shorter than it. */
type StripView = { file: string; start: number; end: number; len: number; off?: boolean; speed?: number; hold?: number; problem?: string; thumb?: string; error: boolean }
const PLAYHEAD_HALF = 7 // px: half the playhead's widest part, its 12 px head, plus a pixel
const SAYS = 224 // px: room for what a soloed Lane says of the Export

// The Timeline: one block per Strip in Project time under a ruler and a lane of Note markers, one lane per Audio
// file under them. A click anywhere seeks, and a drag on the ruler (while adding a Note, one anywhere picks a span); a drag of a Strip carries it to another place (strip-drag.ts); zoom by the buttons,
// + / - or Ctrl + wheel. Playing or seeking from elsewhere scrolls it to keep the playhead in view.
// Audio lanes move by drag or arrow keys (a Frame a press) and leave by their remove button or Delete; an audio file
// dragged from the Files panel lands at the drop's Frame. What is dragged catches on what is near (snapping.ts). `audio` is project.json's list as the page has it, and the way to change it: `name` is what Undo calls the edit, `hold` the key
// press it came from (the writes of one held key are one step). `marks` is the same for its markers (markers.ts).
// A click picks a Strip or a sound, a drag from free room in a Lane (or anywhere under the ruler with Shift or Mod) all it goes
// around; what is picked, and the commands on it, is `select` (select-ui.ts). Sounds picked together move together.
// Either end of a Strip drags (trim.ts, over edge-drag.ts); `trims` is what that asks of the film.
// The joins between Strips, over their cuts, are join-ui.ts.
// The handles on a sound's block, which trim, fade and slip it, are sound-drags.ts.
type Edits<T> = { list(): T[]; edit(name: string, list: T[], hold?: string): void }
// placed: where a sound is heard, in Project time (sounds.ts).
export function wireTimeline(fps: number, tr: ReturnType<typeof createTransport>, audio: Edits<Audio> & { placed(sound: Audio): Placed[] }, marks: Edits<Marker>, overFilm: Edits<OverFilm> & { open(): void }, select: Select, trims: TrimFilm & Pick<JoinFilm, 'cuts'>, hand: PartEdits, dir: string, put: PutIn, swap: (index: number, what: File[] | string) => unknown) {
  const [timeline, labels, scroll, track, ruler, noteLane, strips, lanes, playhead, dropAt] = ['timeline', 'tl-labels', 'tl-scroll', 'tl-track', 'ruler', 'note-lane', 'strips', 'lanes', 'playhead', 'drop-at'].map($)
  const pad = () => parseFloat(getComputedStyle(scroll).paddingLeft) // .tl-scroll pads both sides alike
  const MAX_PPS = 40 * frameCount(1, fps) // zoomed all the way in, a Frame is 40 px wide
  let pps: number | null = null // px per second; null fits the whole Project in view
  let duration = 0
  let list: StripView[] = []
  let waves: { lane: Lane; wave?: Wave }[] = []
  type Wave = { d: string; p: number[] }
  const waveOf = new WeakMap<object, Wave>()
  /** Seconds a sound plays of its file; undefined while that is not known. */
  const lengthOf = (lane: Lane) => ((seconds) => (seconds === undefined ? undefined : playSound(lane, seconds).len))(secondsOf(lane))
  // A Timeline block's name, and a short Error badge (it must fit a narrow strip).
  const label = (el: HTMLElement, text: string, error: boolean) => {
    el.append(Object.assign(document.createElement('span'), { textContent: text }))
    if (error) el.append(Object.assign(document.createElement('span'), { className: 'badge', textContent: 'Error' }))
  }
  const goTo = (part: FilmPart) => (tr.pause(), tr.seek(part.firstFrame / fps))
  const parts = wirePartLanes(fps, {
    goTo: (part, e) => (goTo(part), part.id ? select.click('part', hand.at(part), e) : select.clear()),
    changed: () => layout(),
    picked: (part) => select.has('part', hand.at(part)),
  })
  let film: FilmPart[] = []
  let beats: FilmBeat[] = []
  let now = 0
  let current = -1
  let settles: { i: number; file: string }[] = [] // lanes let go off their rest, springing back across relayouts
  let dropped = -1 // the lane a drop adds, scrolled into view once it is drawn: past the Timeline's cap it lands under the fold (#56)
  // The drags going on (one that waits for an undo is one too), and whether a layout waits for the last of them: a relayout would
  // replace a held block, and its pointer capture and drag with it (a save landing mid-drag, #130).
  let dragging = 0
  let layoutPending = false
  // px per second and seconds the Timeline is drawn at: pointers, Notes and the playhead go by what shows, not a layout
  // to come.
  let drawn = 0
  let drawnLength = 0
  let tail = 0 // seconds of Scenes that are still to come (to-come.ts): room after the film, no part of it
  let notes: ReturnType<typeof wireNotes> | undefined
  const slider = $('zoom-slider') as HTMLInputElement
  const fit = () => (duration ? Math.max(0, scroll.clientWidth - 2 * pad()) / (duration + tail) : 0)
  const k = () => drawn

  // All a drag can catch on; of two at one time, the first here names the line. Only what shows: hidden Part Lanes catch nothing.
  const snapPoints = (): SnapPoint[] => {
    const ends = (label: string, kind: SnapPoint['kind'], of: string, start: number, end: number): SnapPoint[] => [{ time: start, label: `Start of ${label}`, kind, of }, { time: end, label: `End of ${label}`, kind, of }]
    const all: SnapPoint[] = [
      { time: Math.min(now, duration), label: 'Playhead', kind: 'playhead', of: 'playhead' },
      ...list.filter((s) => !s.off).map((s) => ({ time: s.start, label: s.start ? 'Cut' : 'Start of the film', kind: 'cut' as const, of: 'cut' })),
      { time: duration, label: 'End of the film', kind: 'cut', of: 'cut' },
      ...markers.points(),
      ...(parts.shown() ? beats : []).map((b) => ({ time: b.time, label: `Beat: ${b.name}`, kind: 'beat' as const, of: 'beat' })),
      ...waves.flatMap(({ lane }, i) => (!isVoice(lane) && lengthOf(lane) ? ends(lane.file, 'sound', `sound ${i}`, lane.start, lane.start + lengthOf(lane)!) : [])),
      ...(parts.shown() ? film : []).flatMap((p, i) => ends(p.label, 'part', `part ${p.id ? partName(p) : i}`, p.start, p.end)),
    ]
    return all.filter((p) => p.time <= duration)
  }
  const snapping = wireSnapping({ points: snapPoints, scale: k })
  /** A drag of something on the Timeline (drag.ts): a layout waits for it, and its readout and the line it caught on go with it. */
  const drag: StartDrag = (el, press, kind) => {
    dragging++
    startDrag(el, press, {
      ...kind,
      end(dropped) {
        kind.end(dropped)
        if (--dragging) return // another one has the rest
        snapping.end()
        edges.hide()
        if (!layoutPending) return
        layoutPending = false
        layout()
      },
    })
  }
  const edges = wireEdgeDrag({ fps, track, scroll, snapping, scale: k, drag })
  const pace = wirePace({ fps, select, strips, scroll, pause: () => tr.pause() })
  const trim = wireTrim({ fps, strips, drag: edges, select, film: trims, scale: k, layout: () => (layoutPending = true), setSpeed: pace.setSpeed })
  const adjusts = wireAdjust({ fps, strips, drag: edges, select, film: trims, scale: k, layout: () => (layoutPending = true) })
  const carry = wireStripDrag({ track, scroll, strips, drag, edges, select, scenes: trims.scenes, time: () => tr.time, scale: k, pause: () => tr.pause(), layout: () => (layoutPending = true) })
  const tool = wireStripTool({
    track,
    strips,
    busy: () => dragging > 0,
    hint(tool, end) {
      const i = [...strips.children].findIndex((el) => el.contains(end))
      const s = list[i]
      if (!s || !select.is('strip', i, s.file)) return
      if (takesWhole(tool)) edges.show(((s.start + s.end) / 2) * k(), adjusts.hint(tool, i, 'end'))
      else if (tool === 'roll') edges.show((end.classList.contains('start') ? s.start : s.end) * k(), adjusts.hint(tool, i, edgeOf(end)))
      else edges.show((end.classList.contains('start') ? s.start : s.end) * k(), s.hold !== undefined ? 'A hold has no speed: drag for its length' : `Drag to change speed, ${speedText(s.speed)} now`)
    },
    idle: () => (adjusts.idle(), markEnd()),
  })
  const edgeOf = (el: Element): Edge => (el.classList.contains('start') ? 'start' : 'end')
  const joins = wireJoins({ fps, strips, track, drag: edges, select, film: { scenes: trims.scenes, cuts: trims.cuts, time: () => tr.time }, scale: k, layout: () => (layoutPending = true), adding: () => !!notes?.picksSpan() })
  const soundDrags = wireSoundDrags({ fps, edges, scale: k, end: () => drawnLength, snapping, select, drag, saved: () => (layoutPending = false) })
  const markers = wireMarkers({
    fps,
    tr,
    list: marks.list,
    // Shown at once: the page's list has it before main wrote it. A drag's own edit is laid out when it lets go.
    edit: (name, list, hold) => (marks.edit(name, list, hold), layout()),
    scale: k,
    end: () => drawnLength,
    snapping,
    edges,
    drag,
    say: select.say,
  })

  const stretches = wireStretches({
    fps,
    track,
    list: overFilm.list,
    edit: (name, list, hold) => (overFilm.edit(name, list, hold), layout()),
    open: overFilm.open,
    scale: k,
    end: () => drawnLength,
    edges,
    select,
  })

  const comes = wireToCome($('to-come'), strips)

  const range = wireRange({ fps, tr, edges, drag, key: dir, frames: () => frameCount(duration, fps), scale: k, snapping, adding: () => !!notes?.picksSpan() })

  // Each row's name, at the left of the view: beside its row however far the Lanes are scrolled. A Lane of several rows
  // has it at the first, and it stays in view while any of them is.
  let tall: { el: HTMLElement; top: number; room: number }[] = []
  const placeLabels = (down = scroll.scrollTop) => {
    labels.style.translate = $('loop').style.translate = `0 ${-down}px`
    for (const { el, top, room } of tall) el.style.translate = `0 ${Math.min(Math.max(0, down - top), room)}px`
  }
  const drawLabels = () => {
    const [top, down] = [track.getBoundingClientRect().top, scroll.scrollTop]
    tall = []
    const had = document.activeElement?.closest<HTMLElement>('.switches button')
    const [hadRow, hadKey] = [had?.closest<HTMLElement>('[data-sound]')?.dataset.sound, had?.dataset.key]
    const sounds = [...lanes.children]
    labels.replaceChildren(
      ...[...track.querySelectorAll<HTMLElement>('[data-lane]:not([hidden])')].flatMap((row) => {
        const el = Object.assign(document.createElement('span'), { textContent: rowName(row.dataset.lane!) })
        const r = row.getBoundingClientRect()
        el.style.top = `${r.top - top}px`
        const high = r.height / (Number(row.style.getPropertyValue('--rows')) || 1)
        el.style.height = `${high}px`
        if (high < r.height) tall.push({ el, top: r.top - top, room: r.height - high })
        el.style.setProperty('--lane', `var(--crew-${row.dataset.lane}, var(--accent))`)
        const sound = sounds.indexOf(row)
        // Voices that share a row have one name and one set of switches, at the first of them.
        if (sound >= 0 && sharing(sound)[0] !== sound) return []
        if (sound >= 0) {
          el.dataset.sound = String(sound)
          el.append(laneSwitches(sound))
        }
        return el
      }),
    )
    waves.forEach((_, i) => markLane(i))
    if (had) labels.querySelector<HTMLElement>(`[data-sound="${hadRow}"] [data-key="${hadKey}"]`)?.focus({ preventScroll: true })
    placeLabels(down)
  }
  /** The block that had the focus gets it back after a relayout: the one of the same file, wherever that went, else the one in its place. */
  const refocus = (blocks: Element[]) => {
    const files = (list: Element[]) => list.map((el) => (el as HTMLElement).dataset.file)
    const was = files(blocks)
    const at = blocks.findIndex((el) => el.contains(document.activeElement))
    if (at < 0) return () => -1
    const nth = was.slice(0, at).filter((f) => f === was[at]).length
    return (now: Element[]) => files(now).flatMap((f, i) => (f === was[at] ? [i] : []))[nth] ?? Math.min(at, now.length - 1)
  }
  // What is picked, as it shows and as it is read out. What is drawn may be behind the lists: only what is still there counts.
  const picked = (kind: Together, i: number, file: string | undefined) => select.is(kind, i, file) && select.has(kind, i)
  const mark = () => {
    ;[...strips.children].forEach((el, i) => el.setAttribute('aria-selected', String(picked('strip', i, list[i]?.file))))
    ;[...lanes.children].forEach((row, i) => {
      const lane = waves[i]?.lane
      if (!lane) return
      const on = picked('sound', i, lane.file)
      row.classList.toggle('picked', on)
      const alone = select.solo()
      const solo = alone.includes(i)
      row.classList.toggle('unheard', !!lane.muted || (alone.length > 0 && !solo))
      row.querySelector<HTMLElement>('.solo-says')!.hidden = !solo
      if (isVoice(lane)) for (const piece of row.querySelectorAll('.lane')) piece.setAttribute('aria-pressed', String(on))
      else row.querySelector('.lane')!.setAttribute('aria-valuetext', `${saysOf(lane)}${solo ? ', solo for listening only' : ''}${on ? ', selected' : ''}`)
      markLane(i)
    })
  }
  // The switches of a sound's Lane, under its name (#100). Letters, as editors have them; the words are in the label.
  const SWITCHES = [
    ['muted', 'M', 'Mute', 'not heard, and not in the Export either'],
    ['solo', 'S', 'Solo', 'hear only this one here. For listening only: the Export stays the same'],
    ['locked', 'L', 'Lock', 'nothing moves, changes or removes this sound'],
  ] as const
  let rows: number[] = [] // the row each sound is drawn in (sound-rows.ts)
  /** The sounds in the row of sound i, itself among them. */
  const sharing = (i: number) => rows.flatMap((row, n) => (row === rows[i] ? [n] : []))
  const laneSwitches = (i: number) => {
    const box = Object.assign(document.createElement('div'), { className: 'switches' })
    const own = sharing(i).map((n) => ({ n, file: waves[n].lane.file }))
    const many = own.length > 1 && `the ${own.length} ${isSoftSound(waves[i].lane) ? 'sounds' : 'voices'} in this row`
    for (const [key, letter, word, says] of SWITCHES) {
      const b = box.appendChild(Object.assign(document.createElement('button'), { title: `${word}${many ? ` ${many}` : ''}: ${says}${many ? '. For one of them, click it and use the Sound menu' : ''}` }))
      ;[b.dataset.key, b.dataset.letter] = [key, letter]
      b.setAttribute('aria-label', `${word} ${many || own[0].file}`)
      b.addEventListener('click', () => inTurn(() => own.every(({ n, file }) => select.is('sound', n, file)) && select.lane(own.map(({ n }) => n), key)))
    }
    return box
  }
  /** The switches of the row that sound i is the first of: pressed when all in it are, half when some. */
  const markLane = (i: number) => {
    const solo = select.solo()
    const is = { muted: (n: number) => !!waves[n].lane.muted, locked: (n: number) => !!waves[n].lane.locked, solo: (n: number) => solo.includes(n) }
    for (const b of labels.querySelectorAll<HTMLElement>(`[data-sound="${i}"] button`)) {
      const on = sharing(i).map(is[b.dataset.key as keyof typeof is])
      b.setAttribute('aria-pressed', on.every(Boolean) ? 'true' : on.some(Boolean) ? 'mixed' : 'false')
    }
  }
  // The end of a Strip picked for the keys, with how long the Strip is and how much that changed.
  const markEnd = () => {
    strips.querySelector('.edge.picked')?.classList.remove('picked')
    const on = select.edge()
    const s = on && list[on.at]
    if (!on || !s || s.off || !select.is('strip', on.at, s.file)) return void (dragging || edges.hide())
    strips.children[on.at]?.querySelector(`.edge.${on.edge}`)?.classList.add('picked')
    edges.show((on.edge === 'start' ? s.start : s.end) * k(), readoutOf(s.end - s.start, on.was))
  }
  select.watch(() => (mark(), markEnd(), pace.mark(), parts.mark()))
  /** A sound as it is read out: where it starts, which piece of the file plays, its fades, its volume, and its Lane's mute and lock. */
  const saysOf = (lane: Lane) => {
    const s = (n: number) => `${n.toFixed(2)}s`
    const { from, len, fadeIn, fadeOut } = playSound(lane, secondsOf(lane) ?? Infinity)
    const cut = lane.from !== undefined || lane.to !== undefined
    return [s(lane.start), cut && Number.isFinite(len) && `plays ${s(from)} to ${s(from + len)} of the file`, fadeIn && `fades in for ${s(fadeIn)}`, fadeOut && `fades out for ${s(fadeOut)}`, lane.points ? `${lane.points.length} volume point${lane.points.length === 1 ? '' : 's'}` : lane.volume !== 1 && `volume ${Math.round(lane.volume * 100)}%`, lane.muted && 'muted', lane.locked && 'locked'].filter(Boolean).join(', ')
  }
  let stop = 0 // the Strip Tab goes to; the arrows go on from there
  const focusStrip = (i: number) => {
    const el = strips.children[i] as HTMLElement | undefined
    if (!el) return
    for (const s of strips.children) (s as HTMLElement).tabIndex = s === el ? 0 : -1
    stop = i
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  /** How fast a Strip plays, a press on which asks for another speed. The keyboard has Shift+F. */
  const speedChip = (i: number, s: StripView) => {
    const el = Object.assign(document.createElement('span'), { className: (s.speed ?? 1) === 1 ? 'speed' : 'mark speed', textContent: speedText(s.speed), title: 'Change its speed (Shift+F)' })
    const mine = (e: MouseEvent) => e.button === 0 && !select.adds(e) && !notes?.picksSpan() && select.is('strip', i, s.file)
    el.addEventListener('pointerdown', (e) => mine(e) && e.stopPropagation()) // the track would seek
    el.addEventListener('click', (e) => {
      if (!mine(e)) return
      if (!select.has('strip', i)) select.click('strip', i, NO_KEYS)
      pace.ask()
    })
    return el
  }
  // Only layout() calls this.
  const drawTimeline = () => {
    const px = (drawn = pps ?? fit())
    slider.value = String(zoomPlace(pps, fit(), MAX_PPS))
    slider.style.setProperty('--to', `${slider.valueAsNumber * 100}%`)
    drawnLength = duration
    const whole = duration + tail
    track.style.width = `${whole * px}px`
    ruler.replaceChildren(
      ...rulerTicks(whole, px).map(({ t, label }) => {
        const tick = Object.assign(document.createElement('span'), { textContent: label })
        tick.style.left = `${t * px}px`
        if (t > 0 && (whole - t) * px < 24) tick.className = 'end' // centred, it would hang past the track's end
        return tick
      }),
    )
    const onStrip = refocus([...strips.children])
    stop = Math.max(0, Math.min(stop, list.length - 1))
    strips.replaceChildren(
      ...list.map((s, i) => {
        const el = document.createElement('div')
        el.style.left = `${s.start * px + 2}px`
        el.style.width = `${Math.max(0, (s.end - s.start) * px - 4)}px`
        if (s.thumb) el.style.backgroundImage = `url("${s.thumb}")`
        if (i === current) el.setAttribute('aria-current', 'true')
        el.dataset.file = s.file
        el.setAttribute('role', 'option')
        el.setAttribute('aria-keyshortcuts', 'Enter Delete')
        el.tabIndex = i === stop ? 0 : -1
        el.addEventListener('keydown', (e) => stripKey(e, i, s.file))
        label(el, clipName(s.file), s.error)
        const name = el.querySelector('span')!
        const changed = s.hold !== undefined ? ['Hold', 'holds one moment'] : (s.speed ?? 1) !== 1 ? [speedText(s.speed), `at ${speedText(s.speed)} speed`] : undefined
        el.title = [clipName(s.file), `${s.len.toFixed(2)}s`, changed?.[1], s.off && 'turned off'].filter(Boolean).join(', ') + `\n${s.file}` + (s.problem ? `\n${s.problem}` : '')
        if (s.off) {
          // It takes no time in the film: a tab on the cut it stands at, beside the ones that are off there too.
          const before = list.slice(0, i).reverse().findIndex((x) => !x.off)
          el.className = 'off'
          el.style.left = `${s.start * px + ((before < 0 ? i : before) * 14 - 6)}px`
          el.style.width = ''
          el.setAttribute('aria-label', el.title)
          return el
        }
        name.title = `${el.title}\nHold Y and drag to slip it, U to slide it`
        const add = (className: string, textContent: string) => el.append(Object.assign(document.createElement('span'), { className, textContent }))
        if (s.problem) add('badge', 'Too short')
        if (s.hold !== undefined) add('mark', 'Hold')
        else el.append(speedChip(i, s))
        add('len', `${s.len.toFixed(2)}s`)
        for (const edge of ['start', 'end']) el.append(Object.assign(document.createElement('span'), { className: `edge ${edge}`, title: `Drag to trim the ${edge} of ${clipName(s.file)}${s.hold === undefined ? '. Hold F and drag to change its speed' : ''}. Hold T and drag to roll the cut` }))
        return el
      }),
    )
    const strip = onStrip([...strips.children])
    if (strip >= 0) focusStrip(strip)
    parts.layout(px)
    parts.at(now, duration)
    markers.layout()
    stretches.layout()
    range.layout()
    layoutNotes()
    const onLane = refocus([...lanes.children])
    const onPoint = soundDrags.pointWithFocus()
    rows = soundRows(waves.map(({ lane }) => ({ ...(isVoice(lane) && { shares: isSoftSound(lane) ? ('soft' as const) : ('voice' as const) }), pieces: isVoice(lane) ? audio.placed(lane).map((p) => ({ start: p.start, end: p.start + (p.to ?? 0) - (p.from ?? 0) })) : [] })))
    lanes.style.setProperty('--rows', String(Math.max(1, ...rows.map((row) => row + 1))))
    lanes.replaceChildren(
      ...waves.map(({ lane, wave }, i) => {
        const row = document.createElement('div')
        row.dataset.lane = 'sound'
        row.style.gridArea = `${Math.max(0, rows[i]) + 1} / 1`
        row.classList.toggle('shares', sharing(i)[0] !== i)
        row.dataset.file = lane.file
        row.classList.toggle('muted', !!lane.muted)
        row.classList.toggle('locked', !!lane.locked)
        const remove = row.appendChild(Object.assign(document.createElement('button'), { className: 'remove', title: 'Remove from the Timeline (Delete)' }))
        remove.innerHTML = icon('dismiss')
        remove.hidden = !!lane.locked
        remove.setAttribute('aria-label', `Remove ${lane.file} from the Timeline`)
        remove.addEventListener('pointerdown', (e) => e.stopPropagation()) // the track would seek
        remove.addEventListener('click', () => inTurn(() => removeLane(i, lane.file)))
        if (isVoice(lane)) return drawVoice(row, lane, wave, i, px), row
        const el = row.appendChild(laneControl(lane, i))
        const seconds = secondsOf(lane)
        const play = seconds !== undefined ? playSound(lane, seconds) : undefined
        const silent = play && !play.len // cut to a piece its file does not have
        const text = lane.error ?? (silent ? `${lane.file}: ${play.problem}` : lane.file)
        if (play?.problem) el.title += `\n${play.problem}`
        // Starting at or after the video's end it is never heard; it spans the row so it and its error stay visible.
        const late = lane.start >= duration
        const length = late ? duration : (play?.len || duration - lane.start) // a bad file runs to the end, so its error shows
        const left = late ? 0 : lane.start * px
        el.style.left = remove.style.left = `${left}px`
        el.style.width = `${length * px}px`
        if (wave && play?.len && !late)
          el.innerHTML = waveSvg(wave, seconds! * px)
        label(el, late ? `${text} · starts at ${lane.start}s, after the video ends` : text, !!lane.error || !!silent)
        // Says what solo is where it is on: in the block, or beside one too short for it.
        const says = Object.assign(document.createElement('span'), { className: 'solo-says', textContent: 'Solo: the Export stays the same', hidden: true })
        const [end, room] = [left + length * px, duration * px]
        if (Math.min(end, room) - left >= 320) el.append(says)
        else row.append(says), (says.style.left = `${end + SAYS <= room ? end + 4 : Math.max(0, left - SAYS)}px`)
        if (wave && play?.len && !late) {
          const bucket = seconds! / wave.p.length
          const hit = strongestHit(wave.p, Math.round(play.from / bucket), Math.round((play.from + play.len) / bucket))
          soundDrags.grips(row, lane, i, hit && hit * bucket)
          soundDrags.place(row, lane, seconds!)
          isLong(wave, el)
        }
        return row
      }),
    )
    const focused = lanes.children[onLane([...lanes.children])]
    ;(focused?.querySelector('.lane') as HTMLElement | null)?.focus({ preventScroll: true })
    soundDrags.refocus(focused, onPoint)
    if (lanes.children[dropped]) {
      lanes.children[dropped].scrollIntoView({ block: 'nearest' })
      dropped = -1
    }
    playhead.style.left = `${Math.min(now, duration) * px}px`
    mark()
    comes.place(px)
    joins.layout(list) // it reads where the Strips are, so after all that moves them: each look in between has the page laid out once more
    drawLabels()
    markEnd()
    pace.mark()
    tool.show()
  }
  const waveSvg = (wave: Wave, width: number) => `<svg viewBox="0 -1 ${wave.p.length} 2" width="${width}" preserveAspectRatio="none" aria-hidden="true"><path d="${wave.d}" /></svg>`
  // The wave of an hour is 180,000 steps, for each piece it is cut in. Of a long one only what is in view is drawn, and no finer than the screen shows it.
  const LONG_WAVE = 15_000
  let longs: { svg: SVGSVGElement; block: HTMLElement; p: number[]; drawn: string }[] = []
  const drawLongs = () => {
    if (!longs.length) return
    const view = scroll.getBoundingClientRect()
    const seen = longs.map(({ svg, block }) => [svg.getBoundingClientRect(), block.getBoundingClientRect()] as const) // all read before any is written
    for (const [n, one] of longs.entries()) {
      const [all, block] = seen[n]
      const [from, to] = [Math.max(block.left, view.left - view.width / 2), Math.min(block.right, view.right + view.width / 2)]
      const unit = one.p.length / (all.width || 1) // buckets a px
      const [a, b] = [Math.floor((from - all.left) * unit), Math.min(one.p.length, Math.ceil((to - all.left) * unit))]
      const key = to > from ? `${a} ${b}` : ''
      if (key === one.drawn) continue
      one.drawn = key
      const steps = key ? peaksBetween(one.p, a, b, to - from) : []
      one.svg.querySelector('path')!.setAttribute('d', pathBetween(steps, b))
    }
  }
  const isLong = (wave: Wave | undefined, block: HTMLElement) => {
    const svg = wave && wave.p.length > LONG_WAVE && block.querySelector<SVGSVGElement>(':scope > svg')
    if (svg) longs.push({ svg, block, p: wave.p, drawn: '' })
  }
  let longSoon = 0
  /**
   * A clip's voice (ADR 0017): a block wherever its Scene shows the clip, so it is never at another time than its picture. Its volume has
   * handles; to move or trim it is to move or trim its Scene. Not in the film now, it has no row.
   */
  const drawVoice = (row: HTMLElement, lane: Lane, wave: Wave | undefined, i: number, px: number) => {
    const pieces = audio.placed(lane)
    const soft = isSoftSound(lane)
    const seconds = secondsOf(lane)
    row.hidden = !pieces.length
    row.classList.add('voice')
    const says = Object.assign(document.createElement('span'), { className: 'solo-says', textContent: 'Solo: the Export stays the same', hidden: true })
    const blocks = pieces.length ? pieces : [{ ...lane, start: 0, to: 0 }]
    for (const [n, piece] of blocks.entries()) {
      const el = row.appendChild(Object.assign(document.createElement('div'), { className: 'lane', tabIndex: n ? -1 : 0, title: soft ? `A soft sound in ${clipName(lane.scene!)}. Drag it to move it; it comes along with its clip` : `The voice of a clip in ${clipName(lane.scene!)}. It goes with its picture: move or trim the clip, and it comes along` }))
      el.setAttribute('role', 'button')
      el.setAttribute('aria-label', `${lane.file}, ${soft ? 'a soft sound' : 'the voice of a clip'} in ${clipName(lane.scene!)}`)
      el.setAttribute('aria-keyshortcuts', 'Enter Delete')
      el.style.left = `${piece.start * px}px`
      el.style.width = `${((piece.to ?? 0) - (piece.from ?? 0)) * px}px`
      if (!n) row.querySelector<HTMLElement>('.remove')!.style.left = el.style.left
      const pace = (piece as { pace?: number }).pace ?? 1 // at another speed its times are those of a copy
      if (seconds !== undefined && wave) el.innerHTML = waveSvg(wave, (seconds / pace) * px)
      if (!n || lane.error) label(el, lane.error ?? (soft ? plainSound(lane.file).replace(/-\d+\.wav$/, '') : lane.file), !!lane.error)
      el.addEventListener('keydown', (e) => {
        if (!select.is('sound', i, lane.file)) return
        if (e.key === 'Delete' || e.key === 'Backspace') return void (picked('sound', i, lane.file) || select.click('sound', i, NO_KEYS))
        const moves = e.key === 'ArrowLeft' || e.key === 'ArrowRight'
        if (moves && soft) {
          if (!e.repeat) held = crypto.randomUUID()
          const hold = held
          inTurn(() => {
            const now = audio.placed(audio.list()[i] ?? lane)[n]
            if (now) select.moveSounds(groupOf(i, lane.file), i, (frameNear(now.start, fps) + (e.key === 'ArrowLeft' ? -1 : 1)) / fps, hold, undefined, n)
          })
        } else if (moves) select.moveSounds([i], i, 0)
        else if (e.key === 'Enter') select.click('sound', i, e)
        else return
        e.preventDefault()
        e.stopPropagation()
      })
      // A press picks it; a pull along the Timeline says why it stays.
      let from: number | undefined
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return
        e.stopPropagation() // the track would seek
        if (select.is('sound', i, lane.file)) select.click('sound', i, e)
        el.focus({ preventScroll: true })
        if (soft && !lane.locked) return dragSoft(el, e, lane, i, n)
        if (!lane.locked) from = e.clientX
        el.setPointerCapture(e.pointerId)
      })
      el.addEventListener('pointermove', (e) => {
        if (from === undefined || Math.abs(e.clientX - from) < NEAR) return
        from = undefined
        select.moveSounds([i], i, 0)
      })
      el.addEventListener('lostpointercapture', () => (from = undefined))
      if (seconds === undefined || !wave) continue
      const drawn = { ...piece, buffer: lane.buffer, voice: lane.voice }
      if (pace === 1) soundDrags.grips(row, drawn, i, undefined, audio.list()[i], el) // else its volume goes by key and menu
      soundDrags.place(row, drawn, seconds / pace, el)
      isLong(wave, el)
    }
    row.append(says)
    says.style.left = `${Math.max(0, blocks[0].start * px + 4)}px`
    says.style.maxWidth = `${((blocks[0].to ?? 0) - (blocks[0].from ?? 0)) * px - 8}px` // another voice may come right after
  }
  /** Moves a soft sound (ADR 0039), which stays with the clip it is let go on. n: which of the places it is heard at. */
  const dragSoft = (el: HTMLElement, press: PointerEvent, lane: Lane, i: number, n: number) => {
    const before = audio.list()
    const start = audio.placed(lane)[n]?.start ?? 0
    let to = start
    drag(el, press, {
      move(e) {
        if (!k()) return
        to = Math.min(Math.max(0, frameNear(start + (e.clientX - press.clientX) / k(), fps) / fps), duration - 1 / fps)
        el.style.translate = `${(to - start) * k()}px`
        edges.show(to * k(), readoutOf(to, start), el)
      },
      drop(who) {
        const at = placeIn(before, audio.list(), i)
        if (at === undefined) return select.say(`${who} changed ${lane.file} while you dragged, so it was not moved. Look at it, then try again`), false
        if (to === start || !select.moveSounds([at], at, to, undefined, undefined, n)) return false
        layoutPending = false // its own layout is the one that counts
        return true
      },
      end(dropped) {
        if (!dropped) el.style.translate = ''
      },
    })
  }
  /** px into its row a block rests at. Not offsetLeft: that is a whole number, and half a pixel off would look like a drag to spring back from. */
  const restOf = (block: HTMLElement) => parseFloat(block.style.left) || 0
  // Moves an Audio lane's row (its block and remove button) by px; 0 takes it back to its start.
  const shiftRow = (row: Element | null | undefined, px: number) => {
    for (const c of row?.children ?? []) (c as HTMLElement).style.translate = px ? `${px}px` : ''
  }
  // Lays the Timeline out anew. A lane let go off its rest (`settles`) starts its new row where the old one shows,
  // mid-spring included, and springs back from there: its own edit lays the Timeline out more than once.
  let onLaid = () => {}
  const layout = () => {
    if (dragging) return void (layoutPending = true)
    const laneAt = (i: number) => lanes.children[i]?.querySelector<HTMLElement>('.lane')
    const shown = settles.map(({ i, file }) => {
      const old = laneAt(i)
      return old?.getAttribute('aria-label') === `${file} start` ? old.getBoundingClientRect().left : undefined
    })
    longs = []
    drawTimeline()
    carry.laid()
    drawLongs()
    onLaid()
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
    if (select.is('sound', i, file)) select.removeSound(i)
  }
  /** The sounds that move with lane i: all that are picked, when it is one of them. */
  const groupOf = (i: number, file: string) => (picked('sound', i, file) ? select.now().sound : [i])
  /** Those of them a drag moves: a locked one stays, and a clip's voice, which is where its picture is. */
  const freeOf = (group: readonly number[]) => group.filter((n) => !audio.list()[n]?.locked && !isVoice(audio.list()[n]))
  /** Where the ends of these sounds are, in seconds from `from`. */
  const endsOf = (group: readonly number[], laid: readonly { lane: Lane }[], from = 0) =>
    group.flatMap((n) => {
      const [{ start }, length] = [laid[n].lane, lengthOf(laid[n].lane)]
      return [start - from, ...(length ? [start - from + length] : [])]
    })
  /** The picked sounds, as a drag of picked Parts takes them along. */
  const soundsAlong = (): SoundsAlong | undefined => {
    const [before, laid, places] = [audio.list(), waves, select.now().sound]
    const free = freeOf(places).filter((n) => laid[n])
    if (!free.length) return
    const ends = endsOf(free, laid)
    const rows = free.flatMap((n) => lanes.children[n] ?? [])
    for (const row of rows) row.classList.add('held')
    return {
      own: free.map((n) => `sound ${n}`),
      edges: (by) => ends.map((t) => t + by),
      least: -Math.min(...free.map((n) => laid[n].lane.start)),
      show: (by) => rows.forEach((row) => shiftRow(row, by * k())),
      end() {
        for (const row of rows) (row.classList.remove('held'), shiftRow(row, 0))
      },
      save(by, parts, changes) {
        const now = audio.list()
        const there = (list: readonly number[]) => list.flatMap((n) => placeIn(before, now, n) ?? [])
        const [lead] = there(free)
        if (lead === undefined) hand.save(parts > 1 ? `Move ${parts} Parts` : 'Move Part', changes)
        else select.moveBoth(there(places), lead, now[lead].start + by, parts, changes)
      },
    }
  }
  const moveLane = (i: number, file: string, start: number, hold?: string) => {
    const group = groupOf(i, file)
    settles = settles.filter((s) => !group.includes(s.i)) // a key press moves in one step
    if (audio.list()[i]?.file === file) select.moveSounds(group, i, start, hold)
  }
  // Enter picks the Strip with the focus as a click does, Space still plays. Delete is the Remove command's, for this one.
  const stripKey = (e: KeyboardEvent, i: number, file: string) => {
    if (e.altKey || !select.is('strip', i, file)) return
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (e.key === 'Delete' || e.key === 'Backspace') return void (select.has('strip', i) || select.click('strip', i, NO_KEYS))
    if (by && !select.adds(e)) focusStrip(i + by)
    else if (e.key === 'Enter') select.click('strip', i, e)
    else return
    e.preventDefault()
    e.stopPropagation() // not the transport's Frame step
  }
  let held = '' // the arrow key press going on; a relayout replaces the lane under it
  // One Audio file's block: a slider over its start, in Frames. Dragging previews by transform and writes on release.
  const laneControl = (lane: Lane, i: number) => {
    const laid = waves // as they are drawn: a save during a drag brings others
    const el = Object.assign(document.createElement('div'), { className: 'lane', tabIndex: 0, title: lane.locked ? 'Locked, so it stays as it is. Click L beside its Lane to unlock it' : 'Click to select, drag or arrow keys to move, Delete to remove' })
    el.setAttribute('role', 'slider')
    el.setAttribute('aria-label', `${lane.file} start`)
    el.setAttribute('aria-valuemin', '0')
    el.setAttribute('aria-valuenow', String(lane.start))
    el.setAttribute('aria-valuetext', saysOf(lane))
    el.setAttribute('aria-keyshortcuts', 'Enter ArrowLeft ArrowRight Delete')
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      e.stopPropagation() // the track would seek
      if (select.is('sound', i, lane.file)) {
        if (select.adds(e)) return select.click('sound', i, e)
        if (!select.has('sound', i)) select.click('sound', i, NO_KEYS)
      }
      if (lane.locked) return el.focus({ preventScroll: true })
      const before = audio.list() // the list it begins with
      const all = groupOf(i, lane.file)
      const along = picked('sound', i, lane.file) ? select.now().part : [] // the picked Parts go along
      const group = freeOf(all).filter((n) => laid[n]) // the lanes this drag moves, this one among them
      const rows = () => group.flatMap((n) => lanes.children[n] ?? [])
      const least = lane.start - Math.min(...group.map((n) => laid[n].lane.start)) // so none of them goes before the film starts
      // Every end of every sound that moves can catch, this one's first. off: seconds from this one's start.
      const offs = endsOf([i, ...group.filter((n) => n !== i)], laid, lane.start)
      const mine = new Set([...group.map((n) => `sound ${n}`), ...along.map((n) => `part ${hand.list()[n]}`)])
      el.focus({ preventScroll: true })
      const row = el.parentElement!
      // Where the block shows, mid-spring included: held (app.css) stops it there, and the drag carries on from it.
      const live = el.getBoundingClientRect().left - (row.getBoundingClientRect().left + restOf(el))
      for (const r of rows()) r.classList.add('held')
      shiftRow(row, live)
      const from = least * k()
      const shown = lane.start * k() + live - from // px its start shows at, from the first place it can have
      const off = (shown < 0 ? unrubberband(shown, pad()) : shown) + from - lane.start * k() // px it is off its rest already
      const x = e.clientX + scroll.scrollLeft - off // in the track, so a view that scrolls under the pointer moves it too
      let to = lane.start
      let over = 0 // px the block shows past the Timeline's start (rubber-band), which it springs back from on release
      let far = false
      let move: PartMove | undefined // of those Parts, by `by` seconds
      let by = 0
      drag(el, e, {
        far: (dx) => Math.abs(dx + off) >= NEAR,
        move(e, last) {
          if (!k()) return
          edges.pull(e, last)
          const dx = e.clientX + scroll.scrollLeft - x
          const px = lane.start * k() + dx // where the block's start would be
          // Back where it was it moves nothing, so a start Claude set between Frames is not snapped by it.
          const from = px / k()
          const near = Math.abs(dx) < NEAR
          if (!near && !far && along.length && (move = hand.grabAll(along))) (tr.pause(), parts.hold(true))
          far ||= !near
          const fits = (by: number) => from + by > least - 1e-9 && (!move || move.fits(from + by - lane.start))
          const caught = near ? snapping.end() : snapping.catchAt([...offs.map((off) => from + off), ...(move?.edges(from - lane.start) ?? [])], e, { not: (p) => mine.has(p.of), fits })
          const free = frameAt(from, fps) / fps
          to = near ? lane.start : Math.max(least, caught ? (caught.edge < offs.length ? caught.point.time - offs[caught.edge] : from + caught.by) : move && !move.fits(free - lane.start) ? lane.start + move.near(from - lane.start) : free)
          if (move && to - lane.start !== by) hand.show(move.changes((by = to - lane.start)))
          over = !near && !caught && px < least * k() ? rubberband(px - least * k(), pad()) : 0
          for (const row of rows()) (row.classList.add('held'), shiftRow(row, (to - lane.start) * k() + over)) // held: an earlier drag of it may just have landed
          if (near) edges.hide()
          else edges.show(to * k(), readoutOf(to, lane.start), el)
        },
        /** Moves what the drag had, wherever a save or an undo meanwhile put it in the list. */
        drop(who) {
          const now = audio.list()
          const at = placeIn(before, now, i)
          if (at === undefined) return select.say(`${who} changed ${lane.file} while you dragged, so it was not moved. Look at it, then try again`), false
          if (now[at].start === to) return false // nothing to write
          const places = all.flatMap((n) => placeIn(before, now, n) ?? [])
          settles = settles.filter((s) => !places.includes(s.i))
          if (!(move ? select.moveBoth(places, at, to, along.length, move.changes(by)) : select.moveSounds(places, at, to))) return false
          // This block holds where it shows until its own edit lays the lanes out anew (after saveAudio's await, with whatever
          // came meanwhile: loadLanes never rejects), and past the start the new block springs back from there. A layout held
          // back by the drag is dropped: run now, it would jump the block back to its old start.
          if (over) for (const n of group) settleLane(n, laid[n].lane.file)
          layoutPending = false
          return true
        },
        click: () => select.is('sound', i, lane.file) && select.click('sound', i, NO_KEYS), // one of many: now it alone
        end(dropped) {
          if (move) {
            parts.hold(false)
            if (!dropped) (hand.show(null), hand.hush())
          }
          for (const row of rows()) row.classList.remove('held')
          if (dropped) return
          // Off its rest (refused, rubber-banded, let go where it is): a layout during its spring starts the new block where
          // it shows. Settled with no layout, the spring is done.
          for (const n of group) {
            const row = lanes.children[n]
            const block = row?.querySelector<HTMLElement>('.lane')
            if (!block) continue
            if (Math.abs(block.getBoundingClientRect().left - (row.getBoundingClientRect().left + restOf(block))) >= 0.5) springsOut(block, settleLane(n, laid[n].lane.file))
            shiftRow(row, 0) // springs back from where it shows
          }
        },
      })
    })
    el.addEventListener('keydown', (e) => {
      if (!e.repeat) held = crypto.randomUUID()
      const hold = held
      // From the list's start, not this block's: a held key presses again before the lanes are laid out anew.
      const step = (to: (start: number) => number) => inTurn(() => moveLane(i, lane.file, to(audio.list()[i]?.start ?? lane.start), hold))
      // The Frame before or after the start (a start between Frames goes to the nearest one that way).
      // Delete is the Remove command's, which takes what is picked: this one, unless it is among them.
      if (e.key === 'Delete' || e.key === 'Backspace') return void (picked('sound', i, lane.file) || (select.is('sound', i, lane.file) && select.click('sound', i, NO_KEYS)))
      if (e.key === 'Enter' && select.is('sound', i, lane.file)) select.click('sound', i, e)
      else if (e.key === 'ArrowLeft') step((start) => (frameCount(start, fps) - 1) / fps)
      else if (e.key === 'ArrowRight') step((start) => (frameAt(start, fps) + 1) / fps)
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
  const zoom = (by: number | null, at?: number) => zoomTo(by === null ? null : zoomed(pps, by, fit(), MAX_PPS), at)
  const zoomTo = (next: number | null, at?: number) => {
    // Dropped, like a seek: the pointer belongs to the drag, and the scroll needs a layout that waits for it.
    if (dragging) return
    const [from, left] = [k(), scroll.scrollLeft] // read before the relayout clamps the scroll
    pps = next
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
  // The drag of the playhead, or of a Note's span. Not one of drag.ts: the press seeks already, there is nothing to put back, and Escape is for the Note.
  let scrubs: number | null = null // the pointer that has it: another finger does nothing
  let dragX: number | null = null // cursor x while dragging on the Timeline, else null
  let clipX: number | null = null // cursor x of a press on a Part's clip, until it has moved NEAR px (then it is a drag)
  let locked: FilmPart | null = null // the Part under that press, until it is dragged and says that it cannot be
  // While adding a Note: the time and screen x a drag started at, what it caught on there, whether it has moved NEAR px (else
  // a click), and the first and last Frame it covers.
  let span: { from: number; x: number; caught?: Catch; far: boolean; frames: [number, number] } | null = null
  const partDrag = wirePartDrag({ track, scale: k, snapping, edges, sounds: soundsAlong, clip: (part) => parts.clips().find((c) => c.part.id === part.id && c.part.scene === part.scene)?.el, select, hand, goTo, pause: () => tr.pause(), keepRows: parts.hold, drag })
  const partPoints = wirePartPoints({ fps, box: $('part-lanes'), lanes: parts, edges, hand, select, pause: () => tr.pause() })
  const things = () => [
    ...[...strips.children].map((el, at) => ({ kind: 'strip' as const, at, el, file: list[at]?.file })),
    ...[...lanes.children].flatMap((row, at) => [...row.querySelectorAll('.lane')].map((el) => ({ kind: 'sound' as const, at, el, file: waves[at]?.lane.file }))),
    ...parts.clips().filter(({ part }) => part.id).map(({ part, el }) => ({ kind: 'part' as const, at: hand.at(part), el, file: partName(part) })),
  ].filter((t) => select.is(t.kind, t.at, t.file))
  wireActs(track, select, () => [
    ...[...$('joins').querySelectorAll<HTMLElement>('.join:not(.add)')].map((el) => ({ kind: 'join' as const, at: Number(el.dataset.at), el })),
    ...[...$('stretch-lane').children].map((el, at) => ({ kind: 'effect' as const, at, el })),
    ...things(),
  ])
  const around = wireMarquee({
    track,
    scroll,
    box: $('tl-around'),
    select,
    drag,
    things,
  })
  // A press never gives a Strip the focus, so the arrows still step a Frame; what had it lets go, as for a press anywhere on the track.
  strips.addEventListener('mousedown', (e) => (e.preventDefault(), (document.activeElement as HTMLElement | null)?.blur()))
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
  const inSpan = { not: (p: SnapPoint) => p.kind === 'playhead' }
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
    if (e.button !== 0 || (scrubs !== null && scrubs !== e.pointerId)) return
    hand.hush()
    track.setPointerCapture(e.pointerId)
    const on = e.target as Element
    const i = [...strips.children].findIndex((el) => el.contains(on))
    const strip = i >= 0 && select.is('strip', i, list[i]?.file) ? { i, file: list[i].file, x: e.clientX } : null
    const part = notes?.picksSpan() ? undefined : parts.partAt(on)
    if (!notes?.picksSpan() && !on.closest('#ruler, #marker-lane, #stretch-lane, #note-lane')) {
      const adds = select.adds(e)
      const end = !adds && strip && on.closest('.edge')
      const held = tool.now()
      const click = (e: PointerEvent) => (seekAt(e.clientX), strip && select.is('strip', strip.i, strip.file) && select.click('strip', strip.i, NO_KEYS))
      if (!adds && strip && (takesWhole(held) || (held === 'roll' && end))) return adjusts.start(held, e, strip.i, end ? edgeOf(end) : 'end', click)
      if (end && trim(e, strip.i, edgeOf(end), list[strip.i], click, list[strip.i].hold === undefined ? held : 'trim')) return
      if (adds) return around.start(e, true, () => (strip ? select.click('strip', strip.i, e) : part?.id && select.click('part', hand.at(part), e)))
      const point = parts.pointAt(on)
      if (part?.id && point !== undefined && partPoints.start(e, part, point)) return
      if (part?.id) return partDrag.start(e, part, parts.endAt(on))
      // Free room in a Lane: a click goes there and lets go of what was picked.
      if (!on.closest('#strips, #part-lanes button')) return around.start(e, false, () => (seekAt(e.clientX), select.clear()))
      if (strip) return carry.start(e, strip.i, list, click)
    }
    track.classList.add('held') // held (app.css): the playhead is at the pointer at once, mid-settle too
    // A press on a Part nobody can edit goes to its start and lets go of what was picked, so the Motion panel is about this one; a drag from there scrubs; while adding a Note it picks the time under the pointer, as anywhere else.
    if (part) (goTo(part), select.clear(), (clipX = e.clientX), (locked = part))
    ;[scrubs, dragX] = [e.pointerId, e.clientX]
    if (!part) seekAt(e.clientX)
    if (notes?.picksSpan() && k()) span = { from: Math.max(0, timeAt(e.clientX)), x: e.clientX, caught: snapping.find([timeAt(e.clientX)], e, inSpan), far: false, frames: [tr.frame, tr.frame] }
  })
  track.addEventListener('pointerup', (e) => {
    if (e.pointerId !== scrubs) return
    if (span?.far) notes?.spanDone(...span.frames)
    else if (span) notes?.spanCancel() // a click only seeks
    span = null
  })
  track.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId !== scrubs) return
    if (span) notes?.spanCancel() // taken back by the OS before pointerup
    scrubs = dragX = clipX = span = locked = null
    snapping.end()
    track.classList.remove('held')
    playhead.style.translate = '' // springs back to the end it was pulled past
  })
  track.addEventListener('pointermove', (e) => {
    if (dragX === null || e.pointerId !== scrubs || (clipX !== null && Math.abs(e.clientX - clipX) < NEAR)) return
    clipX = null
    if (locked) (hand.locked(locked), (locked = null))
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
  slider.addEventListener('input', () => zoomTo(zoomFrom(slider.valueAsNumber, fit(), MAX_PPS)))
  slider.addEventListener('keydown', (e) => e.key.startsWith('Arrow') && e.stopPropagation()) // the slider's own, not a Frame on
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
  // Clips and photos, from the Library or right from a folder, go in between two others: the line stands at the cut they would go in at (ADR 0031).
  const isOwn = (e: DragEvent) => !!e.dataTransfer?.types.some((t) => t === OWN_FILES_TYPE || t === 'Files')
  const cutAt = (e: DragEvent) => nearestCut(select.rows(), Math.max(0, (e.clientX - track.getBoundingClientRect().left) / k()))
  /** The Strip whose clip a drop with Alt swaps for the one that is dragged; -1: none. */
  const swapped = (e: DragEvent) => (e.altKey ? [...strips.children].indexOf((e.target as Element).closest('#strips > *')!) : -1)
  timeline.addEventListener('dragover', (e) => {
    if (!isOwn(e) || !k()) return
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'copy'
    dropAt.hidden = false
    const over = swapped(e)
    dropAt.style.left = `${(over >= 0 ? select.rows()[over].start : cutAt(e).time) * k()}px`
    timeline.classList.add('dropping')
  })
  timeline.addEventListener('dragleave', (e) => !timeline.contains(e.relatedTarget as Node | null) && endDrop())
  timeline.addEventListener('drop', (e) => {
    if (!isOwn(e) || !k()) return
    const [index, cut, own, files] = [swapped(e), cutAt(e), e.dataTransfer!.getData(OWN_FILES_TYPE), [...e.dataTransfer!.files]]
    endDrop()
    if (!own && !files.length) return
    e.preventDefault()
    e.stopPropagation() // the window would only copy them in
    if (index >= 0) return void swap(index, own ? (JSON.parse(own) as string[])[0] : files)
    void (own ? put.own(JSON.parse(own), cut) : put.disk(files, cut))
  })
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
    inTurn(() => {
      dropped = audio.list().length
      select.addSound(file, start)
    })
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
  scroll.addEventListener('scroll', () => (placeLabels(), longs.length && (longSoon ||= requestAnimationFrame(() => ((longSoon = 0), drawLongs())))))
  // A switch that gets the focus by key may be of a Lane under the fold.
  labels.addEventListener('focusin', (e) => {
    const i = (e.target as HTMLElement).closest<HTMLElement>('[data-sound]')?.dataset.sound
    if (i === undefined) return
    const left = scroll.scrollLeft
    lanes.children[Number(i)]?.scrollIntoView({ block: 'nearest' })
    scroll.scrollLeft = left // the time in view stays
  })
  labels.parentElement!.addEventListener('wheel', (e) => !scroll.contains(e.target as Node) && (scroll.scrollTop += e.deltaY), { passive: true }) // over the names
  new ResizeObserver(refit).observe(scroll)

  return {
    layoutNotes,
    /** The joins, for the Effects tab. */
    joins,
    scale: k,
    /** What Loop and an Export of the range go by (range-ui.ts). */
    range,
    snapping,
    /** Where a Part's clip is in the window (part-lanes.ts). */
    clipBox: parts.clipBox,
    /** Its blocks as they are laid out, for the Crew to carry (#118), and who is told when they are laid out anew. */
    laid: () => ({
      held: dragging > 0,
      px: k(),
      track,
      strips: [...strips.children] as HTMLElement[],
      parts: parts.clips(),
      sounds: waves.flatMap(({ lane }, i) => {
        const el = isVoice(lane) ? null : lanes.children[i]?.querySelector<HTMLElement>('.lane')
        return el ? [{ sound: lane, el }] : []
      }),
    }),
    onLaid: (told: () => void) => void (onLaid = told),
    /** The Notes whose markers the lane shows and whose drags pick spans. */
    showNotes(n: ReturnType<typeof wireNotes>) {
      notes = n
      layoutNotes()
    },
    /** Turns Strip i, of this file, on. */
    turnOn: pace.turnOn,
    /** Sound i is about to be drawn: bring its Lane into view then. */
    reveal: (i: number) => void (dropped = i),
    /** New Scene lengths, thumbnails, Parts or beats, after a reload. */
    scenes(next: StripView[], total: number, nextParts: FilmPart[], nextBeats: FilmBeat[]) {
      ;[list, duration, film, beats] = [next, total, nextParts, nextBeats]
      parts.set(film, beats)
      refit()
    },
    /** The pictures of the Strips, as they come in. */
    thumbs(all: (string | undefined)[]) {
      list = list.map((s, i) => ({ ...s, thumb: all[i] }))
      list.forEach(({ thumb }, i) => {
        const el = strips.children[i] as HTMLElement | undefined
        if (el && !el.classList.contains('off')) el.style.backgroundImage = thumb ? `url("${thumb}")` : ''
      })
    },
    /** Parts that are being written (crew/unsaved-ui.ts). now: laid out at once, else with what comes next. */
    unsaved(next: FilmPart[], now = true) {
      parts.unsaved(next)
      if (now) layout()
    },
    unsavedClips: parts.ghosts,
    partBox: parts.ghostBox,
    /** Scenes that are still to come after the film. */
    toCome(next: Coming[]) {
      tail = next.length ? next.at(-1)!.to - next[0].from : 0
      comes.set(next)
      refit()
    },
    /** The Parts with other values, mid-drag too: only their clips are drawn then. */
    parts(next: FilmPart[]) {
      parts.set((film = next), beats)
      if (!dragging) return layout()
      layoutPending = true
      parts.layout(k())
      parts.at(now, duration)
    },
    /** New Audio files, decoded or failed. The waveform is worked out here once, not on every zoom. */
    lanes(next: Lane[]) {
      waves = next.map((lane) => {
        const { buffer, voice } = lane
        const of = voice ?? buffer
        if (!of) return { lane }
        // One pass over the samples per decode (a 3 min stereo file is ~16M samples, tens of ms), not per zoom or edit.
        let wave = waveOf.get(of)
        if (!wave) {
          const p = voice?.peaks ?? peaks(Array.from({ length: buffer!.numberOfChannels }, (_, c) => buffer!.getChannelData(c)), Math.ceil(buffer!.duration * WAVE_PER_SECOND))
          waveOf.set(of, (wave = { d: p.length > LONG_WAVE ? '' : wavePath(p), p }))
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
    /** Shows the Part Lanes whatever the user's choice, while the Crew builds. */
    forceParts: parts.force,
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
