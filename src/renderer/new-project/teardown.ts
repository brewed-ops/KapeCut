import type { AgentName, End, Spent } from '../../main/agents'
import type { Moment, Part, Teardown } from '../../main/study/shape'

// How the study of a video stands, and what its screen says of the teardown (GLOSSARY). Pure.

/** How the study stands. frames: measured so far, null before the first. looking: the moment the AI looks at. wrong: why it could not go on. */
export type Study = {
  at: 'none' | 'measuring' | 'describing' | 'done'
  working: boolean
  agent: AgentName | null
  since: number
  frames: { done: number; of: number } | null
  seconds: number
  of: number
  looking: number | null
  teardown: Teardown | null
  end: End | null
  /** The account that cannot go on, when that is why it ended. */
  spent?: Spent
  wrong: string
}
export const NO_STUDY: Study = { at: 'none', working: false, agent: null, since: 0, frames: null, seconds: 0, of: 0, looking: null, teardown: null, end: null, wrong: '' }

const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const listed = (all: string[]) => (all.length < 2 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`)

const FRAMES = 0.25 // of the bar: the rest is the moments, which take the most time
/** How much of the work is done, 0 to 1. Only what is done counts: Frames measured, then moments described. */
export function shareOf({ at, frames, of, teardown }: Study) {
  if (at === 'none') return 0
  if (at === 'done') return 1
  if (at === 'measuring') return frames ? FRAMES * Math.min(1, frames.done / frames.of) : 0
  return FRAMES + (1 - FRAMES) * (of ? (teardown?.moments.length ?? 0) / of : 0)
}

/** The words beside the bar: there always are some. */
export function barSays(s: Study, name: string) {
  if (s.at === 'done') return foundSays(s.teardown!)
  const there = s.teardown?.moments.length ?? 0
  if (s.at === 'describing') {
    if (!s.working) return `${there} of ${some(s.of, 'moment')} described`
    return there || s.looking ? `Describing what happens, ${there} of ${some(s.of, 'moment')}` : `${name} is about to look at ${some(s.of, 'moment')}`
  }
  if (!s.working) return 'Not studied yet'
  return s.frames ? `Looking at every frame, ${s.frames.done} of ${s.frames.of}` : 'Opening your video'
}

/** What was found, for the line under a full bar. */
export function foundSays({ moments, cuts, video }: Teardown) {
  const camera = moments.flatMap((m) => m.camera.moves.filter((c) => !c.small && c.from >= m.from - 0.001))
  const text = moments.flatMap((m) => m.moves.filter((t) => t.is === 'text'))
  const hits = moments.flatMap((m) => m.sound.hits)
  const more = [[camera, 'camera move'], [text, 'text move'], [video.sound ? hits : [], 'sound']] as const
  return `${listed([some(cuts.length + 1, 'shot'), ...more.filter(([all]) => all.length).map(([all, one]) => some(all.length, one))])} found`
}

const NOT_SURE: Record<Part, string> = {
  camera: 'What the camera does here is not certain.',
  begins: 'How this moment begins is not certain.',
  times: 'Some times in these words may be off. The ones on the left are measured.',
  all: 'Your AI could not describe this moment. Its times are right.',
}
export const notSure = (m: Moment) => m.unsure.map((p) => NOT_SURE[p]).join(' ')
export const timeSays = ({ from, to }: { from: number; to: number }) => `${from.toFixed(1)} - ${to.toFixed(1)}s`

export const LANES: { name: string; token: string; of: (m: Moment) => string }[] = [
  { name: 'Shots', token: 'scenes', of: (m) => m.shot.label },
  { name: 'Camera', token: 'camera', of: (m) => m.camera.label },
  { name: 'Text', token: 'type', of: (m) => m.type.label },
  { name: 'Sound', token: 'sound', of: (m) => m.sound.label },
]
