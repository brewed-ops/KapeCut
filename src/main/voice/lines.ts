import { createHash } from 'node:crypto'
import type { Heard } from '../../renderer/captions/captions'
import { frameCount } from '../../renderer/viewer/project-time'
import { isVoiceOf } from '../../renderer/viewer/sounds'
import type { Audio } from '../../renderer/viewer/project'
import { fieldsOf } from '../film/files'

// The lines a film's voice says (ADR 0030), and where they go. Pure: voice.ts has them made.

export const FOLDER = 'voice'
const LEAD = 0.3 // s of a Scene before its first word
const TAIL = 0.35 // s after the last one
const LAST = 1.2 // the same at the end of the film, which is held for a moment
const MOST = 1000 // characters of one line

/** A Scene of the plan with what is said in it, '' for nothing. */
export type Line = { scene: string; line: string; seconds: number }
/** One line as it was made. words: in Scene time. sound: the file. placed: that file is or was in the film, so without it there the user took it out. */
export type Spoken = Line & { sound?: string; start?: number; until?: number; words?: Heard; placed?: string }

/** What can be said of a text: no marks for a performer, which would be read out or shown in the captions. */
const clean = (text: unknown) => (typeof text === 'string' ? text.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MOST) : '')
/** The Scenes of .kapecut/plan.json that have a name. */
export const linesOf = (plan: unknown): Line[] => {
  const { scenes } = fieldsOf(plan)
  return (Array.isArray(scenes) ? scenes : []).slice(0, 60).flatMap((s) => {
    const { file, line, seconds } = fieldsOf(s)
    return typeof file === 'string' && file ? [{ scene: file, line: clean(line), seconds: Number(seconds) > 0 ? Number(seconds) : 0 }] : []
  })
}

/** The file of a line. It changes with the voice, the model and the words, so what is there already is never made again. */
export function soundOf(scene: string, line: string, voice: string) {
  const name = scene.replace(/.*\//, '').replace(/\.html?$/i, '').replace(/[^\p{L}\p{N}-]+/gu, '-').slice(0, 40) || 'line'
  return `${FOLDER}/${name}-${createHash('sha256').update(`${voice}\n${line}`).digest('hex').slice(0, 10)}.flac`
}

/** Words with their times, out of the times of each letter. A mark after a word is part of it, but not of how long it is said. */
export function wordsOf(letters: string[], from: number[], to: number[]): Heard {
  const words: Heard = []
  let fresh = true
  letters.forEach((letter, i) => {
    if (!letter.trim()) return void (fresh = true)
    if (fresh) words.push([letter, from[i], to[i]])
    else {
      const word = words.at(-1)!
      word[0] += letter
      if (/[\p{L}\p{N}]/u.test(letter)) word[2] = to[i]
    }
    fresh = false
  })
  return words
}

const round = (t: number) => Math.round(t * 1000) / 1000
/** A line in its Scene, which is as long as the line needs. least: seconds it has at least. */
export function inScene(line: Line, made: { sound: string; seconds: number; words: Heard }, { last, fps, least = 0 }: { last: boolean; fps: number; least?: number }): Spoken {
  const until = round(LEAD + made.seconds)
  const frames = frameCount(Math.max(least, until + (last ? LAST : TAIL)), fps)
  // Never a hair over whole Frames, which would count as one more
  return { ...line, seconds: Math.floor((frames / fps) * 1e4) / 1e4, sound: made.sound, start: LEAD, until, words: made.words.map(([w, from, to]) => [w, round(LEAD + from), round(LEAD + to)]) }
}

/**
 * The film's sounds with the voice in them: one entry for each line, in the Scene it is of. One that is there gets the new file and keeps what the user set by
 * hand but a cut, which was of the old words. One the user took out stays out, and a locked one stays as it is.
 */
export function placed(audio: Audio[], lines: Spoken[], scenes: string[]): { audio: Audio[]; lines: Spoken[] } {
  let next = audio
  const after = lines.map((l) => {
    const mine = next.filter((a) => a.file.startsWith(`${FOLDER}/`) && isVoiceOf(a, l.scene))
    if (!l.sound) {
      next = next.filter((a) => !mine.includes(a) || a.locked)
      return l
    }
    if (!scenes.includes(l.scene)) return l
    if (!mine.length) {
      if (l.placed) return l
      next = [...next, { file: l.sound, start: l.start!, volume: 1, scene: l.scene }]
    } else if (mine.some((a) => a.file !== l.sound && !a.locked)) {
      const first = mine.find((a) => !a.locked)!
      const { from: _from, to: _to, points: _points, ...rest } = first
      next = next.flatMap((a) => (a === first ? [{ ...rest, file: l.sound! }] : mine.includes(a) && !a.locked ? [] : [a]))
    }
    return { ...l, placed: l.sound }
  })
  return { audio: next, lines: after }
}
