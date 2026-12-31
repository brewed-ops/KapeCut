import { stat } from 'node:fs/promises'
import type { Audio } from '../renderer/viewer/project'
import { gainPoints, isLoud, MAX_VOLUME, plainSound, playSound, readCut, type GainPoint } from '../renderer/viewer/sounds'
import { fileUnder } from './file-under'

/** An Audio file of the Project (file as project.json names it), resolved to its path on disk. */
export type AudioInput = Audio & { path: string; length?: number; of?: string }

/** The seconds of the film a video shows. */
export type Range = { start: number; end: number }

const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/**
 * The Project's Audio files (project.json's `audio`, as the page sends it) as ffmpeg inputs. Throws naming the first
 * file that is missing. Its numbers go into an ffmpeg filter string, so anything but a plain number is refused. length: seconds the
 * file plays, as the page decoded it, so a piece ends in the Export where it ends in the app; not known, it is left out. of: the user's own
 * sound that the file is a copy of at another speed: only that one is ever named.
 */
export async function audioInputs(dir: string, list: unknown): Promise<AudioInput[]> {
  if (!Array.isArray(list)) throw new Error('Audio must be a list')
  const inputs: AudioInput[] = []
  for (const a of list) {
    const { file, start, volume, length, of } = a ?? {}
    if (typeof file !== 'string') throw new Error('Audio must list {file, start, volume}')
    if (!isNumber(start) || start < 0 || !isNumber(volume) || volume < 0 || volume > MAX_VOLUME) throw new Error(`Audio file ${file} has a bad start or volume`)
    if (length !== undefined && (!isNumber(length) || length < 0)) throw new Error(`Audio file ${file} has a bad length`)
    const cut = readCut(a, `Audio file ${file}: audio`)
    if (cut.scene !== undefined) throw new Error(`Audio file ${file} has no place in the film yet`) // the page puts a clip's voice where its Scene is (ADR 0017)
    // The same containment rule that serves it to the editor: encode each part so fileUnder's decode gives the name back.
    const path = fileUnder(dir, '/' + file.split('/').map(encodeURIComponent).join('/'))
    if (!path) throw new Error(`Audio file ${file} must be inside the Project folder`)
    const found = await stat(path).catch(() => null)
    if (!found?.isFile() && typeof of === 'string') throw new Error(`The sound of ${plainSound(of)} at another speed is not there any more. Export again, and KapeCut makes it anew`)
    if (!found?.isFile()) throw new Error(`Audio file ${file} is missing from the Project`)
    inputs.push({ file, path, start, volume, ...cut, ...(length !== undefined && { length }), ...(typeof of === 'string' && { of }) })
  }
  return inputs
}

/** The range an Export was asked for, undefined for the whole film. Its numbers go into the filter string too. */
export function readRange(range: any): Range | undefined {
  if (range === undefined) return
  const { start, end } = range ?? {}
  if (!isNumber(start) || !isNumber(end) || start < 0 || end <= start) throw new Error('The range to export is not one')
  return { start, end }
}

const RATE = 48000
const samples = (seconds: number) => Math.round(seconds * RATE)

const short = (n: number) => +n.toFixed(6)
/**
 * The points of a gain as an ffmpeg expression of t, for aeval: a straight line between two, sample by sample as WebAudio ramps.
 * It looks for the piece by halves: ffmpeg refuses an expression nested 100 deep, and works out every one for each sample.
 */
function gainText(points: GainPoint[]): string {
  if (points.length === 1) return String(short(points[0].gain))
  const last = points.at(-1)!
  const between = (from: number, to: number): string => {
    if (to - from > 1) {
      const middle = Math.floor((from + to) / 2)
      return `if(lt(t,${short(points[middle].time)}),${between(from, middle)},${between(middle, to)})`
    }
    const [a, b] = [points[from], points[to]]
    return a.gain === b.gain ? String(short(a.gain)) : `${short(a.gain)}+(t-${short(a.time)})*${short((b.gain - a.gain) / (b.time - a.time))}`
  }
  return `if(lt(t,${short(last.time)}),${between(0, points.length - 1)},${short(last.gain)})`
}

/** The filters that cut a sound to the piece that plays and give it its volume, on 48 kHz stereo. undefined: nothing of it plays. */
function pieceOf(a: AudioInput) {
  const play = playSound(a, a.length ?? Infinity)
  if (!play.len) return
  // Counted in samples of the file, as WebAudio counts, whatever times the file gives them.
  const cut = a.from || a.to !== undefined ? `atrim=start_sample=${samples(play.from)}${play.len < Infinity ? `:end_sample=${samples(play.from + play.len)}` : ''},` : ''
  const points = gainPoints(a, play)
  // One expression does for both channels: ch is the one it is asked for.
  return cut + (points.length > 1 ? `asetpts=N/SR/TB,aeval='val(ch)*(${gainText(points)})':c=same` : `${cut && 'asetpts=N/SR/TB,'}volume=${points[0].gain}`)
}

/**
 * ffmpeg args that copy the encoded H.264 into out (faststart, BT.709 tags) and, when there is audio, mix every file, cut and
 * faded, at its start and volume into one AAC track cut to the video's length. No audio: video only.
 * A sound file can only be read itself: one that is really a list of addresses opens none of them.
 * range: the seconds of the film the video shows, when not all of it; the finished mix is cut to it.
 */
export function remuxArgs(encoded: string, audio: AudioInput[], out: string, range?: Range) {
  // h264_metadata writes BT.709 into the stream itself, the -color_* flags into the container.
  const video = ['-c:v', 'copy', '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709']
  const tail = ['-movflags', '+faststart', '-f', 'mp4', out]
  const head = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'mp4', '-i', encoded]
  if (!audio.length) return [...head, ...video, ...tail]
  // Every input to 48 kHz stereo so amix takes them. pan copies mono (FC) to both sides at full level, as the editor's
  // WebAudio does; ffmpeg's own upmix would play it 3 dB quieter. Surrounds fold in at 0.707, as WebAudio's do.
  // shortcut: a 5.1 file's centre also goes in at full level (WebAudio: 0.707, 3 dB softer), since pan cannot tell
  // mono's FC from 5.1's, and channels other than FL FR FC SL SR BL BR (BC, FLC, FRC, LFE) are dropped; probe channel
  // layouts if Projects start using surround files.
  // normalize=0 keeps each file at its own volume, not 1/n. apad + -shortest: silence after the last sound, cut where
  // the video ends. adelay counts samples (S), so the halves of a split meet; a start past 2^31-1 of them is past any video anyway.
  // asetpts: a file cut in the middle of a block leaves a wrong length on it (atrim), and the AAC track then came out 0.02 s long.
  const lanes = audio.map(
    (a, i) =>
      `[${i + 1}:a]pan=stereo|FL=FL+FC+0.707*SL+0.707*BL|FR=FR+FC+0.707*SR+0.707*BR,aresample=${RATE},${pieceOf(a) ?? 'volume=0'},` +
      `adelay=${Math.min(samples(a.start), 2 ** 31 - 1)}S:all=1[a${i}]`,
  )
  // By sample: a Frame is a whole number of them at 30 and 60 fps.
  const cut = range ? `,atrim=start_sample=${samples(range.start)}:end_sample=${samples(range.end)},asetpts=N/SR/TB` : ''
  const mix = `${audio.map((_, i) => `[a${i}]`).join('')}amix=inputs=${audio.length}:normalize=0,${isLoud(audio) ? LIMIT : ''}asetpts=N/SR/TB,apad${cut}[mix]`
  return [...head, ...audio.flatMap((a) => ['-protocol_whitelist', 'file', '-i', a.path]), '-filter_complex', [...lanes, mix].join(';'),
    '-map', '0:v', '-map', '[mix]', ...video, '-c:a', 'aac', '-b:a', '192k', '-shortest', ...tail]
}

/** 5 ms of 48,000 a second are 240, of which the first is the sound itself: an older ffmpeg cannot take its look ahead off by itself.
 * Keeps the peaks of a film with something louder than recorded (ADR 0031): the same in the app, by public/kc-limiter.js. */
const LIMIT = 'alimiter=limit=0.95:attack=5:release=50:level=0,atrim=start_sample=239,'

const LONG = 8_000 // characters: Windows takes 32,767 on a command line, the paths of the sounds among them

/**
 * The same args with a long filter in `file` instead: write `filter` there before ffmpeg runs. version: what `ffmpeg -version` names.
 * ffmpeg 7 reads an option from a file as -/option; before it there was -filter_complex_script, which later ones no longer know.
 * Both work in between, so a build named by its day or its count of changes need not be told apart to the day.
 */
export function filterFromFile(args: string[], version: string, file: string): { args: string[]; filter?: string } {
  const at = args.indexOf('-filter_complex')
  if (at < 0 || args[at + 1].length < LONG) return { args }
  const [, day, count, major] = /^(?:(\d{4}-\d\d)-\d\d|N-(\d+)|n?(\d+))/.exec(version) ?? []
  const old = day ? day < '2024-07' : count ? +count < 115_000 : major ? +major < 7 : false
  return { args: [...args.slice(0, at), old ? '-filter_complex_script' : '-/filter_complex', file, ...args.slice(at + 2)], filter: args[at + 1] }
}
