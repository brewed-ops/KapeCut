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

/** Where a small picture of a pick is in the Project: a file of its own, or one of several that stand one under the other. */
export type Still = { url: string; tall: boolean; row?: number; rows?: number }
/** The picks as they wait for the user. wait: ms until the film is made by itself, null once they changed something. stills: by file and second. voices: the sound of each clip. */
export type Shown = { picks: Picks; wait: number | null; stills: Record<string, Still>; voices: Record<string, string> }

/** Moves one a place on or back, also into the next chapter. Those that are out are stepped over as they are seen: each has its place. */
export function movePick(picks: Picks, chapter: number, at: number, by: 1 | -1): { picks: Picks; chapter: number; at: number } | null {
  const chapters = picks.chapters.map((c) => ({ ...c, picks: [...c.picks] }))
  const to = at + by
  const inside = to >= 0 && to < chapters[chapter].picks.length
  if (!inside && !chapters[chapter + by]) return null
  const [one] = chapters[chapter].picks.splice(at, 1)
  const [c, i] = inside ? [chapter, to] : [chapter + by, by > 0 ? 0 : chapters[chapter + by].picks.length]
  chapters[c].picks.splice(i, 0, one)
  return { picks: { ...picks, chapters }, chapter: c, at: i }
}
/** "24 moments, 2:14 long" */
export function picksSay(picks: Picks) {
  const all = allOf(picks)
  const s = Math.round(lengthOf(all))
  return all.length ? `${all.length} moment${all.length > 1 ? 's' : ''}, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} long` : 'Nothing is left. Put one back, or ask for others.'
}
