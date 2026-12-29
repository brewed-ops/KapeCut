// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/sounds.mjs'

/**
 * The cut and the fades of an Audio file, each left out until used. from, to: seconds into the file, to left out: its end.
 * fadeIn, fadeOut: seconds, from where the piece starts and up to where it ends.
 */
export type Cut = { from?: number; to?: number; fadeIn?: number; fadeOut?: number }
/** What plays of it, once the file's length is known (sounds.mjs says what each field is). */
export type PlayedSound = { from: number; len: number; fadeIn: number; fadeOut: number; problem?: string }
export type GainPoint = { time: number; gain: number }

/** The cut and fades of an untrusted entry. Throws a message for the user that begins with `key`. */
export const readCut: (entry: Record<string, unknown>, key: string) => Cut = rules.readCut
export const playSound: (sound: { file: string } & Cut, duration: number) => PlayedSound = rules.playSound
/** The one place that knows how loud a sound is: playback and the Export both follow these points. */
export const gainPoints: (sound: { volume: number }, play: PlayedSound) => GainPoint[] = rules.gainPoints
export const gainAt: (points: GainPoint[], time: number) => number = rules.gainAt
