import { contrast } from '../captions/captions'
import { LOOKS, weightOf, type Look } from '../over/looks'
import { DEFAULTS, type OverEntry, type OverItem, type OverKind } from '../over/over'
import type { PartEdit, SceneEdits } from '../viewer/edits'
import type { Size } from '../viewer/project'
import { freeArea, isNineSixteen, PLATFORMS, type PlatformId } from '../zone/zone'
import { captionsOf, FILM_BRAND, mainColours, type Brand, type Ground } from './brand'

// What a film's Brand (ADR 0041) gives the film that is edited by hand. Without one all of it is as KapeCut has it.

const HEADLINE = 80 // letters this large, in a film whose shorter side is 1080, are a headline
const EDGE = 3 // to one: letters stand out from their edge
const bestOn = (ground: string, all: string[]) => all.reduce((a, b) => (contrast(b, ground) > contrast(a, ground) ? b : a))

/** The values of words or a shape with the Brand's font and colours. size: of its letters, in a film whose shorter side is 1080. What the Brand does not name stays. */
function dressed(kind: OverKind, v: PartEdit, brand: Brand, size: number): PartEdit {
  const named = (use: string) => brand.colours.filter((c) => c.use === use).map((c) => c.hex)
  const { ground, words, accent } = mainColours(brand)
  const accents = named('accent').length > 0
  if (kind === 'shape') return { ...v, ...(accents && { color: accent }) }
  if (kind !== 'words') return v
  const { family, file } = brand.fonts[size >= HEADLINE ? 'headline' : 'text']
  const next: PartEdit = { ...v, font: family, weight: file ? 400 : weightOf(family), ...(accents && { accent }) }
  const over = named('words').length ? bestOn('#000000', named('words')) : undefined // over a picture: light letters have a dark shadow
  if (v.form === 'step') {
    if (over) next.color = over
    next.ground = bestOn(next.accent!, [ground, words, '#000000', '#ffffff']) // the number in its circle
  } else if (v.ground) {
    if (named('ground').length || over) Object.assign(next, { ground, color: contrast(words, ground) >= 4.5 ? words : bestOn(ground, ['#000000', '#ffffff']) })
  } else if (over) next.color = over
  if (v.edge && contrast(next.color ?? '#ffffff', v.edge) < EDGE) next.edge = bestOn(next.color ?? '#ffffff', ['#000000', '#ffffff'])
  return next
}

/** The ready words and shapes, with the Brand's font and colours. */
export const looksIn = (brand: Brand | null): Look[] =>
  brand ? LOOKS.map((l) => ({ ...l, values: dressed(l.kind, { ...(l.kind === 'words' && { accent: DEFAULTS.words.accent }), ...l.values }, brand, typeof l.values.size === 'number' ? l.values.size : 0) })) : LOOKS

/** What has to change for the words and shapes that are over the film to have them too, by id: hand edits. */
export function toBrand(items: readonly OverItem[], brand: Brand, film: Size): SceneEdits {
  const k = Math.min(film.w, film.h) / 1080
  return Object.fromEntries(items.flatMap((item) => {
    const { font, weight, color, ground, accent, edge } = item
    const was: PartEdit = item.kind === 'words' ? { font, weight, color, ground, accent, edge } : { color }
    const now = dressed(item.kind, { ...was, form: item.form }, brand, (typeof item.size === 'number' ? item.size : 0) / k)
    const changed = Object.entries(was).flatMap(([key, v]) => ((to) => (to === v ? [] : [[key, to]]))(now[key as keyof PartEdit]))
    return changed.length ? [[item.id, Object.fromEntries(changed)]] : []
  }))
}

/** How captions are when they are put on. last: how they were when they were taken off, which wins. */
export const captionsBegin = (brand: Brand | null, last: object): object => (!brand ? { look: 'lit', ...last } : Object.keys(last).length ? last : captionsOf(brand))

export type FilmLogo = { file: string; says: string; on: Ground }
/** The logos in the film's folder. */
export function logosOf(brand: Brand | null): FilmLogo[] {
  const all = (['dark', 'light'] as const).flatMap((on) => ((logo) => (logo ? [{ file: `${FILM_BRAND}/${logo.file}`, on }] : []))(brand?.logos[on]))
  const once = all.filter((l, i) => all.findIndex((o) => o.file === l.file) === i)
  return once.map((l) => ({ ...l, says: once.length > 1 ? `Logo for ${l.on} grounds` : 'Logo' }))
}

/** A logo over the whole film: at the top right of what the apps leave free, never cut or stretched. A tall film nobody chose an app for may go to any of them. */
export function logoEntry(o: { file: string; width: number; height: number }, size: Size, platforms: readonly PlatformId[], duration: number, id: string): OverEntry {
  const free = freeArea(platforms, size)
  const [zone] = free.length ? free : isNineSixteen(size) ? freeArea(PLATFORMS.map((p) => p.id), size) : [{ x: 0, y: 0, ...size }]
  const gap = Math.round(Math.min(size.w, size.h) * 0.04)
  const k = Math.min((size.w * (size.w > size.h ? 0.16 : 0.26)) / o.width, (Math.min(size.w, size.h) * 0.14) / o.height, (zone.h - 2 * gap) / o.height)
  const [w, h] = [o.width, o.height].map((n) => Math.round(n * k * 1000) / 1000) // not whole pixels, which would cut a sliver off a small one
  return { id, kind: 'picture', label: 'Logo', file: o.file, from: 0, to: duration, x: Math.floor(zone.x + zone.w - gap - w), y: Math.ceil(zone.y + gap), w, h, ...DEFAULTS.picture }
}

/** The Brand's colours, each once, with what it is for. */
export function colourNames({ colours }: Brand) {
  return [...new Set(colours.map((c) => c.hex))].map((hex) => ({ hex, name: `${hex}, ${colours.filter((c) => c.hex === hex).map((c) => c.use).join(' and ')}` }))
}
