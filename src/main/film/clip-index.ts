import { createHash } from 'node:crypto'
import { readdir, rm } from 'node:fs/promises'
import type { Clip } from '../../renderer/footage/footage'
import type { Heard, Words } from '../../renderer/captions/captions'
import { lookedAt, apart, putPicture, readPictures, TILE, tileOf, type Looked, type Stretch } from './clip-looks'
import { FILM, filmPath, putFile } from './files'

// What the user's AI gets to read of many clips (#152, ADR 0045): a line of text for each stretch and sheets with the pictures of many, in groups it takes one at a time.

const ON_SHEET = { wide: { cols: 6, rows: 5 }, tall: { cols: 10, rows: 3 } } // what fits one picture an AI sees at full size, some 1.1 million pixels
const GAP = 4 // px
const GROUP = 120 // stretches: four sheets
const ALIKE = 5 // levels two pictures may be apart to count as nearly the same
const FLAT = 12 // levels between the lightest and the darkest of a picture that is like too many others

/** One stretch among all: n is its number, which stands on its picture too. like: the number of an earlier one that looks nearly the same. */
export type Line = Stretch & { n: number; clip: number; tile: number; like?: number }
/** Some of them, for one reading. key: another one once anything in it is another. */
export type Group = { key: string; lines: Line[] }

/** All stretches of these clips in order, each with a number. */
export function linesOf(clips: Clip[], looked: ReadonlyMap<string, Looked | null>): Line[] {
  const all: Line[] = []
  const signs: { n: number; clip: number; sign: Uint8Array; flat: boolean }[] = []
  for (const [c, clip] of clips.entries())
    for (const [tile, s] of (looked.get(clip.file)?.stretches ?? []).entries()) {
      const n = all.length + 1
      const sign = Uint8Array.from(Buffer.from(s.sign, 'base64'))
      const flat = Math.max(...sign) - Math.min(...sign) < FLAT
      const like = flat ? undefined : signs.find((o) => o.clip !== c && !o.flat && apart(o.sign, sign) < ALIKE)
      signs.push({ n, clip: c, sign, flat })
      all.push({ ...s, n, clip: c, tile, ...(like && { like: like.n }) })
    }
  return all
}
/** In groups, the last one not a small rest. */
export function groupsOf(clips: Clip[], lines: Line[]): Group[] {
  const count = Math.max(1, Math.ceil(lines.length / GROUP))
  return Array.from({ length: count }, (_, i) => lines.slice(Math.round((i * lines.length) / count), Math.round(((i + 1) * lines.length) / count)))
    .filter((l) => l.length)
    .map((lines) => ({ key: createHash('sha256').update(JSON.stringify(lines.map((l) => [clips[l.clip].file, l.from, l.to, l.sign]))).digest('hex').slice(0, 12), lines }))
}

const clock = (t: number) => String(Math.round(t * 10) / 10)
/** What is said between two seconds of a sound: each word where its middle is. */
export const saidIn = (words: Heard | undefined, from: number, to: number) => (words ?? []).filter(([, a, b]) => (a + b) / 2 >= from && (a + b) / 2 < to).map(([w]) => w).join(' ')
/** The group as text. What is said in the clips is somebody's words: it stands in quotes, as JSON has them. */
export function textOf(clips: Clip[], looked: ReadonlyMap<string, Looked | null>, words: Words, { lines }: Group): string {
  let at = -1
  return lines.flatMap((l) => {
    const clip = clips[l.clip]
    const { filmed, speaks = [] } = looked.get(clip.file)!
    const heard = clip.voice !== null && Object.hasOwn(words, clip.voice)
    const talks = speaks.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, l.to) - Math.max(a, l.from)), 0)
    const said = heard ? saidIn(words[clip.voice!], l.from, l.to) : ''
    const says = said ? JSON.stringify(said) : talks >= 0.5 ? (heard ? 'sound, no words' : `sound for ${Math.round(talks)} s`) : ''
    const what = [...l.marks.map((m) => ({ empty: 'nothing to see', borders: 'black or plain borders' })[m as string] ?? m), ...(l.like ? [`looks like ${l.like}`] : []), ...(says ? [says] : [])].join(', ')
    const head = l.clip === at ? [] : [`${at < 0 ? '' : '\n'}${JSON.stringify(clip.file)} ${clock(clip.seconds)} s, ${clip.width > clip.height ? 'wide' : clip.width < clip.height ? 'upright' : 'square'}${filmed ? `, filmed ${filmed}` : ''}`]
    at = l.clip
    return [...head, `${l.n}: ${clock(l.from)} to ${clock(l.to)}${what ? `, ${what}` : ''}`]
  }).join('\n')
}

// The digits, 3 x 5, a row in each number: sheets need no font, which not every ffmpeg can draw.
const DIGITS = [[7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1], [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 1, 1, 1], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7]]
const DOT = 4 // px
/** Writes a number on a dark plate in the upper left of a picture. */
function writeNumber(px: Uint8Array, wide: number, x: number, y: number, n: number) {
  const digits = [...String(n)].map(Number)
  const set = (i: number, j: number, v: number) => px.fill(v, 3 * ((y + j) * wide + x + i), 3 * ((y + j) * wide + x + i) + 3)
  const [w, h] = [(4 * digits.length + 1) * DOT, 7 * DOT]
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(i, j, 0)
  digits.forEach((d, k) => DIGITS[d].forEach((row, r) => [4, 2, 1].forEach((bit, c) => {
    if (row & bit) for (let j = 0; j < DOT; j++) for (let i = 0; i < DOT; i++) set((4 * k + 1 + c) * DOT + i, (r + 1) * DOT + j, 255)
  })))
}

/** Writes the sheets of a group and resolves to their names and the numbers on each. Wide and upright clips are not on one sheet: both fill theirs. */
export async function putSheets(project: string, clips: Clip[], group: Group, name: string, stop: AbortSignal): Promise<{ picture: string; from: number; to: number }[]> {
  const sheets: { picture: string; from: number; to: number }[] = []
  const pictures = new Map<number, Buffer>()
  for (const tall of [false, true]) {
    const mine = group.lines.filter((l) => tileOf(clips[l.clip]).h > TILE.short === tall)
    const { cols, rows } = ON_SHEET[tall ? 'tall' : 'wide']
    const { w, h } = tall ? { w: TILE.short, h: TILE.long } : { w: TILE.long, h: TILE.short }
    for (let i = 0; i < mine.length; i += cols * rows) {
      const on = mine.slice(i, i + cols * rows)
      const [width, height] = [Math.min(on.length, cols) * (w + GAP) - GAP, Math.ceil(on.length / cols) * (h + GAP) - GAP]
      const px = Buffer.alloc(width * height * 3, 255)
      for (const [k, l] of on.entries()) {
        if (!pictures.has(l.clip)) pictures.set(l.clip, await readPictures(project, clips[l.clip].file, stop))
        const from = pictures.get(l.clip)!
        const [x, y] = [(k % cols) * (w + GAP), Math.floor(k / cols) * (h + GAP)]
        for (let j = 0; j < h; j++) from.copy(px, 3 * ((y + j) * width + x), 3 * w * (l.tile * h + j), 3 * w * (l.tile * h + j + 1))
        writeNumber(px, width, x, y, l.n)
      }
      const file: string = `${name}-${sheets.length + 1}.jpg`
      await putPicture(filmPath(project, file), px, width, height, stop)
      sheets.push({ picture: `${FILM}/${file}`, from: on[0].n, to: on.at(-1)!.n })
    }
  }
  return sheets
}

/** Lays one group ready for the AI: its text and its sheets, in place of those of any other. */
export async function layGroup(project: string, clips: Clip[], looked: ReadonlyMap<string, Looked | null>, words: Words, group: Group, stop: AbortSignal) {
  await dropGroup(project)
  const sheets = await putSheets(project, clips, group, 'sheet', stop)
  await putFile(filmPath(project, 'stretches.txt'), `${textOf(clips, looked, words, group)}\n`)
  return { text: `${FILM}/stretches.txt`, sheets }
}
/** One small picture of each of these pieces, numbered as they are given: where words have room is seen on it. None for a clip that was not looked at. */
export async function layPieces(project: string, clips: Clip[], pieces: { file: string; from: number; to: number }[], stop: AbortSignal) {
  await dropGroup(project)
  const mine = clips.filter((c) => pieces.some((p) => p.file === c.file))
  const all = linesOf(mine, new Map(await Promise.all(mine.map(async (c) => [c.file, await lookedAt(project, c)] as const))))
  const lines = pieces.flatMap(({ file, from, to }, i) => {
    const shared = (l: Line) => Math.min(to, l.to) - Math.max(from, l.from)
    const [most] = all.filter((l) => mine[l.clip].file === file && shared(l) > 0).sort((a, b) => shared(b) - shared(a))
    return most ? [{ ...most, n: i + 1 }] : []
  })
  return putSheets(project, mine, { key: '', lines }, 'sheet', stop)
}
export async function dropGroup(project: string) {
  for (const f of await readdir(filmPath(project, '')).catch(() => [])) if (/^(sheet-\d+\.jpg|stretches\.txt)$/.test(f)) await rm(filmPath(project, f), { force: true, maxRetries: 5 })
}
