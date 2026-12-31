import { kapecut } from '../bridge'
import { $ } from '../dom'
import { icon } from '../icons'
import { brandColours, fillFonts, filmBrand, inCss } from '../brand/film-brand'
import { captionsOf } from '../brand/brand'
import { captionsBegin } from '../brand/in-film'
import { brandFonts, FAMILIES, loadHere } from '../over/fonts'
import { drawCaption } from '../viewer/edits'
import { halfId, LOOKS, readStyle, type CaptionLook, type LineFix } from './captions'
import { captionsNow, onCaptions } from './captions-ui'
import { dropped, joined, splitAt, splitPlace, type Of } from './line-fix'
import { lineSays } from './says'

/** One line of the captions as the list has it. file, id: its Part. at: Project time. heard: its words before anybody changed them. */
export type Line = { file: string; id: string; at: number; text: string; heard: string; of: Of }
type Raw = Record<string, unknown> & { lines?: Record<string, LineFix> }

export const NAMES: [CaptionLook | '', string][] = [['', 'Soft box'], ['box', 'Plain box'], ['outline', 'Outline'], ['word', 'One word'], ['lit', 'Word lights up'], ['tile', 'Word on colour'], ['big', 'Big, middle']]
const STILL = matchMedia('(prefers-reduced-motion: reduce)')
const SAMPLE = ['Say', 'it', 'your', 'way']
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`

/**
 * The Captions tab (ADR 0031): on and off, a tile for each look, their place, size, font and colours, and every line in a list to put right. All of it is
 * `captions` in project.json, but the words of a line, which are a hand edit of its Part. Styles: captions-tab.css.
 */
export function wireCaptionsTab(o: {
  captions(): unknown
  lines(): Line[]
  /** hold: the edits that share it are one step for Undo. */
  set(name: string, captions: object | null, hold?: string): unknown
  words(name: string, texts: { file: string; id: string; text: string | null }[], hold?: string): unknown
  seek(t: number): void
  paused(): boolean
  say(text: string): void
}) {
  const box = $('captions-body')
  loadHere()
  let last: Raw = {} // how they looked when they were taken off
  let steps = 0
  const raw = (): Raw | null => (typeof o.captions() === 'object' && o.captions() && !Array.isArray(o.captions()) ? (o.captions() as Raw) : null)
  const change = (name: string, more: Raw, hold?: string) => {
    if (o.paused()) return o.say('Change the film once the Export is done')
    const next = { ...(raw() ?? last), ...more }
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key]
    return o.set(name, next, hold)
  }
  const make = <K extends 'div' | 'button' | 'select' | 'option' | 'label' | 'input' | 'p' | 'ol' | 'li' | 'canvas' | 'span'>(tag: K, more: { [name: string]: string } = {}) => Object.assign(document.createElement(tag), more) as HTMLElementTagNameMap[K]

  const turn = make('button', { type: 'button', className: 'captions-turn' })
  turn.addEventListener('click', () => {
    const now = raw()
    if (o.paused()) return o.say('Change the film once the Export is done')
    if (now) return (last = now), void o.set('Captions off', null)
    void Promise.resolve(o.set('Captions on', captionsBegin(filmBrand(), last))).then(async () => {
      if (captionsNow()?.waits) await kapecut.captions.begin()
    })
  })
  const says = make('p', { className: 'captions-says' })
  const more = make('div', { className: 'captions-more' })

  /** The Brand's font and colours, which every look has in its film. */
  const ofBrand = () => ((brand) => (brand ? captionsOf(brand) : {}))(filmBrand())

  // The looks, each with a moving preview by the code that draws the film.
  const wall = make('div', { className: 'look-wall', role: 'group', ariaLabel: 'Look of the captions' })
  const tiles = NAMES.map(([look, name]) => {
    const tile = make('button', { type: 'button' })
    tile.dataset.captions = look || 'plate'
    const canvas = make('canvas')
    Object.assign(canvas, { width: 240, height: 160 }).setAttribute('aria-hidden', 'true')
    tile.append(canvas, make('span', { textContent: name }))
    const g = canvas.getContext('2d')!
    const words = SAMPLE.map((_, i) => [0.1 + i * 0.4, 0.5 + i * 0.4])
    let began = 0
    const draw = (t: number) => {
      const { color, ground, accent, font, weight } = readStyle({ ...(raw() ?? ofBrand()), look: look || undefined, lines: undefined }) ?? readStyle({ look: look || undefined })!
      g.resetTransform()
      g.clearRect(0, 0, 240, 160)
      drawCaption(g, 1, { ...(look && { look, weight }), text: SAMPLE.join(' '), from: 0, to: 2, words, x: 10, y: 20, w: 220, h: 120, size: 36 * Math.min(1.4, look ? LOOKS[look].size : 1), turn: 0, opacity: 1, color, ground, accent, font }, t)
    }
    const step = (now: number) => {
      const t = (now - began) / 1000
      draw(Math.min(t, 1))
      if (t < 1.9) (draw(t), requestAnimationFrame(step))
      else (began = 0), draw(1)
    }
    const play = () => void (STILL.matches || began || ((began = performance.now()), requestAnimationFrame(step)))
    for (const type of ['pointerenter', 'focus']) tile.addEventListener(type, play)
    tile.addEventListener('click', () => change('Look of the captions', { color: undefined, ground: undefined, accent: undefined, font: undefined, ...ofBrand(), look: look || undefined }))
    wall.append(tile)
    return { look, tile, draw }
  })
  const ready = (families: string[]) => void Promise.all(families.map((f) => document.fonts.load(`700 40px "${f}"`).catch(() => {}))).then(() => tiles.forEach((t) => t.draw(1)))
  ready(FAMILIES)

  const places = make('div', { className: 'kinds', role: 'group', ariaLabel: 'Place of the captions' })
  const placeOf = (['high', 'middle', 'low'] as const).map((at) => {
    const el = make('button', { type: 'button', textContent: { high: 'High', middle: 'Middle', low: 'Low' }[at] })
    el.addEventListener('click', () => change('Place of the captions', { at }))
    places.append(el)
    return { at, el }
  })
  const field = (name: string, input: HTMLElement) => {
    const label = make('label', { textContent: name })
    input.addEventListener('keydown', (e) => e.stopPropagation()) // the arrows are its own here
    label.append(input)
    return label
  }
  const size = Object.assign(make('input', { type: 'range', min: '0.6', max: '1.6', step: '0.05' }), { ariaLabel: 'Size of the captions' })
  size.addEventListener('change', () => change('Size of the captions', { size: size.valueAsNumber }))
  const font = make('select', { ariaLabel: 'Font of the captions' })
  const fill = fillFonts(font, [make('option', { value: '', textContent: 'As the look has it' })])
  fill()
  font.addEventListener('change', () => change('Font of the captions', { font: font.value ? inCss(font.value) : undefined }))
  const colour = (name: string, key: 'color' | 'accent' | 'ground') => {
    const el = make('input', { type: 'color', ariaLabel: `${name}, colour of the captions` })
    el.addEventListener('change', () => change('Colour of the captions', { [key]: el.value }))
    const own = brandColours(() => (raw() ? readStyle(raw())![key] : undefined), (hex) => change('Colour of the captions', { [key]: hex }))
    const both = make('div', { className: 'brand-pick' })
    both.append(own.el, field(name, el))
    return { key, el, own, label: both }
  }
  const colours = [colour('Letters', 'color'), colour('Said now', 'accent'), colour('Box or edge', 'ground')]
  const fields = make('div', { className: 'captions-fields' })
  fields.append(field('Size', size), field('Font', font), ...colours.map((c) => c.label))

  // Every line, to be put right.
  const list = make('ol', { ariaLabel: 'Lines of the captions' })
  const title = make('p', { className: 'eyebrow', textContent: 'Lines' })
  more.append(wall, places, fields, title, list)
  box.append(turn, says, more)
  let shown = ''
  const rowOf = (line: Line, next: Line | undefined) => {
    const li = make('li')
    li.dataset.at = String(line.at)
    const go = make('button', { type: 'button', className: 'at', textContent: clock(line.at), title: 'Go there' })
    go.addEventListener('click', () => o.seek(line.at))
    const text = make('input', { type: 'text', value: line.text, ariaLabel: `Line at ${clock(line.at)}` })
    const save = () => {
      const now = text.value.trim()
      if (now === line.text) return
      if (!now) return drop() // a line without words is none
      o.words('Correct a caption', [{ ...line, text: now === line.heard ? null : now }])
    }
    text.addEventListener('focus', () => o.seek(line.at))
    text.addEventListener('change', save)
    text.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.key === 'Enter') text.blur()
      if (e.key === 'Escape') (text.value = line.text), text.blur()
    })
    const lines = () => raw()?.lines ?? {}
    const both = async (name: string, texts: { file: string; id: string; text: string | null }[], next: Record<string, LineFix>) => {
      const hold = `captions ${++steps}`
      if (texts.length) await o.words(name, texts, hold)
      await change(name, { lines: next }, hold)
    }
    const drop = () => void change('Delete a caption', { lines: dropped(lines(), line.of) })
    const tool = (name: string, title: string, inside: string, press: () => void) => {
      const el = make('button', { type: 'button', className: 'tool', title, innerHTML: inside })
      el.ariaLabel = `${name}: ${line.text}`
      el.addEventListener('pointerdown', (e) => e.preventDefault()) // the caret stays where it is
      el.addEventListener('click', press)
      return el
    }
    const split = tool('Split', 'Split where the caret is', 'Split', () => {
      const place = splitPlace(text.value, text.selectionStart, line.of.starts.length)
      if (!place) return o.say('A line of one word cannot be split')
      const cut = line.of.starts[place.at]
      const anew = text.value.trim() !== line.heard
      const id = halfId(line, cut)
      void both('Split a caption', anew ? [{ file: line.file, id: line.id, text: place.texts[0] }, { file: line.file, id, text: place.texts[1] }] : [], splitAt(lines(), line.of, place.at))
    })
    const join = tool('Join', 'Join with the next line', 'Join', () => {
      const made = next && joined(lines(), line.of, next.of)
      if (!next || !made) return o.say('There is no next line of the same voice')
      const anew = line.text !== line.heard || next.text !== next.heard
      void both('Join captions', anew ? [{ file: line.file, id: line.id, text: `${line.text} ${next.text}` }, { file: next.file, id: next.id, text: null }] : [], made)
    })
    join.disabled = !next || next.of.voice !== line.of.voice || next.file !== line.file
    li.append(go, text, split, join, tool('Delete', 'Delete this line', icon('delete'), drop))
    return li
  }

  const draw = () => {
    const now = raw()
    turn.textContent = now ? 'Take captions off' : captionsNow() && captionsNow()!.waits && captionsNow()!.tools.kind !== 'ready' ? `Put captions on (${captionsNow()!.size} MB, once)` : 'Put captions on'
    turn.setAttribute('aria-pressed', String(!!now))
    const lines = now ? o.lines() : []
    const news = captionsNow()
    says.textContent = !now ? 'What you say in your clips stands on the picture. KapeCut listens on this computer.' : lines.length ? '' : ((news && lineSays(news)?.text) ?? 'Nobody speaks in this film yet. Put a clip or a recording with a voice in.')
    says.hidden = !says.textContent
    more.hidden = !now
    if (!now) return
    const style = readStyle(now)!
    for (const { look, tile, draw } of tiles) (tile.setAttribute('aria-pressed', String((style.look ?? '') === look)), draw(1))
    for (const { at, el } of placeOf) el.setAttribute('aria-pressed', String((style.at ?? 'low') === at))
    if (document.activeElement !== size) size.value = String(style.scale)
    fill()
    font.value = [...font.options].find((f) => inCss(f.value) === now.font)?.value ?? ''
    for (const { key, el, own } of colours) (own.update(), document.activeElement === el || (el.value = style[key]))
    title.hidden = !lines.length
    const key = JSON.stringify(lines)
    if (key === shown) return
    shown = key
    // The caret stays in the line it is in.
    const at = [...list.children].findIndex((li) => li.contains(document.activeElement))
    list.replaceChildren(...lines.map((line, i) => rowOf(line, lines[i + 1])))
    if (at >= 0) list.children[Math.min(at, list.children.length - 1)]?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true })
  }
  /** The film has another Brand, or none any more. */
  const brand = () => {
    const own = brandFonts(filmBrand())
    loadHere(own)
    draw()
    ready(own.map((f) => f.family))
  }
  onCaptions(draw)
  brand()
  return { draw, brand, /** Marks the line that is on screen at Project time t. */ at(t: number) {
    const all = [...list.children] as HTMLElement[]
    const on = all.filter((li) => Number(li.dataset.at) <= t + 1e-6).length - 1
    all.forEach((li, i) => li.toggleAttribute('data-now', i === on))
  } }
}
