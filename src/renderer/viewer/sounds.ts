// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/sounds.mjs'
import type { Audio } from './project'
import type { Play } from './strips'

/** How loud the sound is at a moment: `time` is seconds into the file, `volume` 0 to 1. */
export type VolumePoint = { time: number; volume: number }
/**
 * What a hand did to an Audio file, each left out until used. from, to: seconds into the file, to left out: its end.
 * fadeIn, fadeOut: seconds, from where the piece starts and up to where it ends. points: in order; while there are any they
 * are its volume. muted: not heard, in the Export neither. locked: no edit changes it.
 * paced: at another speed of its Scene it is heard at that speed too. soft: its ends make no click.
 * down: for music, how far it goes down where somebody speaks, 0 (not) to 1 (silent). KapeCut then writes its points (ADR 0043).
 * scene: it is the voice of a clip that Scene shows, and its start is Scene time (ADR 0017). part: the id of the Part that shows the clip.
 */
export type Cut = { from?: number; to?: number; fadeIn?: number; fadeOut?: number; points?: VolumePoint[]; muted?: boolean; locked?: boolean; scene?: string; part?: string; paced?: boolean; soft?: boolean; down?: number }
/** What plays of it, once the file's length is known (sounds.mjs says what each field is). */
export type PlayedSound = { from: number; len: number; fadeIn: number; fadeOut: number; problem?: string }
export type GainPoint = { time: number; gain: number }

/** These of an untrusted entry. Throws a message for the user that begins with `key`. */
export const readCut: (entry: Record<string, unknown>, key: string) => Cut = rules.readCut
/** A sound as it is heard: `start` in Project time. entry: its place in project.json's `audio`. pace, of: it is a copy at that speed, of that file. */
export type Placed = Audio & { entry: number; pace?: number; of?: string }
/** A sound file as the user knows it: a clip's voice by the name of the clip. */
export const plainSound = (file: string) => file.split('/').pop()!.replace(/\.voice\.\w+$/, '')
export const MAX_VOLUME: number = rules.MAX_VOLUME
/** Whether something is louder than it was recorded, so the film goes through the limiter. */
export const isLoud = (sounds: readonly { volume: number; points?: VolumePoint[] }[]) => sounds.some((s) => (s.points?.length ? s.points.some((p) => p.volume > 1) : s.volume > 1))
/** Where every sound of the film is heard: playback, the Timeline and the Export all ask this (sounds.mjs says how). strips: sceneLayout's. */
export const placedSounds: (audio: readonly Audio[], strips: { file: string; start: number; play?: Play }[], lengthOf?: (file: string) => number | undefined) => Placed[] = rules.placedSounds
/** Where KapeCut keeps a voice at another speed (src/main/paced.ts). */
export const pacedFile: (file: string, speed: number) => string = rules.pacedFile
/** The folder of KapeCut's own soft sounds (ADR 0039), and whether a sound is one that goes with its Scene. */
export const SOFT_FOLDER: string = rules.SOFT_FOLDER
export const isSoftSound: (sound: Audio) => boolean = rules.isSoftSound
export const isVoiceOf: (sound: Audio, file: string) => boolean = rules.isVoiceOf
/** Whether somebody is heard in a sound that goes with a Scene, `file` or any. */
export const isSpoken: (sound: Pick<Audio, 'file' | 'scene'>, file?: string) => boolean = rules.isSpoken
/** What is wrong when a Scene draws a clip at another second than its voice has then. asked: what it drew, as [url, seconds]. */
export const outOfStep: (voice: Audio, t: number, asked: [string, number][], fps: number, length?: number) => string | undefined = rules.outOfStep
export const playSound: (sound: { file: string } & Cut, duration: number) => PlayedSound = rules.playSound
/** The one place that knows how loud a sound is: playback and the Export both follow these points. */
export const gainPoints: (sound: { volume: number; points?: VolumePoint[]; muted?: boolean }, play: PlayedSound) => GainPoint[] = rules.gainPoints
/** The volume alone, as the line on its block shows it: no fades, no mute. */
export const volumeLine: (sound: { volume: number; points?: VolumePoint[] }, play: Pick<PlayedSound, 'from' | 'len'>) => GainPoint[] = rules.volumeLine
export const gainAt: (points: GainPoint[], time: number) => number = rules.gainAt
