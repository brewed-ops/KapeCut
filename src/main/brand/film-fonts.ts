import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import type { Brand } from '../../renderer/brand/brand'

// The fonts of a film's Brand as files in the film (ADR 0041): a font KapeCut has is not on another computer, nor in a page that is opened alone.

/** The script beside them that a Scene loads them with. */
export const LOADER = 'fonts.js'
/** A file of a Brand is named by what is in it, so two of them never have one name. */
export const fileName = (what: 'logo' | 'font', bytes: Uint8Array, ext: string) => `${what}-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.${ext}`
/** The licence texts beside them. */
export const LICENCE = /^OFL-[a-z-]+\.txt$/

// From here and from out/main/ alike: the Templates lie beside KapeCut in every build
const FROM = join(__dirname, __dirname.endsWith('brand') ? '../../..' : '../..', 'skills/templates')
type Shipped = { files: { file: string; range?: string }[]; licence: string; weight?: string }
// Two files of one font: these letters are in the second
const EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF'
const two = (dir: string, name: string) => ({ files: [{ file: `${dir}/${name}-latin-ext.woff2`, range: EXT }, { file: `${dir}/${name}-latin.woff2`, range: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' }], licence: `${dir}/OFL-${name}.txt` })
const one = (dir: string, name: string, licence: string, weight?: string): Shipped => ({ files: [{ file: `${dir}/${name}.woff2` }], licence: `${dir}/OFL-${licence}.txt`, weight })
/** Those of renderer/over/fonts.ts, by family. */
const SHIPPED: Record<string, Shipped> = {
  'Archivo Black': two('built-in-the-dark/fonts', 'archivo-black'),
  Archivo: one('lost-on-the-map/fonts', 'archivo', 'archivo', '100 900'),
  Geist: { ...two('built-in-the-dark/fonts', 'geist'), weight: '100 900' },
  'Geist Mono': one('built-in-the-dark/fonts', 'geist-mono-latin', 'geist-mono'),
  'League Gothic': one('red-thread/fonts', 'league-gothic', 'leaguegothic'),
  Figtree: one('one-dot/fonts', 'figtree', 'figtree', '300 900'),
  'Young Serif': one('water-line/fonts', 'youngserif', 'youngserif'),
  'Libre Caslon': one('lost-on-the-map/fonts', 'libre-caslon-italic', 'caslon', '400 700'),
  Grandstander: one('stickman/fonts', 'grandstander', 'grandstander'),
}
export const FAMILIES = Object.keys(SHIPPED)

/** Puts the files of KapeCut's own fonts into the film's copy in dir, with their licences, and the script that loads all fonts of the Brand. */
export async function addFonts(dir: string, { fonts }: Brand) {
  const faces: [family: string, file: string, more: { weight?: string; unicodeRange?: string }][] = []
  for (const { family, file } of [fonts.headline, fonts.text]) {
    if (faces.some((f) => f[0] === family)) continue
    if (file) {
      faces.push([family, file, {}])
      continue
    }
    if (!Object.hasOwn(SHIPPED, family)) continue // one of a newer KapeCut
    const { files, licence, weight } = SHIPPED[family]
    for (const { file, range } of files) {
      const bytes = await readFile(join(FROM, file))
      const name = fileName('font', bytes, 'woff2')
      await writeFile(join(dir, name), bytes)
      faces.push([family, name, { weight, unicodeRange: range }])
    }
    await copyFile(join(FROM, licence), join(dir, basename(licence)))
  }
  await writeFile(join(dir, LOADER), `// The fonts of this film's Brand, made by KapeCut. In a Scene: <script src="brand/${LOADER}"></script>, and brandFonts in window.ready.
window.brandFonts = (() => {
  const from = document.currentScript.src
  const faces = ${JSON.stringify(faces)}
  return Promise.all(faces.map(([family, file, more]) => {
    const face = new FontFace(family, \`url("\${new URL(file, from).href}")\`, more)
    document.fonts.add(face)
    return face.load()
  }))
})()
`)
}
