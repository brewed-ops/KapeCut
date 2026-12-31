import { kapecut } from '../bridge'
import { button, make, seconds } from '../controls/fields'
import { $, errorText } from '../dom'
import { menusChanged, provide } from '../menus/commands'
import { inTurn } from '../menus/turn'
import { edited, type Film } from '../timeline/film-edits'
import type { Frames } from '../timeline/range'
import type { Select } from '../timeline/select-ui'
import { NONE } from '../timeline/selection'
import type { TimeShift } from '../timeline/strip-edits'
import { firstPage } from '../viewer/clip-name'
import type { LeftOut } from '../viewer/left-out'
import { isSoftSound, isVoiceOf, playSound } from '../viewer/sounds'
import { fileOf, plainEntry, stripOf, type SceneEntry } from '../viewer/strips'
import { WHY, type NoPauses, type Speech, type Step, type Stretch } from './pauses'
import { endsCut, gapsAt, piecesOf, putBack, quietIn, silencesOf, withEnds, withoutSilences } from './silences'

const STEPS: Record<Step, [name: string, title: string]> = {
  relaxed: ['Relaxed', 'Only long pauses go, and a good breath stays'],
  normal: ['Normal', 'Pauses go, and a short breath stays'],
  tight: ['Tight', 'Short pauses go too, and little is left between two sentences'],
}
const EDIT = 'Cut the silences'
const many = (n: number) => (n === 1 ? '1 pause' : `${n} pauses`)
const sum = (list: readonly Frames[]) => list.reduce((n, { from, to }) => n + to - from, 0)
const meet = (a: Frames, b: Frames) => a.from < b.to && b.from < a.to

/** What is looked at before it is cut: one Strip, as it was when its voice was listened to. */
type Open = { at: number; entry: string; phase: 'asks' | 'finds' | 'fails' | 'there'; says: string; heard: Map<string, Speech>; silences: Frames[]; why?: NoPauses; stay: Frames[] }

/**
 * Cut the silences (#135, ADR 0040): marks over the pauses of the picked clip, a box in the panel at the right that says how many there are, has the film played
 * without them, and takes them out in one step; and after that each one with a way to put it back. Where the pauses are is silences.ts. Styles: silences.css.
 */
export function wireSilences(o: {
  fps: number
  /** The Project, for what is kept until the window closes. */
  key: string
  select: Select
  total(file: string): number | undefined
  /** Seconds a sound file is long, once it is decoded. */
  lengthOf(file: string): number | undefined
  /** Pixels for a second on the Timeline. */
  scale(): number
  /** Plays the film without these stretches, as it would be with that change, from `from` on. Nothing is written. ended: it stands still again. */
  hear(change: Partial<Film>, out: LeftOut, from: number, ended: () => void): void
  /** Ends that. */
  hush(): void
  say(text: string): void
}) {
  const { fps, select } = o
  const [box, marks, strips] = [$('silences'), $('silence-marks'), $('strips')]
  let open: Open | undefined
  let step: Step = 'normal'
  let hearing = false
  let turn = 0 // the newest search

  const scenes = () => select.film().scenes
  const voicesOf = (entry: SceneEntry | undefined) => {
    const { off, hold, file } = stripOf(entry ?? '')
    return off || hold !== undefined ? [] : select.film().audio.filter((a) => isVoiceOf(a, file) && !isSoftSound(a))
  }
  /** Somebody the user filmed is heard in it. A Line KapeCut made for a drawn Scene has no pause to cut (ADR 0030). */
  const speaks = (entry: SceneEntry | undefined) => voicesOf(entry).some((a) => !a.file.startsWith('voice/'))
  /** The clip it is about: the one that is picked, else with nothing picked the one under the playhead. */
  const target = () => {
    const { strip } = select.now()
    const what = select.what()
    const at = strip.length === 1 && what?.kind === 'strip' ? strip[0] : what ? -1 : select.under()
    return speaks(scenes()[at]) ? at : -1
  }
  const look = (entry: SceneEntry, heard: ReadonlyMap<string, Speech>, step: Step) => silencesOf({ entry, total: o.total(fileOf(entry)) ?? 0, fps, voices: voicesOf(entry), heard, step })
  /** The pauses that go. */
  const goes = ({ silences, stay }: Open) => silences.filter((s) => !stay.some((k) => meet(k, s)))

  /** The film without these Frames of those Strips, and what goes along. A cut in a voice is faded for a hundredth of a second, so it does not click (sounds.mjs). */
  const cutOut = (list: { at: number; silences: Frames[] }[]) => {
    const film = select.film()
    const rows = select.rows()
    const cut = new Map(list.map((l) => [l.at, l.silences]))
    const next = film.scenes.flatMap((entry, i) => (cut.has(i) ? withoutSilences(entry, o.total(fileOf(entry))!, fps, cut.get(i)!).map(plainEntry) : [entry]))
    const voices = new Set(list.flatMap(({ at }) => voicesOf(film.scenes[at]).filter((a) => !a.soft && !a.locked).map((a) => a.file)))
    const shifts: TimeShift[] = [...list].sort((a, b) => b.at - a.at).flatMap(({ at, silences }) => [...silences].reverse().map(({ from, to }) => ({ at: rows[at].start + from / fps, by: (from - to) / fps })))
    const change = ({ audio }: Film): Partial<Film> => ({ scenes: next, ...(voices.size && { audio: audio.map((a) => (a.scene !== undefined && voices.has(a.file) && !a.locked ? { ...a, soft: true } : a)) }) })
    return { change, shifts }
  }
  /** Something lies over the clip that will not move along. */
  const over = (at: number) => {
    const [film, row] = [select.film(), select.rows()[at]]
    if (film.soundFollows || !row) return false
    const lies = (from: number, to: number) => from < row.end - 1e-6 && to > row.start + 1e-6
    return film.audio.some((a) => a.scene === undefined && lies(a.start, a.start + playSound(a, o.lengthOf(a.file) ?? 0).len)) || [...(film.over ?? []).map((v) => [v.from ?? 0, v.to ?? Infinity]), ...(film.effects ?? []).map((e) => [e.start, e.end])].some(([a, b]) => lies(a, b))
  }

  // What went before the first word and after the last is no gap between two pieces, so it is kept until the window closes, by clip.
  const ENDS = `silences ${o.key}`
  const ends = (): Record<string, Stretch[]> => JSON.parse(sessionStorage.getItem(ENDS) ?? '{}')
  const keepEnds = (entry: SceneEntry, silences: Frames[]) => {
    const [all, clip] = [ends(), firstPage(fileOf(entry))]
    sessionStorage.setItem(ENDS, JSON.stringify({ ...all, [clip]: withEnds(all[clip] ?? [], endsCut(entry, o.total(fileOf(entry)) ?? 0, fps, silences)) }))
  }
  const gaps = (at: number) => (at < 0 ? [] : gapsAt(scenes(), at, o.total, fps, ends()[firstPage(fileOf(scenes()[at]))]))

  const close = () => {
    turn++
    if (hearing) o.hush()
    if (open?.phase === 'finds') void kapecut.pauses.stop()
    open = undefined
  }
  const listenTo = async (files: string[], agreed: boolean) => {
    const heard = new Map<string, Speech>()
    for (const file of files) {
      const found = await kapecut.pauses.find(file, agreed)
      if (!found || 'needs' in found) return found
      heard.set(file, found)
    }
    return heard
  }
  async function begin(agreed = false) {
    const at = target()
    if (at < 0) return
    if (select.now().strip[0] !== at) select.set({ ...NONE, strip: [at] })
    close()
    const me = ++turn
    const entry = scenes()[at]
    const mine: Open = (open = { at, entry: JSON.stringify(entry), phase: 'finds', says: 'Listening for pauses...', heard: new Map(), silences: [], stay: [] })
    draw('silences-stop')
    try {
      const heard = await listenTo([...new Set(voicesOf(entry).map((v) => v.file))], agreed)
      if (me !== turn) return
      if (!heard) return close(), draw()
      if ('needs' in heard) Object.assign(mine, { phase: 'asks', says: `To find pauses, KapeCut needs a download of ${heard.needs} MB, only this once.` })
      else (mine.phase = 'there'), (mine.heard = heard), Object.assign(mine, look(entry, heard, step))
    } catch (e) {
      if (me !== turn) return
      Object.assign(mine, { phase: 'fails', says: errorText(e) })
    }
    draw(mine.phase === 'there' ? 'silences-cut' : 'silences-get')
  }
  kapecut.pauses.onNews(({ tools }) => {
    if (open?.phase !== 'finds') return
    const says = tools.kind === 'getting' ? `Getting what finds pauses: ${Math.round(tools.done * 100)}%` : 'Listening for pauses...'
    if (says !== open.says) (open.says = says), draw()
  })

  const setStep = (next: Step) => {
    if (!open) return
    if (hearing) o.hush()
    step = next
    const { why, silences } = look(scenes()[open.at], open.heard, step)
    Object.assign(open, { why, silences })
    draw()
  }
  const toggle = (s: Frames) => {
    if (!open) return
    if (hearing) o.hush()
    const { stay } = open
    open.stay = stay.some((k) => meet(k, s)) ? stay.filter((k) => !meet(k, s)) : [...stay, s]
    draw()
  }
  const hear = () => {
    if (hearing) return o.hush()
    if (!open) return
    const [row, silences] = [select.rows()[open.at], goes(open)]
    const { change, shifts } = cutOut([{ at: open.at, silences }])
    const now = select.time()
    hearing = true
    o.hear(edited(select.film(), shifts, change), silences.map(({ from, to }) => ({ from: row.start + from / fps, to: row.start + to / fps })), now >= row.start && now < row.end - 1 / fps ? now : row.start, () => ((hearing = false), draw()))
    draw()
  }
  /** Takes them out of the film, as one step. False: it was refused, and why is said. */
  const cut = (list: { at: number; silences: Frames[] }[]) => {
    const { change, shifts } = cutOut(list)
    const [{ at }] = list
    const stays = list.some((l) => over(l.at))
    for (const l of list) keepEnds(scenes()[l.at], l.silences)
    if (!select.change(EDIT, change, shifts, { ...NONE, strip: [at] }, select.rows()[at].start)) return false
    if (stays) o.say('The pauses are out. Sound follows is off, so the music and words over the clip stayed where they were')
    return true
  }
  const cutOpen = () => {
    const now = open && { at: open.at, silences: goes(open) }
    if (!now?.silences.length) return
    if (hearing) o.hush()
    if (!cut([now])) return
    close()
    draw('silences-open')
  }

  // The box
  const p = (textContent: string, className = '') => make('p', { textContent, className })
  const known = (b: HTMLElement, id: string) => ((b.dataset.key = id), b)
  const row = (...of: HTMLElement[]) => {
    const el = make('div', { className: 'fx-buttons' })
    el.append(...of)
    return el
  }
  const timeOf = (at: number, frame: number) => seconds((select.rows()[at]?.start ?? 0) + frame / fps)
  const looks = (now: Open): HTMLElement[] => {
    const stop = known(button('Stop', () => (close(), draw('silences-open'))), 'silences-stop')
    if (now.phase === 'finds') return [p(now.says), row(stop)]
    const cancel = (text: string) => known(button(text, () => (close(), draw('silences-open'))), 'silences-cancel')
    if (now.phase !== 'there') return [p(now.says), row(known(button(now.phase === 'asks' ? 'Get it' : 'Try again', () => void begin(true)), 'silences-get'), cancel('Not now'))]
    const steps = row(...(Object.keys(STEPS) as Step[]).map((s) => {
      const b = known(button(STEPS[s][0], () => setStep(s), { title: STEPS[s][1] }), s)
      b.setAttribute('aria-pressed', String(s === step))
      return b
    }))
    steps.setAttribute('role', 'group')
    steps.setAttribute('aria-label', 'How tight')
    if (!now.silences.length) return [p(now.why ? WHY[now.why] : WHY.close, 'silences-count'), steps, row(cancel('Close'))]
    const out = goes(now)
    const list = make('ul', { className: 'silences-list' })
    list.setAttribute('aria-label', 'Pauses that go')
    list.append(...now.silences.map((s) => {
      const [li, label, tick] = [make('li'), make('label'), make('input', { type: 'checkbox', checked: out.includes(s) })]
      known(tick, `${s.from}`).addEventListener('change', () => inTurn(() => toggle(s)))
      label.append(tick, make('span', { textContent: `At ${timeOf(now.at, s.from)}` }), make('small', { textContent: seconds((s.to - s.from) / fps) }))
      li.append(label)
      return li
    }))
    const go = known(button('Cut them out', cutOpen, { className: 'fx-button silences-go' }), 'silences-cut') as HTMLButtonElement
    const play = known(button(hearing ? 'Stop' : 'Hear it without them', hear), 'silences-hear') as HTMLButtonElement
    go.disabled = play.disabled = !out.length
    return [
      p(out.length ? `${many(out.length)}, ${seconds(sum(out) / fps)} shorter` : 'All pauses stay in', 'silences-count'),
      steps,
      p('Listen first: a very quiet word can look like a pause. Untick one to leave it in.'),
      list,
      ...(over(now.at) ? [p('Sound follows is off, so the music and words over this clip stay where they are.')] : []),
      row(play, go, cancel('Cancel')),
    ]
  }
  const back = (at: number): HTMLElement[] => {
    const out = gaps(at)
    if (!out.length) return []
    const rows = select.rows()
    const list = make('ul', { className: 'silences-list' })
    list.setAttribute('aria-label', 'Taken out of this clip')
    list.append(...out.map((g, n) => {
      const time = g.edge === 'start' ? rows[g.after].start : rows[g.after].end
      const b = known(button('Put back', () => {
        const now = gaps(target())[n]
        if (JSON.stringify(now) !== JSON.stringify(g)) return
        if (select.change('Put a pause back', { scenes: putBack(scenes(), g, o.total, fps).map(plainEntry) }, [{ at: time, by: g.frames / fps }], { ...NONE, strip: [g.after] }, time)) draw('silences-open')
      }), `back ${n}`)
      b.setAttribute('aria-label', `Put back ${seconds(g.seconds)} at ${seconds(time)}`)
      const li = make('li')
      li.append(make('span', { textContent: `At ${seconds(time)}` }), make('small', { textContent: seconds(g.seconds) }), b)
      return li
    }))
    return [p(`Taken out of this clip: ${seconds(out.reduce((s, g) => s + g.seconds, 0))}`), list]
  }

  let drawn = ''
  /** focus: what gets it when what had it is gone. */
  function draw(focus?: string) {
    if (open && JSON.stringify(scenes()[open.at]) !== open.entry) {
      const { entry } = open
      const at = scenes().findIndex((s) => JSON.stringify(s) === entry)
      at < 0 ? close() : (open.at = at)
    }
    const at = target()
    if (open && (select.what()?.kind !== 'strip' || at !== open.at)) close()
    const picked = select.what()?.kind === 'strip' ? at : -1
    box.hidden = picked < 0
    box.classList.toggle('open', !!open)
    const key = JSON.stringify([picked, open && { ...open, heard: 0 }, step, hearing, picked < 0 || [select.rows()[picked]?.start, open ? over(picked) : gaps(picked)]])
    if (key !== drawn) {
      drawn = key
      const had = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined
      const scrolled = box.querySelector('.silences-list')?.scrollTop ?? 0
      box.replaceChildren(...(picked < 0 ? [] : open ? looks(open) : [row(known(button('Cut the silences', () => void begin(), { title: 'Finds the pauses in what is said and takes them out. You hear it first' }), 'silences-open')), ...back(picked)]))
      const list = box.querySelector('.silences-list')
      if (list) list.scrollTop = scrolled
      if (had) (box.querySelector<HTMLElement>(`[data-key="${had}"]:not(:disabled)`) ?? box.querySelector<HTMLElement>(`[data-key="${focus}"]:not(:disabled)`) ?? box.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
      menusChanged()
    }
    lay()
  }
  /** The marks over the clip, where the Timeline has it now. */
  function lay() {
    const now = open?.phase === 'there' ? open : undefined
    marks.hidden = !now?.silences.length
    if (!now) return marks.replaceChildren()
    const [start, px] = [select.rows()[now.at].start, o.scale()]
    Object.assign(marks.style, { top: `${strips.offsetTop}px`, height: `${strips.offsetHeight}px` })
    const out = goes(now)
    while (marks.children.length > now.silences.length) marks.lastChild!.remove()
    now.silences.forEach((s, i) => {
      const b = (marks.children[i] ?? marks.appendChild(make('button', { type: 'button' }))) as HTMLButtonElement
      b.onclick = () => inTurn(() => toggle(s))
      b.setAttribute('aria-pressed', String(out.includes(s)))
      b.setAttribute('aria-label', `Pause at ${timeOf(now.at, s.from)}, ${seconds((s.to - s.from) / fps)}, goes`)
      b.title = out.includes(s) ? 'This pause goes. Click to leave it in' : 'This pause stays. Click to take it out'
      Object.assign(b.style, { left: `${(start + s.from / fps) * px}px`, width: `${((s.to - s.from) / fps) * px}px` })
    })
  }
  marks.addEventListener('pointerdown', (e) => e.stopPropagation()) // the track goes to that time else
  marks.addEventListener('keydown', (e) => [' ', 'Enter'].includes(e.key) && e.stopPropagation()) // the transport's else

  select.watch(() => draw())
  provide({ 'cut-silences': { run: () => void begin(), enabled: () => target() >= 0, refused: () => o.say('Pick a clip in which somebody speaks, then try again') } })
  return {
    /** The film was laid out anew. */
    draw: () => draw(),
    /** The Strips that are one clip with the one at `at` since its silences were cut (piecesOf). What was heard is kept with the film, so it is known after a restart too. */
    async pieces(at: number): Promise<number[]> {
      if (piecesOf(scenes(), at, o.total, fps, () => true).length < 2) return [at]
      const heard = await listenTo([...new Set(voicesOf(scenes()[at]).map((v) => v.file))], false).catch(() => null)
      return heard instanceof Map ? piecesOf(scenes(), at, o.total, fps, quietIn(voicesOf(scenes()[at]), heard)) : [at]
    },
    /** The same for the AI (ADR 0040): in every place that shows this Scene, as one step. What came of it, for the AI to read. */
    async inWords(file: string, tight: Step): Promise<string> {
      const at = () => scenes().flatMap((s, i) => (fileOf(s) === file && speaks(s) ? [i] : []))
      if (!scenes().some((s) => fileOf(s) === file)) return `${file} is not in the film.`
      const [first] = at()
      if (first === undefined || o.total(file) === undefined) return `${file} has no clip with a voice, so there are no pauses to cut.`
      const heard = await listenTo([...new Set(voicesOf(scenes()[first]).map((v) => v.file))], false)
      if (!heard) return 'The user stopped it. Nothing was cut.'
      if ('needs' in heard) return `KapeCut first needs a download of ${heard.needs} MB, and only the user can say yes to it. Tell them to pick the clip and press Cut the silences. Nothing was cut.`
      return new Promise((done) => inTurn(() => {
        const found = at().map((i) => ({ at: i, ...look(scenes()[i], heard, tight) }))
        const list = found.filter((f) => f.silences.length)
        if (!list.length) return done(`Nothing was cut. ${WHY[found[0]?.why ?? 'close']}`)
        const [n, frames] = [list.reduce((s, l) => s + l.silences.length, 0), list.reduce((s, l) => s + sum(l.silences), 0)]
        done(cut(list) ? `${many(n)} cut, the film is ${seconds(frames / fps)} shorter. KapeCut changed project.json: read it again before you change it. The user can put each pause back in the panel of the clip.` : 'KapeCut could not change the film now. Nothing was cut.')
      }))
    },
  }
}
