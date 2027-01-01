import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Words } from '../../renderer/captions/captions'
import type { Clip } from '../../renderer/footage/footage'
import { reasonOf, type Reason } from '../../renderer/agent/picks'
import { hiddenHome } from '../brief'
import { saidIn, type Group } from './clip-index'
import { FILM, fieldsOf, filmPath, putFile, readJson } from './files'

// The good moments of many clips, as the user's AI wrote them down (#152, ADR 0045): a file for each group it went through, so none is gone through twice.

const HOME = 'moments'
export const MOST_MOMENTS = 45 // of one group
const SHORTEST = 0.5 // seconds
/** A piece of one clip. shows: in the AI's words. good: 1 to 3. */
export type Moment = { file: string; from: number; to: number; shows: string; good: number; reason: Reason }

/** The file the AI writes for a group, as the AI names it. */
export const momentsFile = ({ key }: Group) => `.kapecut/${HOME}/${key}.json`
const text = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '')
/** What an AI says of a piece of a clip, its times inside that. null: of no clip that is there, or too short. */
export function pieceOf(json: unknown, clips: ReadonlyMap<string, Pick<Clip, 'seconds'>>): { file: string; from: number; to: number } | null {
  const { file, from, to } = fieldsOf(json)
  const clip = typeof file === 'string' ? clips.get(file) : undefined
  if (!clip || typeof from !== 'number' || typeof to !== 'number' || !Number.isFinite(from) || !Number.isFinite(to)) return null
  const [a, b] = [Math.max(0, from), Math.min(clip.seconds, to)].map((t) => Math.round(t * 100) / 100)
  return b - a >= SHORTEST ? { file: file as string, from: a, to: b } : null
}
/** What was written down for a group. null: nothing that can be used. */
export async function readMoments(project: string, clips: Clip[], group: Group): Promise<Moment[] | null> {
  const { moments } = fieldsOf(await readJson(join(project, momentsFile(group))))
  if (!Array.isArray(moments)) return null
  const byFile = new Map(clips.map((c) => [c.file, c]))
  return moments.slice(0, 4 * MOST_MOMENTS).flatMap((m) => {
    const piece = pieceOf(m, byFile)
    const { shows, good, reason } = fieldsOf(m)
    return piece ? [{ ...piece, shows: text(shows, 200), good: good === 3 || good === 1 ? good : 2, reason: reasonOf(reason) }] : []
  })
}
/** Takes away what was written down for clips that are others now. */
export async function dropMoments(project: string, groups: Group[]) {
  const home = join(hiddenHome(project), HOME)
  const keep = new Set(groups.map((g) => `${g.key}.json`))
  for (const f of await readdir(home).catch(() => [])) if (!keep.has(f)) await rm(join(home, f), { force: true, maxRetries: 5 })
}

/** All of them as text for the run that makes something of them, clip after clip. */
export async function putMoments(project: string, clips: Clip[], moments: Moment[], words: Words, filmed: (file: string) => string | undefined) {
  const lines = clips.flatMap((clip) => {
    const mine = moments.filter((m) => m.file === clip.file).sort((a, b) => a.from - b.from)
    if (!mine.length) return []
    const when = filmed(clip.file)
    return [
      `\n${JSON.stringify(clip.file)} ${Math.round(clip.seconds * 10) / 10} s, ${clip.width > clip.height ? 'wide' : clip.width < clip.height ? 'upright' : 'square'}${when ? `, filmed ${when}` : ''}`,
      ...mine.map((m) => {
        const said = clip.voice ? saidIn(Object.hasOwn(words, clip.voice) ? words[clip.voice] : undefined, m.from, m.to) : ''
        return `${m.from} to ${m.to}, good ${m.good}, ${m.reason}: ${m.shows}${said ? ` Says: ${JSON.stringify(said)}` : ''}`
      }),
    ]
  })
  await putFile(filmPath(project, 'moments.txt'), `${lines.join('\n').trim()}\n`)
  return `${FILM}/moments.txt`
}
