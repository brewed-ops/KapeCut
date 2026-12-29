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

/** How many clips the AI gets pictures of (film/prepare.ts). It knows of the others. */
export const MOST_SEEN = 12
/** What the user has to know of that before Start, '' when it sees them all. */
export const unseenSays = (clips: number) => (clips > MOST_SEEN ? `Your AI sees pictures of your first ${MOST_SEEN} clips. Of the ${clips === MOST_SEEN + 1 ? 'last one' : `other ${clips - MOST_SEEN}`} it only knows the name, the length and what is said.` : '')

/** Where a video of the user's goes: among their own clips, or as the one the film follows (#115). */
export type Into = 'footage' | 'follow'
/** What the open dialog picked. Main keeps the paths; id: for take. */
export type Picked = { id: number; name: string }

/** How a clip looks to the app. */
export type Seen = Pick<Clip, 'seconds' | 'width' | 'height'>

/** What came of adding clips, or the video to follow, whose `file` is in the hidden folder. why: reads on after the name and a colon. */
export type Taken = { added: Clip[]; already: Clip[]; refused: { name: string; why: string }[]; stopped: boolean }

/** at: which clip of how many. done: 0 to 1 over all of them, never back. waiting: for the video tools (#121). making: this computer cannot play it, so a copy it can is being made. follow: it is the video to follow. */
export type FootageProgress = { name: string; at: number; of: number; done: number; waiting?: boolean; making?: boolean; follow?: boolean }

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

export const progressSays = ({ name, at, of, making, waiting }: FootageProgress) => waiting ? `Waiting for the video tools, then it adds ${of > 1 ? `${of} files` : name}` : `${making ? 'Making ready' : 'Copying'} ${of > 1 ? `${at} of ${of}: ` : ''}${name}${making ? '. This takes longer' : ''}`
