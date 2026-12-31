// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/strips.mjs'

import type { Colour, Effect } from './effects'

// The Strips (ADR 0013): what an entry of project.json's `scenes` may say. Where each one sits in the film, and which
// moment of its Scene a Frame shows, is sceneLayout's to answer (scene-layout.ts): ask there, never compute it from these.
export type JoinKind = 'fade' | 'dip' | 'push' | 'wipe' | 'slide' | 'whip' | 'zoom' | 'zoom-out' | 'spin' | 'flip' | 'blur' | 'flash' | 'circle' | 'doors' | 'clock' | 'stripes' | 'page' | 'paper' | 'ink' | 'burn' | 'glitch'
/** How a Strip comes in from the one before it, over `length` seconds around their cut. color: of a dip, black left out, or of a flash, white left out. side: where the new one comes from, the right left out. */
export type Join = { kind: JoinKind; length: number; color?: string; side?: Side }
export type Side = 'right' | 'left' | 'top' | 'bottom'
/**
 * One place of a Scene on the Timeline. from, to, hold: Scene time. to left out: the Scene's own end. hold: shows that one
 * moment for `length` seconds, instead of from, to and speed. off: takes no time in the film. join: how it comes in.
 * color, effects: what is done to its picture (effects.ts).
 */
export type Strip = { file: string; from?: number; to?: number; speed?: number; hold?: number; length?: number; off?: boolean; join?: Join; color?: Colour; effects?: Effect[] }
/** An entry as project.json has it: a plain file name when it says nothing more. */
export type SceneEntry = string | Strip

/** The kinds of join, each with what it takes besides its length. */
export const JOINS: Record<JoinKind, readonly ('color' | 'side')[]> = rules.JOINS
/** All an entry may say. */
export const FIELDS: readonly string[] = rules.FIELDS
export const MIN_SPEED: number = rules.MIN_SPEED
export const MAX_SPEED: number = rules.MAX_SPEED
/** Entry `i` of `scenes`, untrusted, as an object. Throws a message for the user that names it. */
export const readStrip: (entry: unknown, i: number) => Strip = rules.readStrip
/** The entry to write: back to a plain name when it says nothing more than its file. Every edit of `scenes` goes through it. */
export const plainEntry: (entry: SceneEntry) => SceneEntry = rules.plainEntry
export const stripOf = (entry: SceneEntry): Strip => (typeof entry === 'string' ? { file: entry } : entry)
export const fileOf = (entry: SceneEntry) => stripOf(entry).file

/** For sceneLayout: how a Strip plays, once the length of its Scene is known (strips.mjs says what each field is). */
export type Play = { from: number; end: number; speed: number; len: number; frames: number; toEnd: boolean; problem?: string }
export const playStrip: (strip: Strip, total: number, fps: number) => Play = rules.playStrip
export const momentAt: (play: Play, into: number, fps: number) => number = rules.momentAt
export const intoStrip: (play: Play, t: number) => number = rules.intoStrip
export const showsMoment: (play: Play, t: number, fps: number) => boolean = rules.showsMoment
/** Where a join lies around its cut, how far it is, and what a Strip shows past its ends meanwhile. */
export const joinFrames: (length: number, out: number, into: number, fps: number) => { before: number; after: number; most: number } = rules.joinFrames
export const joinProgress: (frames: { before: number; after: number }, past: number, fps: number) => number = rules.joinProgress
export const momentPast: (play: Play, total: number, into: number, fps: number) => number = rules.momentPast
