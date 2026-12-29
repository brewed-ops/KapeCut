/** One of the user's own clips in the Project (#114, ADR 0017). Kept in .kapecut/footage.json, which main alone writes. */
export type Clip = {
  /** The Video file, as a Scene names it: 'footage/clip.mp4'. */
  file: string
  /** Its sound as an Audio file, whose second 0 is the picture's; null: the clip has none. */
  voice: string | null
  /** What the user's own file is called. */
  name: string
  seconds: number
  /** Upright, as it is drawn. */
  width: number
  height: number
}

/** How a clip looks to the app. */
export type Seen = Pick<Clip, 'seconds' | 'width' | 'height'>

/** What came of adding clips. why: reads on after the name and a colon. */
export type Taken = { added: Clip[]; already: Clip[]; refused: { name: string; why: string }[]; stopped: boolean }

/** at: which clip of how many. done: 0 to 1 over all of them, never back. making: this computer cannot play it, so a copy it can is being made. */
export type FootageProgress = { name: string; at: number; of: number; done: number; making?: boolean }

/** What came of adding clips, for the user. */
export function takenSays({ added, already, refused, stopped }: Taken): string {
  const one = (clips: Clip[]) => (clips.length === 1 ? clips[0].name : `${clips.length} clips`)
  return [
    ...(stopped ? ['Stopped'] : []),
    ...(added.length ? [`Added ${one(added)}`] : stopped ? ['No clip was added'] : []),
    ...(already.length ? [`${one(already)} ${already.length > 1 ? 'are' : 'is'} in the Project already`] : []),
    ...(refused.length ? [`Not added: ${refused.map((r) => `${r.name}: ${r.why}`).join('; ')}`] : []),
  ].join('. ')
}

export const progressSays = ({ name, at, of, making }: FootageProgress) => `${making ? 'Making ready' : 'Copying'} ${of > 1 ? `${at} of ${of}: ` : ''}${name}${making ? '. This takes longer' : ''}`
