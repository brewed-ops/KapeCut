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

/** Any other file of the user's own in the Project: a picture, a sound or a font, listed beside the clips in the same file. */
export type Asset = { file: string; name: string } & (
  /** clear: it can be seen through somewhere. logo: its name says it is one. small: a small picture of it, which the AI looks at and the box shows. */
  | { kind: 'image'; width: number; height: number; clear: boolean; logo?: true; small?: string }
  /** voice: somebody speaks in it, so it is heard for captions as a clip's voice is; left out: music, or any other sound. KapeCut guesses, the user decides. */
  | { kind: 'sound'; seconds: number; voice?: true }
  /** family: what the font calls itself. small: a few letters in it. */
  | { kind: 'font'; family: string; small?: string }
)
export type Own = Clip | Asset
export const isSpoken = (own: Own) => ('kind' in own ? own.kind === 'sound' && !!own.voice : !!own.voice)

/** Up to so many clips and minutes the AI gets a picture of each (film/prepare.ts). Of more KapeCut makes an index first (#152). */
export const FEW = { clips: 12, minutes: 10 }
/** What KapeCut looks through for one film at most. Set by a trial (ADR 0045). */
export const MOST = { clips: 300, minutes: 180 }
const minutes = (clips: readonly Pick<Clip, 'seconds'>[]) => clips.reduce((sum, c) => sum + c.seconds, 0) / 60
export const isMuch = (clips: readonly Pick<Clip, 'seconds'>[]) => clips.length > FEW.clips || minutes(clips) > FEW.minutes
/** Those of them it looks through, the first ones. */
export function lookedThrough<C extends Pick<Clip, 'seconds'>>(clips: readonly C[]): C[] {
  let count = Math.min(clips.length, MOST.clips)
  while (count > 1 && minutes(clips.slice(0, count)) > MOST.minutes) count--
  return clips.slice(0, count)
}
/** What the user has to know of that before Start, '' for a few clips. */
export function muchSays(clips: readonly Pick<Clip, 'seconds'>[]) {
  if (!isMuch(clips)) return ''
  const [all, left] = [clips.length, clips.length - lookedThrough(clips).length]
  const first = `KapeCut first looks through ${left ? `your first ${all - left} clips` : all > 1 ? `all ${all} clips` : 'your clip'} on this computer, in a few minutes. Your AI then gets small pictures from ${all - left > 1 ? 'all of them' : 'it'}.`
  return left ? `${first} More than ${MOST.clips} clips or ${MOST.minutes / 60} hours is too much for one film: of the ${left > 1 ? `last ${left}` : 'last one'} it only knows the name and the length.` : first
}

/** Where a video of the user's goes: among their own clips, or as the one the film follows (#115). */
export type Into = 'footage' | 'follow'
/** What the open dialog picked. Main keeps the paths; id: for take. */
export type Picked = { id: number; name: string }

/** How a clip looks to the app. */
export type Seen = Pick<Clip, 'seconds' | 'width' | 'height'>

/** What the page opens for main: a clip, a picture or a font. */
export type Opens = 'video' | 'image' | 'font'
/** What the page made of it. small: a small JPEG. made: the picture as a PNG or JPEG, when the file itself is not to be used. */
export type Look = Seen & { clear?: boolean; small?: Uint8Array; made?: Uint8Array }

/** What came of adding clips, or the video to follow, whose `file` is in the hidden folder. why: reads on after the name and a colon. unheard: clips that came in without their sound, or with a part of it. */
export type Taken = { added: Own[]; already: Own[]; refused: { name: string; why: string }[]; unheard?: { name: string; part: boolean }[]; stopped: boolean }

/** at: which clip of how many. done: 0 to 1 over all of them, never back. waiting: for the video tools (#121). making: this computer cannot play it, so a copy it can is being made. follow: it is the video to follow. */
export type FootageProgress = { name: string; at: number; of: number; done: number; waiting?: boolean; making?: boolean; follow?: boolean }

/** Which clips came in without their sound, for the user; nothing when all have it. */
export function unheardSays({ unheard = [] }: Pick<Taken, 'unheard'>): string[] {
  const names = (part: boolean) => unheard.filter((u) => u.part === part).map((u) => u.name)
  const [none, some] = [names(false), names(true)]
  const list = (all: string[]) => (all.length > 3 ? `${all.length} clips` : all.join(', '))
  return [
    ...(none.length ? [`${list(none)} came in without sound, as KapeCut cannot read ${none.length > 1 ? 'theirs' : 'its sound'}`] : []),
    ...(some.length ? [`Parts of the sound of ${list(some)} are missing, as the file is damaged there`] : []),
  ]
}

/** What came of adding clips, for the user. */
export function takenSays({ added, already, refused, unheard, stopped }: Taken): string {
  const one = (all: Own[]) => (all.length === 1 ? all[0].name : `${all.length} ${all.some((o) => 'kind' in o) ? 'files' : 'clips'}`)
  return [
    ...(stopped ? ['Stopped'] : []),
    ...(added.length ? [`Added ${one(added)}`] : stopped ? ['Nothing was added'] : []),
    ...(already.length ? [`${one(already)} ${already.length > 1 ? 'are' : 'is'} in the Project already`] : []),
    ...unheardSays({ unheard }),
    ...(refused.length ? [`Not added: ${refused.map((r) => `${r.name}: ${r.why}`).join('; ')}`] : []),
  ].join('. ')
}

export const progressSays = ({ name, at, of, making, waiting }: FootageProgress) => waiting ? `Waiting for the video tools, then it adds ${of > 1 ? `${of} files` : name}` : `${making ? 'Making ready' : 'Copying'} ${of > 1 ? `${at} of ${of}: ` : ''}${name}${making ? '. This takes longer' : ''}`
