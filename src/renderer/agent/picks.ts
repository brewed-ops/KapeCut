// The moments of the user's clips that the AI picked for a film (#152, ADR 0045), as the AI writes them, KapeCut checks them and the user sees them.

/** Why a moment is worth showing, from a short fixed list: the AI names one, the user reads it on the pick. */
export const REASONS = { opening: 'Strong opening', funny: 'Funny', emotional: 'Emotional', story: 'Tells the story', beautiful: 'Good to look at' } as const
export type Reason = keyof typeof REASONS
/** What an AI gave as the reason: one of the list, else that it tells the story, which is true of most. */
export const reasonOf = (v: unknown): Reason => (typeof v === 'string' && Object.hasOwn(REASONS, v) ? (v as Reason) : 'story')

/** One moment. from, to: seconds of the clip; of a photo from is 0. why: in the AI's words. silent: without the sound of the clip. out: the user took it out, and can put it back. */
export type Pick = { file: string; from: number; to: number; why: string; reason: Reason; silent?: true; out?: true }
/** seconds: how long the film was to be. */
export type Picks = { seconds: number; chapters: { name: string; picks: Pick[] }[] }
export const PICKS = '.kapecut/picks.json'

export const lengthOf = (picks: readonly Pick[]) => picks.reduce((sum, p) => sum + (p.out ? 0 : p.to - p.from), 0)
/** Those that come in the film, in order. */
export const allOf = ({ chapters }: Picks): Pick[] => chapters.flatMap((c) => c.picks.filter((p) => !p.out))
