import type { Heard } from '../captions/captions'
import type { FetchState } from '../../main/fetched'
// @ts-expect-error plain JS: it ships in the skill's folder, where an Agent and the final check run the same rule
import * as rules from '../../../skills/kapecut/pauses.mjs'

// The pauses in a clip's voice (#134, ADR 0040): types of pauses.mjs.

/** Seconds of the clip. */
export type Stretch = { from: number; to: number }
/** What is known of a voice. speech: where the detector hears somebody. words: what was said, empty when nobody listened for captions. length: seconds. */
export type Speech = { speech: Stretch[]; words: Heard; length: number }
/** shortest: seconds without speech that are a pause. stays: seconds of it that stay on either side of the speech, 0.1 at least. */
export type Tightness = { shortest: number; stays: number }
/** Why there is nothing to cut. nobody: no speech. little: too little of it. close: no pause is long enough. */
export type NoPauses = 'nobody' | 'little' | 'close'

/** The three steps the user picks from. */
export type Step = 'relaxed' | 'normal' | 'tight'
export const TIGHTNESS: Record<Step, Tightness> = rules.TIGHTNESS
/** What the user reads for each. */
export const WHY: Record<NoPauses, string> = rules.WHY
/** Where somebody speaks, by both, in no order. */
export const spokenIn: (of: Pick<Speech, 'speech' | 'words'>) => Stretch[] = rules.spokenIn
/** What to cut out, in order. why: there is none, and this is the reason. */
export const findPauses: (of: Speech & Partial<Tightness>) => { pauses: Stretch[]; why?: NoPauses } = rules.findPauses

/** For the page. tools: whether the detector is here. size: of its download in MB. finding: the voice that is listened to now. */
export type PausesNews = { tools: FetchState; size: number; finding: string | null }
