// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/effects.mjs'
import type { Side } from './strips'

// The effects and the colour a Strip can have, and effects over a stretch of the film (ADR 0032). The rules are in effects.mjs, the drawing in mixer.mjs.

export type EffectKind = 'zoom-in' | 'zoom-out' | 'shake' | 'punch' | 'blur' | 'backdrop' | 'frame' | 'mirror' | 'hide' | 'spotlight' | 'vignette' | 'sharpen' | 'glow' | 'leak' | 'grain' | 'film' | 'tape' | 'glitch' | 'split' | 'pixel' | 'posterize' | 'flash'
/** What one slider sets. of: where it stands when nothing says. */
export type Slider = { name: string; of: number; least: number; most: number; step?: number }
type Values = { amount?: number; x?: number; y?: number; speed?: number; bpm?: number; blur?: number; round?: number; size?: number; hue?: number; dirt?: number; brown?: number; lines?: number; often?: number; turn?: number; side?: Side; color?: string }
/** An effect of a Strip. from, to: in the time of its Scene, or into a hold; left out: the Strip's own ends. */
export type Effect = { kind: EffectKind; from?: number; to?: number } & Values
/** One over the film from `start` to `end`, Project time, whatever Scenes are there. */
export type OverFilm = { id?: string; kind: EffectKind; start: number; end: number } & Values
/** An effect as it is at one moment: every value there, and at, pr, on (effects.mjs says what each is). */
export type Placed = { kind: EffectKind; at: number; pr: number; on: number; amount: number } & Values
export type ColourKey = 'exposure' | 'contrast' | 'saturation' | 'warmth' | 'tint' | 'highlights' | 'shadows' | 'fade'
/** What is done to a Strip's colours: a look, how much of it, and the sliders. */
export type Colour = Partial<Record<ColourKey, number>> & { look?: string; strength?: number }

type Kind = { name: string; amount: Slider; more?: Record<string, Slider>; side?: boolean; color?: string; grows?: boolean; moves?: boolean; flashes?: (e: Values) => number }
export const EFFECTS: Record<EffectKind, Kind> = rules.EFFECTS
export const COLOURS: Record<ColourKey, { name: string; least: number }> = rules.COLOURS
export const LOOKS: Record<string, string> = rules.LOOKS
export const LOOK_STRENGTH: number = rules.LOOK_STRENGTH
export const MOST_EFFECTS: number = rules.MOST_EFFECTS
export const MOST_FLASHES: number = rules.MOST_FLASHES
type Refuse = (why: string) => never | void
export const checkEffects: (list: unknown, refuse: Refuse, times?: [string, string], needed?: boolean) => unknown = rules.checkEffects
export const colours: (color: Colour | undefined) => boolean = rules.colours
type Clock = { now: number; start: number; end: number; speed: number }
export const placeEffects: (list: readonly object[] | undefined, clock: Clock, times?: [string, string]) => Placed[] = rules.placeEffects
export const splitEffects: (list: Effect[] | undefined, play: { from: number; end: number; speed: number; len: number }, into: number) => [Effect[] | undefined, Effect[] | undefined] = rules.splitEffects
export const heldEffects: (list: Effect[] | undefined, play: { from: number; end: number; speed: number }, now: number) => Effect[] | undefined = rules.heldEffects
export const flashTimes: (effect: Effect | OverFilm, start: number, end: number) => number[] = rules.flashTimes
export const tooManyFlashes: (times: readonly number[]) => number | undefined = rules.tooManyFlashes
