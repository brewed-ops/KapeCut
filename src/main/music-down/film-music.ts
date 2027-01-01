import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { spokenIn } from '../../renderer/pauses/pauses'
import type { SpeechNow, Span } from '../../renderer/viewer/loud'
import { parseProject, type Audio } from '../../renderer/viewer/project'
import type { VolumePoint } from '../../renderer/viewer/sounds'
import { readBrief } from '../brief'
import { wordsIn } from '../captions'
import { fieldsOf, filmPath, putJson, readJson } from '../film/files'
import { readAssets } from '../footage'
import { detectedIn } from '../pauses'
import { saveSounds } from '../project-files'
import { loudnessOf } from './loudness'
import { withMusicDown } from './place'

// Music goes down under a voice (ADR 0043): its Volume points, written where the film has somebody speak now.

const LAID = 'music-down.json'
const KEPT = 500 // lists of points it knows as its own, those in the film last: more than Undo can go back to
const EFFECT = 5 // s: a shorter sound is an effect and no music

/** What KapeCut knows its points by. Not the points: a long talk has thousands. */
const markOf = (points: VolumePoint[]) => createHash('sha256').update(JSON.stringify(points.map((p) => [p.time, p.volume]))).digest('base64url').slice(0, 22)

/**
 * Places them again. Resolves to the sounds as the film has them now, whether that changed anything, and the places in it of those whose points are KapeCut's: all other
 * points are the user's or the AI's, and stay.
 */
export async function musicDown(project: string, { strips, lengths, loud }: SpeechNow): Promise<{ audio: Audio[]; placed: number[]; changed: boolean }> {
  const { points: known } = fieldsOf(await readJson(filmPath(project, LAID)))
  const marks = new Set((Array.isArray(known) ? known : []).filter((m) => typeof m === 'string'))
  const [words, detected] = await Promise.all([wordsIn(project), detectedIn(project)])
  /** What the detector heard and the words are known together, as for the pauses (ADR 0040); how loud it is only counts without both. */
  const whenIn = (file: string, loud: Span[]): Span[] => {
    const [heard, said] = [detected.get(file)?.speech, Object.hasOwn(words, file) ? words[file] : undefined]
    return heard || said ? spokenIn({ speech: heard ?? [], words: said ?? [] }).map(({ from, to }) => [from, to]) : loud
  }
  const spoken = new Map(Object.entries(loud).map(([file, spans]) => [file, whenIn(file, spans)]))
  const isNew = (await readBrief(project))?.music === true
  const fresh = new Set(isNew ? (await readAssets(project)).flatMap((f) => (f.kind === 'sound' && !f.voice && f.seconds >= EFFECT ? [f.file] : [])) : [])
  // Measured only for music that goes down, so a film without costs nothing.
  const { audio: had } = parseProject(await readJson(join(project, 'project.json')))
  const music = had.filter((a) => a.scene === undefined && !spoken.has(a.file) && !a.locked && (a.down ?? (fresh.has(a.file) ? 1 : 0)) > 0).map((a) => a.file)
  const loudness = music.length ? await loudnessOf(project, [...music, ...[...spoken].flatMap(([file, spans]) => (spans.length ? [file] : []))]) : new Map<string, number>()
  const ours = (points: VolumePoint[]) => marks.has(markOf(points))
  let audio: Audio[] = []
  const place = (now: Audio[]) => {
    audio = withMusicDown(now, { strips, lengths, spoken, fresh, loudness }, ours)
    // Those in the film are the newest again, so they are never the ones that are forgotten
    audio.forEach((a, i) => {
      const mark = a.points && markOf(a.points)
      if (mark && (a.points !== now[i].points || marks.has(mark))) marks.delete(mark), marks.add(mark)
    })
    return audio
  }
  // Known before they are in the film: points nobody knows count as the user's for good.
  const note = async () => {
    const all = [...marks].slice(-KEPT)
    if (all.at(-1) !== (known as unknown[] | undefined)?.at(-1)) await putJson(project, LAID, { version: 1, points: all })
  }
  place(parseProject(await readJson(join(project, 'project.json'))).audio)
  await note()
  const changed = await saveSounds(project, place, undefined, true)
  if (changed) await note() // the film was another one by then
  return { audio, placed: audio.flatMap((a, i) => (a.down && a.points && ours(a.points) ? [i] : [])), changed }
}
