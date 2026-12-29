// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/sounds.mjs'

/** How loud the sound is at a moment: `time` is seconds into the file, `volume` 0 to 1. */
export type VolumePoint = { time: number; volume: number }
/**
 * What a hand did to an Audio file, each left out until used. from, to: seconds into the file, to left out: its end.
 * fadeIn, fadeOut: seconds, from where the piece starts and up to where it ends. points: in order; while there are any they
 * are its volume. muted: not heard, in the Export neither. locked: no edit changes it.
 */
export type Cut = { from?: number; to?: number; fadeIn?: number; fadeOut?: number; points?: VolumePoint[]; muted?: boolean; locked?: boolean }
/** What plays of it, once the file's length is known (sounds.mjs says what each field is). */
export type PlayedSound = { from: number; len: number; fadeIn: number; fadeOut: number; problem?: string }
export type GainPoint = { time: number; gain: number }

/** These of an untrusted entry. Throws a message for the user that begins with `key`. */
export const readCut: (entry: Record<string, unknown>, key: string) => Cut = rules.readCut
export const playSound: (sound: { file: string } & Cut, duration: number) => PlayedSound = rules.playSound
/** The one place that knows how loud a sound is: playback and the Export both follow these points. */
export const gainPoints: (sound: { volume: number; points?: VolumePoint[]; muted?: boolean }, play: PlayedSound) => GainPoint[] = rules.gainPoints
/** The volume alone, as the line on its block shows it: no fades, no mute. */
export const volumeLine: (sound: { volume: number; points?: VolumePoint[] }, play: Pick<PlayedSound, 'from' | 'len'>) => GainPoint[] = rules.volumeLine
export const gainAt: (points: GainPoint[], time: number) => number = rules.gainAt
