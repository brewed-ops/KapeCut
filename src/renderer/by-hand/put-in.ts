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
async function look(file: string) {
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

/**
 * Puts the user's own clips, photos and sounds into the film (ADR 0031): from the Library by their paths, or right from the disk, which copies them in
 * first. cut: where they go when it is not said. done: main has written them; count is how many Strips came in from place `first` on.
 */
export function wirePutIn(o: { cut(): Cut; say(text: string): void; done(first: number, count: number): unknown; sounds?(files: string[], time: number): void }) {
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
  const put = async (files: readonly string[], cut: Cut) => {
    const [mine, sounds] = [files.filter(isPicture), files.filter(isSound)]
    if (!mine.length) {
      if (!sounds.length) return files.length ? 'Only clips, photos and sounds go into the film' : ''
      if (!o.sounds) return 'Put a clip or a photo in first. Then add the music under it'
      o.sounds(sounds, cut.time)
      return ''
    }
    const seen = []
    for (const file of mine) seen.push(await look(file)) // one decoder at a time
    const { first, count } = await kapecut.project.putIn({ mine: seen, sounds, index: cut.index, at: cut.time })
    await o.done(first, count)
    return ''
  }
  return {
    own: (files: readonly string[], cut = o.cut()) => once(() => put(files, cut)),
    disk: (what: File[] | Picked, cut = o.cut()) =>
      once(async () => {
        const taken = await kapecut.footage.take(what, 'footage')
        const wrong = takenSays({ ...taken, added: [], already: [] })
        if (taken.stopped) return wrong
        const files = [...taken.added, ...taken.already].map(({ file }) => file)
        return [await put(files, cut), wrong].filter(Boolean).join('. ')
      }),
  }
}
export type PutIn = ReturnType<typeof wirePutIn>
