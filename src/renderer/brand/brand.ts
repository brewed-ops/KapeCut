import { contrast, hex, READS, type CaptionLook } from '../captions/captions'

// A Brand (ADR 0041): what it holds, and the choices everyone who draws with one makes alike. main/brand/ keeps them.

export const USES = ['ground', 'words', 'accent'] as const
export type Use = (typeof USES)[number]
/** file: beside its brand.json. clear: it has no ground of its own. */
export type Logo = { file: string; clear: boolean }
/** file: the user's own, beside its brand.json. Without one it is a font KapeCut has. */
export type BrandFont = { family: string; file?: string }
/** logos: by the ground they are for. captions: '' is the look of captions without one. */
export type Brand = { name: string; logos: { dark?: Logo; light?: Logo }; colours: { hex: string; use: Use }[]; fonts: { headline: BrandFont; text: BrandFont }; captions: CaptionLook | '' }
export type Ground = keyof Brand['logos']
export type FontRole = keyof Brand['fonts']
/** What Settings shows. used: the one for new films. broken: those KapeCut cannot use, and why. */
export type Brands = { all: (Brand & { id: string })[]; broken: { id: string; name: string; why: string }[]; used: string | null }
/** What the user may set by hand. headline, text: a font KapeCut has. */
export type BrandChange = Partial<Pick<Brand, 'name' | 'colours' | 'captions'>> & { [R in FontRole]?: string }

/** Where a film keeps its own copy. */
export const FILM_BRAND = 'brand'
export const MOST_COLOURS = 6
const MB = 2 ** 20
/** Bytes. */
export const LIMITS = { logo: 10 * MB, font: 20 * MB }
export const NEW_BRAND: Brand = { name: 'My brand', logos: {}, colours: [], fonts: { headline: { family: 'Archivo Black' }, text: { family: 'Geist' } }, captions: 'lit' }

/** A colour as the user typed it, with or without #. */
export const hexOf = (text: string) => hex(`#${text.trim().replace(/^#/, '')}`)

const of = (brand: Brand, use: Use) => brand.colours.filter((c) => c.use === use).map((c) => c.hex)
/** The one of these that reads best on it. */
export const bestOn = (ground: string, all: string[]) => all.reduce((a, b) => (contrast(b, ground) > contrast(a, ground) ? b : a))

/** The first ground, the words that read best on it, and the first accent. What the Brand does not name is black or white, or the words. */
export function mainColours(brand: Brand) {
  const ground = of(brand, 'ground')[0] ?? '#111111'
  const named = of(brand, 'words')
  const words = bestOn(ground, named.length ? named : ['#ffffff', '#000000'])
  return { ground, words, accent: of(brand, 'accent')[0] ?? words }
}

/** What is hard to read, in words for the user. Each colour for words needs one ground it reads on, and each ground needs words. */
export function hardToRead(brand: Brand): string[] {
  const [grounds, words] = [of(brand, 'ground'), of(brand, 'words')]
  if (!grounds.length || !words.length) return []
  const reads = (a: string, b: string) => contrast(a, b) >= READS
  const lost = words.filter((w) => !grounds.some((g) => reads(w, g)))
  const bare = lost.length === words.length ? [] : grounds.filter((g) => !words.some((w) => reads(w, g)))
  return [...lost.map((w) => `${w} is hard to read on ${bestOn(w, grounds)}`), ...bare.map((g) => `No colour for words reads on ${g}`)]
}

/** The logo to put on this colour. */
export const logoOn = ({ logos }: Brand, colour: string): Logo | undefined => (contrast('#ffffff', colour) > contrast('#000000', colour) ? (logos.dark ?? logos.light) : (logos.light ?? logos.dark))

/** The Brand's captions as project.json's `captions` has them. A colour the Brand does not name stays the look's. */
export function captionsOf(brand: Brand) {
  const { family, file } = brand.fonts.text
  const { ground, words, accent } = mainColours(brand)
  const has = (use: Use) => of(brand, use).length > 0
  return { ...(brand.captions && { look: brand.captions }), font: file ? `"${family}"` : family, ...(has('words') && { color: words }), ...(has('ground') && { ground }), ...(has('accent') && { accent }) }
}

/** The colours of a picture, RGBA, the most used first. */
export function coloursIn(data: Uint8ClampedArray): string[] {
  const boxes = new Map<number, { count: number; sum: [number, number, number] }>() // colours that are nearly one
  let seen = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue // clear, or an edge that is half there
    seen++
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
    const box = boxes.get(key) ?? boxes.set(key, { count: 0, sum: [0, 0, 0] }).get(key)!
    box.count++
    for (const k of [0, 1, 2]) box.sum[k] += data[i + k]
  }
  const found: number[][] = []
  for (const { count, sum } of [...boxes.values()].sort((a, b) => b.count - a.count)) {
    if (count < seen * 0.01 || found.length === MOST_COLOURS) break
    const colour = sum.map((s) => Math.round(s / count))
    if (found.every((f) => Math.hypot(...f.map((v, k) => v - colour[k])) > 48)) found.push(colour)
  }
  return found.map((c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`)
}
