import { kapecut } from '../bridge'
import { peaks, secondsOf, type Lane } from '../viewer/audio'
import { loudPieces, type Span, type SpeechNow } from '../viewer/loud'
import type { Audio } from '../viewer/project'
import { isSoftSound, isSpoken, plainSound, type VolumePoint } from '../viewer/sounds'
import { WAVE_PER_SECOND } from '../viewer/voices'

/** Whose the Volume points of a piece of music are: KapeCut's (or it has none), or the user's or the AI's, which KapeCut leaves alone. */
export type Music = 'placed' | 'own'
export const LEFT_ALONE = 'It has volume points you or your AI set, so KapeCut leaves this music alone.'

/**
 * Has the music of the film turned down where somebody speaks (ADR 0043), each time the film was laid out anew. The page knows where each voice is heard and
 * how loud it is; main knows the words, writes the points and remembers which are its own.
 * strips: undefined while the length of a Scene is not known. busy: the AI is at work, whose file this would change. took: the film has these sounds now.
 * drawn: whose the points are may be known only now, after the file with them was read.
 */
export function wireMusicDown(o: { audio(): Audio[]; lanes(): Lane[]; strips(): SpeechNow['strips'] | undefined; busy(): boolean; took(audio: Audio[]): void; drawn(): void; say(text: string): void }) {
  let [voices, music] = [new Set<string>(), new Set<string>()] // of the user's own files
  const placed = new Set<string>() // points that are KapeCut's
  let had = new Set<string>() // the files that had some when it last looked
  const keyOf = (points: VolumePoint[]) => JSON.stringify(points.map((p) => [p.time, p.volume]))
  const look = async () => {
    const [clips, files] = await Promise.all([kapecut.footage.list(), kapecut.footage.files()])
    const sounds = files.filter((f) => f.kind === 'sound')
    voices = new Set([...clips.flatMap((c) => c.voice ?? []), ...sounds.filter((f) => f.voice).map((f) => f.file)])
    music = new Set(sounds.filter((f) => !f.voice).map((f) => f.file))
  }
  let looked = look()

  const speaks = (a: Audio) => a.scene !== undefined ? isSpoken(a) && !music.has(a.file) : voices.has(a.file) || a.file.startsWith('voice/') // the last: a Line of the Speaker that was taken off its Scene
  const isMusic = (a: Audio) => a.scene === undefined && !isSoftSound(a) && !speaks(a)
  const loud = new WeakMap<object, Span[]>()
  const loudIn = ({ voice, buffer }: Lane) => {
    const sound = voice ?? buffer
    if (!sound) return []
    const found = loud.get(sound) ?? (voice ? loudPieces(voice.peaks, WAVE_PER_SECOND) : loudPieces(peaks(Array.from({ length: buffer!.numberOfChannels }, (_, c) => buffer!.getChannelData(c)), Math.ceil(buffer!.duration * WAVE_PER_SECOND)), WAVE_PER_SECOND))
    loud.set(sound, found)
    return found
  }
  const isOwn = (a: Audio) => !!a.points && !placed.has(keyOf(a.points))

  const work = async (): Promise<void> => {
    await looked.catch((e) => console.error('[kapecut] Which sounds are a voice could not be read:', e))
    const [audio, lanes, strips] = [o.audio(), o.lanes(), o.strips()]
    if (o.busy() || !strips || !audio.some((a) => a.scene === undefined && !isSoftSound(a))) return
    if (audio.some((a) => !lanes.some((l) => l.file === a.file))) return // still to be decoded: this runs again after
    const now = await kapecut.project.musicDown({
      strips,
      lengths: Object.fromEntries(lanes.flatMap((l) => (secondsOf(l) === undefined ? [] : [[l.file, secondsOf(l)!]]))),
      loud: Object.fromEntries(lanes.filter(speaks).map((l) => [l.file, loudIn(l)])),
    })
    for (const i of now.placed) placed.add(keyOf(now.audio[i].points!))
    if (o.audio() !== audio) return work() // edited meanwhile
    const but = (list: Audio[]) => JSON.stringify(list.map(({ points: _, down: __, ...a }) => Object.entries(a).sort(([a], [b]) => (a < b ? -1 : 1))))
    const all = (list: Audio[]) => JSON.stringify(list.map((a) => [a.down, a.points && keyOf(a.points)]))
    if (all(now.audio) !== all(audio) && but(now.audio) === but(audio)) o.took(now.audio) // else the page reads the file anew by itself
    const moved = now.audio.find((a) => a.down && isMusic(a) && isOwn(a) && had.has(a.file))
    had = new Set(now.placed.map((i) => now.audio[i].file))
    if (moved) o.say(`You changed a volume point of ${plainSound(moved.file)}, so KapeCut leaves this music alone from now on`)
  }
  let placing: Promise<void> = Promise.resolve()
  const place = () => (placing = placing.then(work).catch((e) => console.error('[kapecut] Music could not be turned down:', e)).then(o.drawn))
  return {
    place,
    /** The user's files changed, or what one of them is: a voice or music. */
    reread: () => ((looked = look()), place()),
    /** Resolves once nothing is on its way. */
    async settled() {
      for (let seen; seen !== placing; ) await (seen = placing)
    },
    /** undefined: it is no music. */
    of: (a: Audio): Music | undefined => (isMusic(a) ? (isOwn(a) ? 'own' : 'placed') : undefined),
  }
}
export type MusicDown = ReturnType<typeof wireMusicDown>
