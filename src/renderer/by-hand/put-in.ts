import { kapecut } from '../bridge'
import { errorText } from '../dom'
import { fileKind } from '../files/kind'
import { takenSays, type Picked } from '../footage/footage'
import { openVideo } from '../video/kc-video'
import { projectUrl } from '../viewer/project'

/** Drag data of clips and photos in the Library, and of sounds picked with them: their paths in the Project, as JSON. */
export const OWN_FILES_TYPE = 'application/x-kapecut-files'
/** Whether it goes into the film as a Strip of its own. */
export const isPicture = (file: string) => ['video', 'image'].includes(fileKind(file))
const isSound = (file: string) => fileKind(file) === 'audio'

/** The cut they go in at: before entry `index`, which is at `time`. */
export type Cut = { index: number; time: number }

/** How large a clip or a photo is and how long, as its page needs it. */
export async function look(file: string) {
  const url = new URL(projectUrl(file), location.href).href
  const name = file.split('/').pop()
  if (fileKind(file) === 'image') {
    const img = Object.assign(new Image(), { src: url })
    await img.decode().catch(() => Promise.reject(new Error(`${name} cannot be shown: it is broken or not complete`)))
    return { file, width: img.naturalWidth || 1000, height: img.naturalHeight || 1000, seconds: 0 }
  }
  const video = openVideo(url)
  try {
    await video.ready.catch(() => Promise.reject(new Error(`KapeCut cannot play ${name}. Add it with + in the Library, which makes it ready`)))
    return { file, width: video.width, height: video.height, seconds: video.duration }
  } finally {
    video.close()
  }
}

const SAID = 'kapecut-put-in-said'

/**
 * Puts the user's own clips, photos and sounds into the film (ADR 0031): from the Library by their paths, or right from the disk, which copies them in
 * first. cut: where they go when it is not said. now: the playhead. done: main has written them; count is how many Strips came in from place `first` on.
 */
export function wirePutIn(o: { cut(): Cut; say(text: string): void; done(first: number, count: number): unknown; sounds?(files: string[], time: number): void; now?(): number; over?(seen: { file: string; width: number; height: number; seconds: number }[], at?: { x: number; y: number }): Promise<string>; logo?(seen: { file: string; width: number; height: number }): string }) {
  // A film that has nothing yet has no place for sounds either. Its page opens anew once the first clip is in, so what is to be said then waits for that page.
  const empty = !o.sounds
  const waits = empty ? null : sessionStorage.getItem(SAID)
  if (!empty) sessionStorage.removeItem(SAID)
  if (waits) setTimeout(() => o.say(waits))
  let busy = false
  const once = async (work: () => Promise<string>) => {
    if (busy) return o.say('KapeCut is still putting files in. Add more when it is done')
    busy = true
    try {
      o.say(await work())
    } catch (e) {
      o.say(errorText(e))
    } finally {
      busy = false
    }
  }
  const put = async (files: readonly string[], said?: Cut) => {
    const cut = said ?? o.cut()
    const [mine, sounds] = [files.filter(isPicture), files.filter(isSound)]
    if (!mine.length) {
      if (!sounds.length) return files.length ? 'Only clips, photos and sounds go into the film' : ''
      if (!o.sounds) return 'Put a clip or a photo in first. Then add the music under it'
      o.sounds(sounds, said?.time ?? o.now?.() ?? cut.time) // a sound alone needs no cut
      return ''
    }
    const seen = []
    for (const file of mine) seen.push(await look(file)) // one decoder at a time
    const { first, count } = await kapecut.project.putIn({ mine: seen, sounds, index: cut.index, at: cut.time })
    await o.done(first, count)
    return ''
  }
  const over = async (files: readonly string[], at?: { x: number; y: number }) => {
    const [mine, sounds] = [files.filter(isPicture), files.filter(isSound)]
    // Somebody who drops a song on the picture wants it in the film.
    if (sounds.length && o.sounds && o.now) o.sounds(sounds, o.now())
    if (!mine.length || !o.over) return sounds.length || !files.length ? '' : 'It is in the Library. Only photos, logos, clips and sounds go into the film'
    const seen = []
    for (const file of mine) seen.push(await look(file))
    return o.over(seen, at)
  }
  /** Files from the disk, copied into the Project first; then what is to be done with them. */
  const taken = async (what: File[] | Picked, then: (files: string[]) => Promise<string>) => {
    const got = await kapecut.footage.take(what, 'footage')
    const wrong = takenSays({ ...got, added: [], already: [] })
    if (got.stopped) return wrong
    if (empty && wrong) sessionStorage.setItem(SAID, wrong)
    let why = '' // why nothing went in: then no film came of it, and all is said on this page
    try {
      why = await then([...got.added, ...got.already].map(({ file }) => file))
    } catch (e) {
      why = errorText(e)
    }
    if (why) sessionStorage.removeItem(SAID)
    return [why, wrong].filter(Boolean).join('. ')
  }
  /** swap: what puts it in the place of another one (main.ts knows which). */
  const swap = async (what: File[] | Picked | string, then: (seen: Awaited<ReturnType<typeof look>>) => Promise<string>) => {
    const one = async (files: readonly string[]) => {
      const file = files.find(isPicture)
      return file ? then(await look(file)) : 'Pick a clip or a photo to swap it for'
    }
    return typeof what === 'string' ? one([what]) : taken(what, one)
  }
  return {
    /** Another clip or photo for one that is in the film: from the Library, from the disk or as the open dialog has it. */
    swap: (what: Parameters<typeof swap>[0], then: Parameters<typeof swap>[1]) => once(() => swap(what, then)),
    own: (files: readonly string[], cut?: Cut) => once(() => put(files, cut)),
    disk: (what: File[] | Picked, cut?: Cut) =>
      once(() => taken(what, (files) => put(files, cut))),
    /** The same over the film (ADR 0031), from the playhead on. at: where on the Stage, in pixels of the film. */
    ownOver: (files: readonly string[], at?: { x: number; y: number }) => once(() => over(files, at)),
    /** The Brand's logo, to its place over the film. */
    logo: (file: string) => once(async () => o.logo?.(await look(file)) ?? 'Put a clip or a photo in first. Then the logo goes over it'),
    diskOver: (what: File[] | Picked, at?: { x: number; y: number }) => once(() => taken(what, (files) => over(files, at))),
  }
}
export type PutIn = ReturnType<typeof wirePutIn>
