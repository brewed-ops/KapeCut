// @ts-expect-error plain JS: it ships in the skill's folder, so a checker can run the same rules with Node alone
import * as rules from '../../../skills/kapecut/read-template.mjs'

/** A Template's card, checked (ADR 0011). colors: lower case hex. formats: the first is its clip's. credit: who made the look, and its licence. */
export type Template = { name: string; line: string; kinds: string[]; goodFor: string; bring: string; credit?: string; colors: string[]; formats: ('9:16' | '16:9' | '1:1')[]; standIn: boolean }
/** A Template as the style screen gets it. id: what main knows its folder by. own: the user saved it (#85). */
export type ListedTemplate = Template & { id: string; own: boolean }

/** card: the parsed template.json, untrusted. files: every file of the folder by its path, with its size in bytes. Never throws. */
export const readTemplate: (card: unknown, files: Record<string, number>) => { template: Template | null; problems: string[] } = rules.readTemplate
/** The files of a Template that a Style an Agent wrote does not have. */
export const MADE: string[] = rules.MADE
/** The card alone, checked as if the files beside it were fine; null when it is not a good one. */
export const readCardOnly = (card: unknown): Template | null => readTemplate(card, Object.fromEntries([...rules.FILES, 'examples/a.html'].map((f: string) => [f, 1]))).template
/** What a user types for a card: one plain line, cut at the card's own length. */
export const cardText = (text: unknown, key: 'name' | 'line'): string => rules.line(text, rules.MAX_TEXT[key])
/** One line of plain text, cut at max characters; '' when it is not text. */
export const plainLine: (text: unknown, max: number) => string = rules.line
export const MAX_NAME: number = rules.MAX_TEXT.name
export const MAX_LINE: number = rules.MAX_TEXT.line
/** The name on a card, whatever the rest of it holds, or '' without one. */
export const cardName = (card: unknown): string => rules.line((card as { name?: unknown } | null)?.name, rules.MAX_TEXT.name)
/** A Project's Style. name: null when it has no card, as one made by hand may not. */
export type Style = { name: string | null }
