import type { Size } from '../viewer/project'
import type { Play } from '../viewer/strips'
import type { PlatformId } from '../zone/zone'
// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/captions.mjs'

// Captions from what is said in the user's clips and voice recordings (#120, ADR 0023): types of captions.mjs.

/** Words of a sound file, each from when to when, in seconds of that file. */
export type Heard = [text: string, from: number, to: number][]
/** By sound file. An empty list: nobody speaks in it. */
export type Words = Record<string, Heard>
export type CaptionLook = 'box' | 'outline' | 'word' | 'lit' | 'tile' | 'big'
/** What the user changed of the lines of one sound file: linesOfWords says how. */
export type LineFix = { breaks?: Record<string, boolean>; gone?: number[] }
type CaptionStyle = { look?: CaptionLook; scale: number; weight?: number; lines: Record<string, LineFix>; color: string; ground: string; accent: string; font: string; at?: 'low' | 'middle' | 'high'; scenes: Record<string, unknown> }
/** One line as kcParts takes it, Scene time. words: from when to when each is said. rows: where y may be, the best first. */
export type CaptionPart = { id: string; lane: 'type'; text: string; from: number; to: number; x: number; y: number; w: number; h: number; size: number; turn: number; opacity: number; color: string; ground: string; accent: string; font: string; rows: number[]; words: [number, number][] }

/** Where KapeCut writes what it heard. */
export const WORDS: string = rules.WORDS
/** What project.json's `captions` says, whatever it holds. null: off. */
export const readStyle: (captions: unknown) => CaptionStyle | null = rules.readStyle
export const LOOKS: Record<CaptionLook, { size: number; color: string; ground: string; accent: string; font: string; weight: number; at?: 'middle' }> = rules.LOOKS
export const linesOfWords: (words: Heard, size: Size, fix?: LineFix) => Heard[] = rules.linesOfWords
/** The captions of the Scene `file`. strips: sceneLayout's, which say where a sound in Project time is heard in it. */
export const captionParts: (of: { file: string; audio: object[]; words: Words; size: Size; platforms: PlatformId[]; captions: unknown; strips?: { file: string; start: number; play?: Play }[] }) => CaptionPart[] = rules.captionParts
/** The same, with where each is said: the sound file, and its first and all of its words by when they begin there, in thousandths of a second. */
export const captionLines: (of: Parameters<typeof captionParts>[0]) => (CaptionPart & { of: { voice: string; first: number; starts: number[] } })[] = rules.captionLines
/** What the second half of a line is called once it is split at its word that begins at `cut`, in thousandths of a second. The line may be one of several of that name (captions.mjs). */
export const halfId = ({ id, of }: { id: string; of: { voice: string; first: number } }, cut: number): string => rules.idOf(of.voice, cut / 1000) + id.slice(rules.idOf(of.voice, of.first / 1000).length)
/** .kapecut/words.json as text to the words in it, whatever it holds. */
export const readWords: (text: string) => Words = rules.readWords
/** #rgb or #rrggbb to #rrggbb in small letters; undefined for anything else. */
export const hex: (v: unknown) => string | undefined = rules.hex
/** How far two colours are apart in light, 1 to 21. */
export const contrast: (a: string, b: string) => number = rules.contrast
/** The least contrast at which words read. */
export const READS: number = rules.READS
