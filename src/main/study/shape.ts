// The shape of teardown.json (GLOSSARY: Teardown; ADR 0019): what happens in the video to follow, moment by moment.

/** The one thing the camera does most. handheld: it shakes as a hand does. unsure: nobody can tell. */
export const CAMERA = ['still', 'push in', 'pull back', 'pan left', 'pan right', 'tilt up', 'tilt down', 'turn', 'handheld', 'unsure'] as const
export type CameraWord = (typeof CAMERA)[number]
/** What a thing that moves is. */
export const KINDS = ['text', 'picture', 'shape', 'person', 'other'] as const
export type Kind = (typeof KINDS)[number]
/** Where the Agent's words and the measuring did not agree, twice. all: it gave no words that can be used. */
export const PARTS = ['camera', 'begins', 'times', 'all'] as const
export type Part = (typeof PARTS)[number]

/** Seconds are the video's own. curve null: no plain one fits. */
export type CameraMove = { way: CameraWord; from: number; to: number; size: string; small: boolean; curve: string | null }
export type Hit = { at: number; db: number }
/** box: x, y, w, h as parts of the picture, 0 to 1. by: how far it goes or grows, as parts of the picture. at once: seconds is 0. */
export type Thing = { id: number; way: 'in' | 'out' | 'moves' | 'changes'; how: string; from: number; seconds: number; curve: string | null; box: number[]; by: { x?: number; y?: number; w?: number; h?: number } }
export const BEGINS = ['start', 'fade in', 'cut', 'jump cut', 'dissolve', 'fade', 'flash', 'goes on'] as const

/** What KapeCut measured of one moment. No AI had a hand in it. */
export type Facts = {
  n: number
  from: number
  to: number
  /** How it begins. goes on: no cut, the same shot. seconds: how long the change takes. */
  begins: { how: (typeof BEGINS)[number]; seconds: number }
  /** More cuts inside: only in a video with more shots than there are moments. */
  cuts: number[]
  camera: { state: 'still' | 'moves' | 'unsure'; moves: CameraMove[]; shake: string | null }
  things: Thing[]
  rests: { from: number; to: number }[]
  colors: { color: string; share: number }[]
  /** null: the video has no sound. */
  hits: Hit[] | null
}

export type Told = { label: string; says: string }
/** What the Agent says of it. No number in it is a time KapeCut did not measure. */
export type Said = {
  shot: Told
  camera: Told & { move: CameraWord }
  type: Told
  layout: string
  light: string
  transition: string
  things: { id: number; is: Kind; what: string; does: string }[]
  happens: string
}

/** One moment of teardown.json: the Agent's words with KapeCut's numbers. */
export type Moment = {
  n: number
  from: number
  to: number
  shot: Told
  camera: Told & { move: CameraWord } & Facts['camera']
  type: Told
  layout: string
  light: string
  sound: { label: string; hits: Hit[] }
  transition: Facts['begins'] & { says: string }
  cuts: number[]
  moves: (Thing & { is: Kind; what: string; does: string })[]
  rests: Facts['rests']
  colors: Facts['colors']
  happens: string
  unsure: Part[]
}

export type Teardown = {
  version: 1
  /** Which video this is of: another one never matches. */
  key: string
  video: { seconds: number; width: number; height: number; fps: number; sound: boolean }
  cuts: number[]
  pace: { cutsPerMinute: number; shortest: number; middle: number; longest: number }
  /** How many moments there are; done once all of them are described. */
  of: number
  done: boolean
  moments: Moment[]
}
