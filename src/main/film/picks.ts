import { createHash } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { allOf, lengthOf, PICKS, reasonOf, type Pick, type Picks } from '../../renderer/agent/picks'
import { PHOTO_SECONDS } from '../../renderer/by-hand/place'
import type { Heard, Words } from '../../renderer/captions/captions'
import { fieldsOf, putFile, readJson } from './files'
import { pieceOf } from './moments'

// The moments the user's AI picked from many clips (#152, ADR 0045), and what KapeCut checks of them. What it can put right by itself it does: asking the AI again costs the user.

export const MOST_PICKS = 120 // Scenes in one film
const CHAPTERS = 12
const LENGTH = [5, 1800] // seconds a film is asked to be at least and at most
const OFF = 0.25 // how far off that the length may be, as a part of it
const LEAST = 0.8 // seconds of a pick that lost a piece
const AIR = 0.08 // seconds left before the first and after the last word
const say = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '')

/** What an AI or a hand wrote as the picks. null: nothing that can be used. photos: what of the user's pictures may be in it. */
export function picksOf(json: unknown, clips: readonly Own[], photos: readonly string[] = []): Picks | null {
  const { seconds, chapters } = fieldsOf(json)
  if (!Array.isArray(chapters)) return null
  const byFile = new Map(clips.map((c) => [c.file, c]))
  const all = chapters.slice(0, 4 * CHAPTERS).flatMap((c, i) => {
    const { name, picks } = fieldsOf(c)
    const its = (Array.isArray(picks) ? picks : []).slice(0, 4 * MOST_PICKS).flatMap((p): Pick[] => {
      const { file, from, to, why, reason, silent, out } = fieldsOf(p)
      const photo = typeof file === 'string' && photos.includes(file)
      const lasts = Number(to) - (Number(from) || 0)
      const piece = photo ? { file: file as string, from: 0, to: lasts >= 1 && lasts <= 20 ? lasts : PHOTO_SECONDS } : pieceOf(p, byFile)
      return piece ? [{ ...piece, why: say(why, 200), reason: reasonOf(reason), ...(silent === true && { silent }), ...(out === true && { out }) }] : []
    })
    return its.length ? [{ name: say(name, 60) || `Part ${i + 1}`, picks: its }] : []
  })
  const flat = all.slice(0, CHAPTERS)
  flat.at(-1)?.picks.push(...all.slice(CHAPTERS).flatMap((c) => c.picks)) // more chapters than that are one
  const wanted = Number(seconds)
  return { seconds: Math.min(LENGTH[1], Math.max(LENGTH[0], Number.isFinite(wanted) && wanted > 0 ? wanted : lengthOf(flat.flatMap((c) => c.picks)))), chapters: flat }
}
type Own = { file: string; seconds: number; voice: string | null }

/** A cut that is in no word. to the outside: the word stays whole in the piece; else it is left out. */
function offWords(words: Heard, at: number, side: 'from' | 'to', outside: boolean, seconds: number) {
  const i = words.findIndex(([, a, b]) => a < at - 0.01 && b > at + 0.01)
  if (i < 0) return at
  const [, a, b] = words[i]
  const before = (side === 'from') === outside
  // Half way to the next word at most: that one is not touched either.
  const cut = before ? Math.max(a - AIR, i ? (words[i - 1][2] + a) / 2 : 0) : Math.min(b + AIR, i + 1 < words.length ? (b + words[i + 1][1]) / 2 : seconds)
  return Math.round(Math.min(seconds, Math.max(0, cut)) * 100) / 100
}

/** The same with no cut inside a word and no second of a clip in it twice. Pure. */
export function mendPicks(given: Picks, clips: readonly Own[], words: Words): Picks {
  const byFile = new Map(clips.map((c) => [c.file, c]))
  const taken = new Map<string, [number, number][]>()
  const chapters = given.chapters.map((c) => ({
    ...c,
    picks: c.picks.flatMap((p): Pick[] => {
      if (p.out) return [p]
      const clip = byFile.get(p.file)
      const had = taken.get(p.file) ?? []
      if (!clip) { // a photo
        if (had.length) return []
        taken.set(p.file, [[0, 1]])
        return [p]
      }
      const heard = (!p.silent && clip.voice && Object.hasOwn(words, clip.voice) && words[clip.voice]) || []
      let [from, to] = [offWords(heard, p.from, 'from', true, clip.seconds), offWords(heard, p.to, 'to', true, clip.seconds)]
      for (const [a, b] of had) {
        if (to <= a || from >= b) continue
        if (from >= a && to <= b) return []
        if (from < a && to > b) from - a > b - to ? (from = b) : (to = a) // around it: the longer side stays
        else if (from < a) to = a
        else from = b
        ;[from, to] = [offWords(heard, from, 'from', false, clip.seconds), offWords(heard, to, 'to', false, clip.seconds)]
      }
      if (to - from < LEAST && !(to - from >= p.to - p.from)) return []
      taken.set(p.file, [...had, [from, to]])
      return [{ ...p, from, to }]
    }),
  }))
  return { ...given, chapters: chapters.filter((c) => c.picks.length) }
}

/** What is wrong with them that only the AI can put right, for the AI. '' when all is well. */
export function wrongWith(picks: Picks | null): string {
  if (!picks || !allOf(picks).length) return 'Nothing in the file could be used. Write it as the instructions say, with files and seconds that are in the list.'
  const [count, long] = [allOf(picks).length, lengthOf(allOf(picks))]
  if (count > MOST_PICKS) return `There are ${count} moments: at most ${MOST_PICKS} fit one film.`
  const [is, was] = [long, picks.seconds].map(Math.round)
  return long > picks.seconds * (1 + OFF) ? `Together they last ${is} seconds, and the film is to last ${was}. Take some out, or make them shorter.` : long < picks.seconds * (1 - OFF) ? `Together they last only ${is} seconds, and the film is to last ${was}. Add more.` : ''
}

/** No more than fit one film: of too many some go all along it, never the first or the last. */
export function atMost(picks: Picks): Picks {
  const count = allOf(picks).length
  if (count <= MOST_PICKS) return picks
  const keep = new Set(Array.from({ length: MOST_PICKS }, (_, i) => Math.round((i * (count - 1)) / (MOST_PICKS - 1))))
  let n = 0
  return { ...picks, chapters: picks.chapters.map((c) => ({ ...c, picks: c.picks.filter((p) => p.out || keep.has(n++)) })) }
}
/** What picks are for: the words of the user and their files. Once either is another, they are picked anew. */
export const meantFor = (notes: string, files: readonly string[]) => createHash('sha256').update(JSON.stringify([notes, files])).digest('hex').slice(0, 12)
/** of: only those KapeCut kept for that; else whatever an AI wrote. */
export async function readPicks(project: string, clips: readonly Own[], photos: readonly string[], of?: string) {
  const json = await readJson(join(project, PICKS))
  return of !== undefined && fieldsOf(json).for !== of ? null : picksOf(json, clips, photos)
}
export const putPicks = (project: string, picks: Picks, of: string) => putFile(join(project, PICKS), `${JSON.stringify({ version: 1, for: of, ...picks }, null, 1)}\n`)
export const dropPicks = (project: string) => rm(join(project, PICKS), { force: true, maxRetries: 5 })
