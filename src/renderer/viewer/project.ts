import { readPlatforms, type PlatformId } from '../zone/zone'
import type { OverEntry } from '../over/over'
import { MAX_VOLUME, readCut, type Cut } from './sounds'
import { checkEffects, type OverFilm } from './effects'
import { fileOf, readStrip, type SceneEntry } from './strips'

export type { SceneEntry } from './strips'

export type Size = { w: number; h: number }
/** An Audio file: `file` inside the Project folder, played from `start` (Project time; Scene time for a clip's voice, which has a `scene`) at `volume` 0..3 (over 1: louder than recorded), whole or cut (sounds.ts). */
export type Audio = { file: string; start: number; volume: number } & Cut
/** A moment the user marked: `time` is Project time. id: what an edit finds it by; one the Agent wrote may have none. */
export type Marker = { id?: string; time: number; name?: string }
/** scenes: the Strips in play order, as project.json has them (ADR 0013). platforms: where it will be posted; left out until someone picked, in KapeCut or with the Agent. markers: left out until there is one. soundFollows: all that is in Project time moves with the Scenes before it (timeline/following.ts). captions: as the file has it, read by captions.mjs (#120). over: what lies over the whole film, read by over.mjs (ADR 0031). effects: those over a stretch of the film (ADR 0032), left out until there is one. */
export type Project = { name?: string; size: Size; fps: 30 | 60; scenes: SceneEntry[]; audio: Audio[]; platforms?: PlatformId[]; markers?: Marker[]; soundFollows?: boolean; captions?: unknown; over?: OverEntry[]; effects?: OverFilm[] }

/** What a Project has before its first Scene: what the first screen of a new one was told (#113). */
export type Start = Pick<Project, 'name' | 'size' | 'platforms'>

/** Why the last Scene of a Project stays: main's refusal and its trash's tooltip (#17). */
export const LAST_SCENE = 'The last clip of a Project cannot be deleted'
/** Why Scene `index` stays: it is the last one, or the last that is on. undefined: it can go. */
export const whyKept = (scenes: { off?: boolean }[], index: number) =>
  scenes.length < 2 ? LAST_SCENE : scenes.every((s, i) => i === index || s.off) ? 'A film needs at least one clip that is on. Turn another one on first' : undefined

/** Where the page reads a file of the Project. */
export const projectUrl = (file: string) => `/project/${file.split('/').map(encodeURIComponent).join('/')}`

/** The Design size at ?scale=k: each side rounded to an even number, as H.264 needs (ADR 0001). */
export const scaleSize = (size: Size, k: number): Size => ({ w: 2 * Math.round((size.w * k) / 2), h: 2 * Math.round((size.h * k) / 2) })

const even = (n: unknown) => Number.isInteger(n) && (n as number) > 0 && (n as number) % 2 === 0
/** A path that could leave the Project folder; every file project.json names is served from inside it. */
export const outside = (f: string) => f.startsWith('/') || f.includes('\\') || f.split('/').includes('..')
const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

export const NO_SCENES = 'project.json: "scenes" must list at least one Scene file name'

/** A project.json that has no Scenes yet (`"scenes": []`), or null for any other. Throws as parseProject does. */
export function parseStart(json: any): Start | null {
  if (!Array.isArray(json?.scenes) || json.scenes.length) return null
  const { name, size, platforms } = parseProject({ ...json, scenes: ['none.html'] }) // the rest of it is checked as ever
  return { ...(name && { name }), size, ...(platforms && { platforms }) }
}

const refuse = (why: string): never => { throw new Error(`project.json: ${why}`) }

/**
 * Every key of project.json, in one place. read: the value as the app takes it, undefined when it is left out; throws with a message fit to show the user.
 * hand: how an edit by hand is kept when someone else saves the file (ADR 0015): a list entry by entry, a value as one, an object by what is in it.
 * null: the page cannot change it (it opens again when that changes), so there is no hand edit to lose.
 * What may be edited (saveEdit), what is kept (hand-wins.ts) and what the open film holds on to (keepHand) all go by this.
 */
export const KEYS = {
  name: { hand: 'value', read: (v) => (v !== undefined && (typeof v !== 'string' || !v.trim()) ? refuse('"name" must be non-empty text') : v) },
  size: { hand: null, read: (v) => (!even(v?.w) || !even(v?.h) ? refuse('size {w, h} must be positive even numbers') : { w: v.w, h: v.h }) },
  fps: { hand: null, read: (v = 30) => (v !== 30 && v !== 60 ? refuse(`fps must be 30 or 60, got ${v}`) : v) },
  scenes: {
    hand: 'list',
    read: (v) => {
      if (!Array.isArray(v) || !v.length) throw new Error(NO_SCENES)
      v.forEach(readStrip)
      const bad = v.map(fileOf).find(outside)
      return bad ? refuse(`Scene "${bad}" must be a file inside the Project folder`) : v
    },
  },
  audio: { hand: 'list', read: (v = []) => (Array.isArray(v) ? v.map(parseAudio) : refuse('"audio" must be a list of {file, start, volume}')) },
  platforms: { hand: 'value', read: (v) => (v === undefined ? v : readPlatforms(v)) },
  markers: { hand: 'list', read: (v) => (v === undefined ? v : Array.isArray(v) ? v.map(parseMarker) : refuse('"markers" must be a list of {time, name}')) },
  soundFollows: { hand: 'value', read: (v) => (v !== undefined && typeof v !== 'boolean' ? refuse('"soundFollows" must be true or false') : v) },
  captions: { hand: 'value', read: (v) => v },
  over: { hand: 'list', read: (v) => (v !== undefined && (!Array.isArray(v) || !v.every((o) => typeof o === 'object' && o)) ? refuse('"over" must be a list of things over the film') : v) },
  effects: { hand: 'list', read: (v) => (v !== undefined && checkEffects(v, refuse, ['start', 'end'], true), v) },
} satisfies { [K in keyof Required<Project>]: { hand: 'list' | 'value' | null; read(v: any): Project[K] } }

type Keys = typeof KEYS
type By<H> = { [K in keyof Keys]: Keys[K]['hand'] extends H ? K : never }[keyof Keys]
export type ListKey = By<'list'>
export type ValueKey = By<'value'>
export type HandKey = ListKey | ValueKey
const by = (...hand: unknown[]) => (Object.keys(KEYS) as (keyof Keys)[]).filter((k) => hand.includes(KEYS[k].hand))
export const LIST_KEYS = by('list') as ListKey[]
export const VALUE_KEYS = by('value') as ValueKey[]
/** What a hand may change in project.json. */
export const HAND_KEYS = by('list', 'value') as HandKey[]

/** The film as the file has it now, with all a hand may change as it is in `open`: an edit the file does not have yet is on its way. */
export const keepHand = <P extends Project>(next: Project, open: P) => ({ ...next, ...Object.fromEntries(HAND_KEYS.map((k) => [k, open[k]])) }) as P

/** The newest `format` of project.json this KapeCut can show. A later one that writes what this one would show wrongly writes the next number. */
const FORMAT = 1
export const NEWER = 'This film was made with a newer KapeCut. Update KapeCut, then open it again. Nothing in the film was changed'

/** Validates a parsed project.json. Throws with a message fit to show the user. */
export function parseProject(json: any): Project {
  if (json?.format > FORMAT) throw new Error(NEWER)
  const all = Object.entries(KEYS).map(([k, { read }]) => [k, (read as (v: unknown) => unknown)(json?.[k])])
  return Object.fromEntries(all.filter(([, v]) => v !== undefined)) as Project
}

function parseMarker(m: any, i: number): Marker {
  const key = `project.json: markers[${i}]`
  if (typeof m !== 'object' || !m) throw new Error(`${key} must be {time, name}`)
  const { id, time, name } = m
  if (!isNumber(time) || time < 0) throw new Error(`${key}.time must be seconds of Project time, 0 or more`)
  for (const [k, v] of Object.entries({ id, name })) if (v !== undefined && (typeof v !== 'string' || !v.trim())) throw new Error(`${key}.${k} must be non-empty text`)
  return { ...(id !== undefined && { id }), time, ...(name !== undefined && { name }) }
}

function parseAudio(a: any, i: number): Audio {
  const key = `project.json: audio[${i}]`
  if (typeof a !== 'object' || !a) throw new Error(`${key} must be {file, start, volume}`)
  const { file, start, volume = 1 } = a
  if (typeof file !== 'string' || !file) throw new Error(`${key}.file must name an Audio file`)
  if (outside(file)) throw new Error(`${key}.file "${file}" must be a file inside the Project folder`)
  if (!isNumber(start) || start < 0) throw new Error(`${key}.start must be seconds of Project time, 0 or more`)
  if (!isNumber(volume) || volume < 0 || volume > MAX_VOLUME) throw new Error(`${key}.volume must be 0 to ${MAX_VOLUME}`)
  return { file, start, volume, ...readCut(a, key) }
}
