import type { PartEdits } from '../timeline/part-edits'
import { editKey, type EditChanges, type PartEdit } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { clipChange, clipState, flipped, turnedBy, type ClipState } from './clip-values'
import type { Fit, Move } from './place'

const FIT_NAMES: [Fit, string, string][] = [['fill', 'Fill', 'Covers the whole film. What sticks out is cut off'], ['fit', 'Fit', 'All of it is seen, on a plain colour'], ['blur', 'Fit, soft sides', 'All of it is seen, on a soft copy of itself']]
const MOVE_NAMES: [Move | '', string][] = [['', 'Still'], ['in', 'Closer'], ['out', 'Away'], ['left', 'To the left'], ['right', 'To the right']]
const ALT = document.documentElement.dataset.platform === 'darwin' ? 'Option' : 'Alt'
const CROPS = [['zoom', 'Closer', 1, 4], ['panx', 'Across', -1, 1], ['pany', 'Up, down', -1, 1]] as const

/** The speaker without what is behind them (ADR 0033). has: the clip is cut out. all: also every second the film uses of it. */
export type CutOutButtons = { has(): boolean; all(): boolean; cut(): void; back(): void }

/** Its two buttons, for a clip in the film and for one that lies over it. update: shows the one that can be used. */
export function speakerButtons(button: (text: string, title: string, press: () => void) => HTMLButtonElement, speaker: CutOutButtons) {
  const cut = button('Cut out the speaker', 'Takes away what is behind the person. You see a still first', speaker.cut)
  const back = button('Put the background back', 'The clip as it was', speaker.back)
  return { buttons: [cut, back], update: () => ((cut.hidden = speaker.all()), (back.hidden = !speaker.has())) }
}

/**
 * What a clip or a photo the user put in has more than any Part (ADR 0031): how it fills the film, quarter turns, mirrors, a slow move and which piece of
 * it is seen. All of it is values of its Parts, kept as every hand edit. clip: its own size. ground: its background's Part, whose opacity is how much of the
 * soft copy shows. Resolves to the rows, and what fills them in again.
 */
export function clipControls(o: { size: Size; hand: PartEdits; part(): FilmPart; clip: Size & { photo: boolean }; given(id?: string): PartEdit | undefined; swap(): void; speaker: CutOutButtons }) {
  const { hand, size, clip } = o
  const blurred = () => (o.given('ground')?.opacity ?? 0) !== 0
  const rows: HTMLElement[] = []
  const updates: (() => void)[] = []
  const save = (name: string, next: Partial<ClipState>) => {
    const part = o.part()
    const values: EditChanges[string] = { [part.id!]: clipChange(o.given()!, blurred(), next, clip, size) }
    if (next.fit && next.fit !== 'fill') values.ground = { opacity: next.fit === 'blur' ? 1 : 0 }
    hand.put(name, { [editKey(part.file)]: values })
  }
  const row = (title: string, ...inside: HTMLElement[]) => {
    const el = Object.assign(document.createElement('div'), { className: 'row' })
    const head = Object.assign(document.createElement('div'), { className: 'head' })
    head.append(Object.assign(document.createElement('span'), { textContent: title }))
    const box = Object.assign(document.createElement('div'), { className: 'kinds', role: 'group', ariaLabel: title })
    box.append(...inside)
    el.append(head, box)
    rows.push(el)
  }
  const button = (text: string, title: string, press: () => void, on?: () => boolean) => {
    const el = Object.assign(document.createElement('button'), { type: 'button', textContent: text, title })
    el.addEventListener('click', press)
    if (on) updates.push(() => (el.ariaPressed = String(on())))
    return el
  }
  const now = () => clipState(o.given()!, blurred(), clip, size)
  row('Fits', ...FIT_NAMES.map(([fit, name, says]) => button(name, says, () => save(name, { fit }), () => now().fit === fit)))
  row('Moves', ...MOVE_NAMES.map(([move, name]) => button(name, move ? 'Slowly, for as long as it shows' : 'It does not move', () => save('Slow move', { move: move || null }), () => now().move === (move || null))))
  row('Turned',
    button('Left', 'A quarter turn to the left', () => save('Turn', { turn: turnedBy(now().turn, -90) })),
    button('Right', 'A quarter turn to the right', () => save('Turn', { turn: turnedBy(now().turn, 90) })),
    button('Mirror', 'Left and right change places', () => save('Mirror', { flip: flipped(now().flip, 'x') }), () => now().flip.includes('x')),
    button('Upside down', 'Top and bottom change places', () => save('Mirror', { flip: flipped(now().flip, 'y') }), () => now().flip.includes('y')))
  const sliders = CROPS.map(([key, name, min, max]) => {
    const label = Object.assign(document.createElement('label'), { textContent: name })
    const slider = Object.assign(document.createElement('input'), { type: 'range', min: String(min), max: String(max), step: '0.01', ariaLabel: `Crop: ${name}` })
    label.append(slider)
    const change = () => ({ [editKey(o.part().file)]: { [o.part().id!]: { [key]: slider.valueAsNumber } } })
    slider.addEventListener('input', () => hand.show(change()))
    slider.addEventListener('change', () => hand.put('Crop', change()))
    slider.addEventListener('keydown', (e) => e.stopPropagation()) // the arrows are the slider's here
    updates.push(() => document.activeElement === slider || (slider.value = String(o.given()![key] ?? (key === 'zoom' ? 1 : 0))))
    return label
  })
  row('Crop', ...sliders)
  rows.at(-1)!.classList.add('crop')
  row(clip.photo ? 'This photo' : 'This clip', button('Swap for another', `Its place, length, sound level and what you changed stay. From Media: drag another onto it on the Timeline with ${ALT} held`, o.swap))
  if (!clip.photo) {
    const { buttons, update } = speakerButtons(button, o.speaker)
    row('Speaker', ...buttons)
    const colour = Object.assign(document.createElement('input'), { type: 'color', ariaLabel: 'Colour behind the speaker' })
    const change = () => ({ [editKey(o.part().file)]: { ground: { color: colour.value } } })
    colour.addEventListener('input', () => hand.show(change()))
    colour.addEventListener('change', () => hand.put('Change colour', change()))
    row('Behind', colour)
    const behind = rows.at(-1)!
    updates.push(() => {
      update()
      behind.hidden = !o.speaker.has()
      if (document.activeElement !== colour) colour.value = String(o.given('ground')?.color ?? '#000000')
    })
  }
  return { rows, update: () => updates.forEach((f) => f()) }
}
