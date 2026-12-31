// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import * as rules from '../../../skills/kapecut/brand.mjs'

// Whether a Scene keeps to the film's Brand (ADR 0041): types of brand.mjs.

/** fonts: by family. logos: the files, by their path in the film. */
export type BrandToKeep = { fonts: string[]; logos: string[] }
/** there: its file is loaded. off: how much too wide it is, 1 is right. */
export type Drawn = { fonts: { family: string; words: string; there: boolean }[]; logos: { file: string; cut: boolean; off: number }[] }

export const watchBrand: (win: object) => { take(): Drawn } = rules.watchBrand
export const brandIn: (json: unknown) => BrandToKeep | null = rules.brandIn
export const brandFaults: (brand: BrandToKeep, drawn: Drawn, parts: { id?: string; label?: string; text?: string }[], theirs?: string[]) => string[] = rules.brandFaults
export const logoMissing: (brand: BrandToKeep, drawn: string[]) => string | undefined = rules.logoMissing
