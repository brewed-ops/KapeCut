import type { PartEdit } from '../viewer/edits'
import type { Size } from '../viewer/project'
import { DEFAULTS, type OverEntry, type OverKind } from './over'

// Ready words, shapes and pictures to lay over the film (ADR 0031). A look is nothing but values, so all of it can be changed after.
// Sizes are for a film whose shorter side is 1080; `sized` fits them to any other.

/** at: the middle of its box, in parts of the film. w: how wide the box is, in parts of the film's width; wide: of a wide film. h: how high, in pixels at 1080. seconds: how long it stays. */
export type Look = { id: string; name: string; says: string; kind: OverKind; at: [number, number]; w: number; wide?: number; h: number; seconds: number; full?: true; text?: string; values: PartEdit }
const SHADE = { shadow: 0.55 }
const INK = '#141210'

export const WORD_LOOKS: Look[] = [
  { id: 'title', name: 'Big title', says: 'One heavy line', kind: 'words', at: [0.5, 0.42], w: 0.86, wide: 0.7, h: 420, seconds: 3, text: 'Big title', values: { font: 'Archivo Black', weight: 400, size: 150, in: 'pop', out: 'fade', ...SHADE } },
  { id: 'title-line', name: 'Title and line', says: 'A title with a small line under it', kind: 'words', at: [0.5, 0.42], w: 0.84, wide: 0.7, h: 420, seconds: 3.5, text: 'A day at the sea\nSummer, by the water', values: { form: 'head', font: 'Young Serif', weight: 400, size: 128, in: 'up', out: 'fade', ...SHADE } },
  { id: 'hook', name: 'Hook', says: 'Rows on boxes, for the first seconds', kind: 'words', at: [0.5, 0.3], w: 0.86, wide: 0.6, h: 340, seconds: 3, text: 'Nobody tells you this\nabout good coffee', values: { form: 'rows', font: 'Archivo', weight: 800, size: 84, color: INK, ground: '#ffffff', round: 0.22, in: 'pop', inlen: 0.35, out: 'none' } },
  { id: 'outline', name: 'Outline', says: 'Tall letters with an edge', kind: 'words', at: [0.5, 0.45], w: 0.88, wide: 0.7, h: 460, seconds: 3, text: 'Watch this', values: { font: 'League Gothic', weight: 400, size: 240, caps: true, edge: INK, edgew: 0.06, in: 'up', inlen: 0.4, out: 'fade' } },
  { id: 'box', name: 'Plain box', says: 'Calm words that always read', kind: 'words', at: [0.5, 0.7], w: 0.8, wide: 0.55, h: 260, seconds: 3, text: 'Words on a plain box', values: { form: 'box', font: 'Geist', weight: 600, size: 58, ground: INK, round: 0.3, in: 'fade', inlen: 0.3, out: 'fade' } },
  { id: 'mark', name: 'Highlight', says: 'A marker goes over the words between *stars*', kind: 'words', at: [0.5, 0.42], w: 0.84, wide: 0.6, h: 380, seconds: 3.5, text: 'The part that *matters most*', values: { form: 'mark', font: 'Archivo', weight: 800, size: 100, accent: '#ffd84d', round: 0.14, in: 'fade', inlen: 0.9, out: 'fade', ...SHADE } },
  { id: 'typed', name: 'Typed', says: 'Letter after letter', kind: 'words', at: [0.5, 0.45], w: 0.84, wide: 0.6, h: 260, seconds: 4, text: 'Typed as you watch', values: { font: 'Geist Mono', weight: 500, size: 66, accent: '#ffd84d', in: 'typed', inlen: 1.4, out: 'fade', ...SHADE } },
  { id: 'by-word', name: 'Word by word', says: 'One word after the other', kind: 'words', at: [0.5, 0.45], w: 0.84, wide: 0.6, h: 420, seconds: 3.5, text: 'Every word gets its moment', values: { font: 'Figtree', weight: 800, size: 108, in: 'words', inlen: 1.3, out: 'fade', ...SHADE } },
  { id: 'name', name: 'Name and job', says: 'Who is speaking, low on the left', kind: 'words', at: [0.42, 0.72], w: 0.7, wide: 0.5, h: 190, seconds: 4, text: 'Your name\nWhat you do', values: { form: 'name', font: 'Geist', weight: 700, size: 66, accent: '#f0a726', align: 'left', in: 'side', out: 'fade', ...SHADE } },
  { id: 'price', name: 'Price tag', says: 'A price with a word under it', kind: 'words', at: [0.5, 0.6], w: 0.6, wide: 0.32, h: 230, seconds: 3, text: '₱499\nthis week only', values: { form: 'tag', font: 'Archivo', weight: 800, size: 104, color: INK, ground: '#ffd84d', in: 'pop', out: 'pop' } },
  { id: 'list', name: 'List', says: 'Up to five lines, one after the other', kind: 'words', at: [0.5, 0.45], w: 0.8, wide: 0.5, h: 520, seconds: 5, text: 'Fresh beans\nWater just off the boil\nFour minutes', values: { form: 'list', font: 'Figtree', weight: 700, size: 66, accent: '#ffd84d', align: 'left', in: 'up', inlen: 1.6, out: 'fade', ...SHADE } },
  { id: 'step', name: 'Step number', says: 'A number in a circle, then what to do', kind: 'words', at: [0.5, 0.68], w: 0.84, wide: 0.55, h: 220, seconds: 3.5, text: '1\nGrind the beans', values: { form: 'step', font: 'Archivo', weight: 800, size: 78, accent: '#ffd84d', ground: INK, align: 'left', in: 'side', out: 'fade', ...SHADE } },
  { id: 'count', name: 'Big number', says: 'Counts up to your number', kind: 'words', at: [0.5, 0.42], w: 0.84, wide: 0.5, h: 460, seconds: 3.5, text: '1,250\ncups in one week', values: { form: 'count', font: 'League Gothic', weight: 400, size: 300, in: 'fade', inlen: 1.2, out: 'fade', ...SHADE } },
  { id: 'bubble', name: 'Message', says: 'A message as in a chat', kind: 'words', at: [0.44, 0.4], w: 0.72, wide: 0.4, h: 240, seconds: 3, text: 'Are you coming tonight?', values: { form: 'bubble', font: 'Figtree', weight: 600, size: 58, color: INK, ground: '#ffffff', round: 0.7, align: 'left', in: 'pop', inlen: 0.4, out: 'fade' } },
  { id: 'card', name: 'Last card', says: 'A plain card to end on', kind: 'words', at: [0.5, 0.5], w: 1, h: 0, full: true, seconds: 3, text: 'Thank you\nPart two is next week', values: { form: 'card', font: 'Young Serif', weight: 400, size: 130, ground: INK, in: 'fade', out: 'none' } },
]
export const SHAPE_LOOKS: Look[] = [
  { id: 'rect', name: 'Box', says: 'A plain box', kind: 'shape', at: [0.5, 0.5], w: 0.5, wide: 0.3, h: 300, seconds: 3, values: { shape: 'box', color: '#f0a726', in: 'pop', out: 'fade' } },
  { id: 'round', name: 'Round box', says: 'A box with round corners', kind: 'shape', at: [0.5, 0.5], w: 0.5, wide: 0.3, h: 300, seconds: 3, values: { shape: 'box', round: 0.35, color: '#f0a726', in: 'pop', out: 'fade' } },
  { id: 'circle', name: 'Circle', says: 'A circle', kind: 'shape', at: [0.5, 0.5], w: 0, h: 380, seconds: 3, values: { shape: 'circle', color: '#f0a726', in: 'pop', out: 'fade' } },
  { id: 'line', name: 'Line', says: 'Draws itself from the left', kind: 'shape', at: [0.5, 0.55], w: 0.6, wide: 0.4, h: 14, seconds: 3, values: { shape: 'line', round: 1, color: '#ffffff', in: 'typed', out: 'fade' } },
  { id: 'arrow', name: 'Arrow', says: 'Points at something. Turn it as you like', kind: 'shape', at: [0.5, 0.5], w: 0.36, wide: 0.2, h: 130, seconds: 3, values: { shape: 'arrow', color: '#ffd84d', in: 'typed', inlen: 0.4, out: 'fade', ...SHADE } },
  { id: 'tick', name: 'Tick', says: 'Done, drawn with one stroke', kind: 'shape', at: [0.5, 0.5], w: 0, h: 320, seconds: 2.5, values: { shape: 'tick', color: '#7ccf9b', in: 'typed', inlen: 0.4, out: 'fade', ...SHADE } },
  { id: 'bar', name: 'Progress', says: 'Fills up over the whole film', kind: 'shape', at: [0.5, 0.012], w: 1, h: 16, seconds: Infinity, values: { shape: 'bar', color: '#f0a726', ground: '', round: 0 } },
]

export const LOOKS = [...WORD_LOOKS, ...SHAPE_LOOKS]

const WEIGHTS: Record<string, number> = { 'Archivo Black': 400, 'League Gothic': 400, 'Young Serif': 400, Grandstander: 400, 'Geist Mono': 500, 'Libre Caslon': 500 } // the weight each is made in; the others can be heavier
export const canBeBold = (font: string) => !(font in WEIGHTS)
/** What a font KapeCut has is written in at first. */
export const weightOf = (font: string) => WEIGHTS[font] ?? 700

/** The values that make a look; its place, its words and its times are the user's. */
export const LOOK_KEYS = ['font', 'weight', 'caps', 'align', 'form', 'color', 'ground', 'accent', 'edge', 'edgew', 'shadow', 'round', 'in', 'out', 'inlen', 'outlen', 'size'] as const

const least = (size: Size) => Math.min(size.w, size.h) / 1080
/** All the values of a look for a film of this size. */
export const valuesOf = (look: Look, size: Size): PartEdit => {
  const all = { ...DEFAULTS[look.kind], ...look.values }
  return { ...all, ...(typeof all.size === 'number' && { size: Math.round(all.size * least(size)) }) }
}
/** The box a look has at first. */
export function boxOf(look: Look, size: Size) {
  if (look.full) return { x: 0, y: 0, w: size.w, h: size.h }
  const h = Math.max(2, Math.round(look.h * least(size)))
  const w = look.w ? Math.round((size.w > size.h ? (look.wide ?? look.w) : look.w) * size.w) : h
  const hold = (at: number, long: number, room: number) => Math.round(Math.min(Math.max(at * room - long / 2, 0), room - long))
  return { x: hold(look.at[0], w, size.w), y: hold(look.at[1], h, size.h), w, h }
}
/** A new thing of this look from `time` on. duration: of the film, which it does not run past. */
export function entryOf(look: Look, size: Size, time: number, duration: number, id: string): OverEntry {
  const long = Math.min(look.seconds, duration)
  const from = look.seconds === Infinity ? 0 : Math.max(0, Math.min(time, duration - Math.min(1, long)))
  return { id, kind: look.kind, ...(look.kind === 'shape' && { label: look.name }), ...(look.text !== undefined && { text: look.text }), from, to: Math.min(duration, from + long), ...boxOf(look, size), ...valuesOf(look, size) }
}
/** What a change of a thing to another look sets. */
export const restyled = (look: Look, size: Size): PartEdit => Object.fromEntries(LOOK_KEYS.flatMap((k) => ((v) => (v === undefined ? [] : [[k, v]]))(valuesOf(look, size)[k])))
/** Which look a thing has, whatever was changed of its size. */
export const lookOf = (kind: OverKind, values: PartEdit, looks = LOOKS) =>
  looks.filter((l) => l.kind === kind).find((l) => Object.entries({ ...DEFAULTS[kind], ...l.values }).every(([k, v]) => k === 'size' || values[k as keyof PartEdit] === v))

/** A photo, a logo or a clip over the film: as it is, at 40% of the film's width, on the right near the top. */
export function pictureEntry(o: { file: string; width: number; height: number; seconds: number }, size: Size, time: number, duration: number, id: string): OverEntry {
  const [ratio, room] = [o.width / o.height, 0.05 * Math.min(size.w, size.h)]
  let w = size.w * (size.w > size.h ? 0.3 : 0.42)
  if (w / ratio > size.h * 0.36) w = size.h * 0.36 * ratio
  const h = Math.max(2, Math.round(w / ratio))
  const long = Math.min(o.seconds || 4, duration)
  const from = Math.max(0, Math.min(time, duration - Math.min(1, long)))
  const kind = o.seconds ? 'clip' : 'picture'
  return { id, kind, label: o.file.split('/').pop()!, file: o.file, from, to: Math.min(duration, from + long), x: Math.round(size.w - w - room), y: Math.round(size.h * 0.12), w: Math.round(w), h, ...DEFAULTS[kind], in: 'fade', out: 'fade', inlen: 0.3, outlen: 0.3 }
}
