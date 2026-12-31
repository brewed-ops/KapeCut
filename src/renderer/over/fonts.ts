import archivoBlack from '../styles/fonts/archivo-black-latin.woff2?url'
import archivoBlackExt from '../styles/fonts/archivo-black-latin-ext.woff2?url'
import geist from '../styles/fonts/geist-latin.woff2?url'
import geistExt from '../styles/fonts/geist-latin-ext.woff2?url'
import geistMono from '../styles/fonts/geist-mono-latin.woff2?url'
import archivo from '../../../skills/templates/lost-on-the-map/fonts/archivo.woff2?url'
import caslon from '../../../skills/templates/lost-on-the-map/fonts/libre-caslon-italic.woff2?url'
import figtree from '../../../skills/templates/one-dot/fonts/figtree.woff2?url'
import leagueGothic from '../../../skills/templates/red-thread/fonts/league-gothic.woff2?url'
import grandstander from '../../../skills/templates/stickman/fonts/grandstander.woff2?url'
import youngSerif from '../../../skills/templates/water-line/fonts/youngserif.woff2?url'

import { FILM_BRAND, type Brand } from '../brand/brand'
import { projectUrl } from '../viewer/project'

/** A font a Scene's page can load. */
export type ShippedFont = { family: string; url: string; weight?: string; unicodeRange?: string }
const EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' // as in styles/fonts.css
const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'

/** The fonts that come with KapeCut, for words over the film and captions (ADR 0031). All are under the SIL Open Font License, whose texts lie beside them. */
export const FONTS: ShippedFont[] = [
  { family: 'Archivo Black', url: archivoBlack, unicodeRange: LATIN },
  { family: 'Archivo Black', url: archivoBlackExt, unicodeRange: EXT },
  { family: 'Archivo', url: archivo, weight: '100 900' },
  { family: 'Geist', url: geist, weight: '100 900', unicodeRange: LATIN },
  { family: 'Geist', url: geistExt, weight: '100 900', unicodeRange: EXT },
  { family: 'Geist Mono', url: geistMono },
  { family: 'League Gothic', url: leagueGothic },
  { family: 'Figtree', url: figtree, weight: '300 900' },
  { family: 'Young Serif', url: youngSerif },
  { family: 'Libre Caslon', url: caslon, weight: '400 700' },
  { family: 'Grandstander', url: grandstander },
].map((f) => ({ ...f, url: new URL(f.url, location.href).href }))
export const FAMILIES = [...new Set(FONTS.map((f) => f.family))]

/** The files of the film's Brand (ADR 0041), as its pages load them. */
export const brandFonts = (brand: Brand | null): ShippedFont[] => {
  const own = Object.values(brand?.fonts ?? {}).flatMap(({ family, file }) => (file ? [{ family, url: new URL(projectUrl(`${FILM_BRAND}/${file}`), location.href).href }] : []))
  return own.filter((f, i) => own.findIndex((o) => o.family === f.family) === i)
}
/** All a page of the film can load. own: the Brand's, which take the place of one of ours by that name. */
export const fontsWith = (own: ShippedFont[] = []): ShippedFont[] => (own.length ? [...FONTS.filter((f) => !own.some((o) => o.family === f.family)), ...own] : FONTS)

const here = new Set<string>()
/** Has them in this page too, for the previews. A Brand's font by the name of one of ours is not: the window itself is written in those. */
export function loadHere(own: ShippedFont[] = []) {
  for (const { family, url, ...more } of [...FONTS, ...own.filter((f) => !FAMILIES.includes(f.family))]) {
    if (here.has(url)) continue
    here.add(url)
    document.fonts.add(new FontFace(family, `url("${url}")`, more))
  }
}
