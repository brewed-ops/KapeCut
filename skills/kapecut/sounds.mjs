// What an entry of project.json's `audio` may say about its cut, its fades and its volume over time, which piece of the file
// plays, and how loud it is at any moment. The Timeline, playback, the Export and check-scenes.mjs all run this file, so what is heard is the same
// everywhere. No imports here. Its types are in src/renderer/viewer/sounds.ts.

const EPS = 1e-6
/** The most a volume may be: three times as loud as it was recorded (ADR 0031). Over 1 the whole film goes through a limiter. */
export const MAX_VOLUME = 3
const SOFT = 0.01 // seconds a cut comes in and goes out, so it makes no click

/** The cut, the fades, the volume points, mute and lock of an entry, only those it has. key: what a message calls the entry. Throws a message for the user. */
export function readCut(entry, key) {
  const seconds = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const { from, to, fadeIn, fadeOut, points, muted, locked, scene, part, paced, soft, down } = entry
  const name = (s) => typeof s === 'string' && !!s.trim()
  if (scene !== undefined && (!name(scene) || scene.startsWith('/') || scene.split('/').includes('..'))) throw new Error(`${key}.scene must name the Scene whose picture this voice goes with`)
  if (part !== undefined && !(name(part) && scene !== undefined)) throw new Error(`${key}.part must be the id of the Part that shows the clip, beside "scene"`)
  if (from !== undefined && !seconds(from)) throw new Error(`${key}.from must be seconds into the sound file, 0 or more`)
  if (to !== undefined && !(seconds(to) && to > (from ?? 0))) throw new Error(`${key}.to must be seconds into the sound file, after "from"`)
  if (fadeIn !== undefined && !seconds(fadeIn)) throw new Error(`${key}.fadeIn must be seconds, 0 or more`)
  if (fadeOut !== undefined && !seconds(fadeOut)) throw new Error(`${key}.fadeOut must be seconds, 0 or more`)
  for (const [name, value] of Object.entries({ muted, locked, paced, soft })) if (value !== undefined && typeof value !== 'boolean') throw new Error(`${key}.${name} must be true or false`)
  if (down !== undefined && !(seconds(down) && down <= 1)) throw new Error(`${key}.down must be 0 to 1: how far it goes down where somebody speaks`)
  return {
    ...(from !== undefined && { from }), ...(to !== undefined && { to }), ...(fadeIn !== undefined && { fadeIn }), ...(fadeOut !== undefined && { fadeOut }),
    ...(points !== undefined && readPoints(points, `${key}.points`)), ...(muted && { muted }), ...(locked && { locked }), ...(scene !== undefined && { scene }), ...(part !== undefined && { part }), ...(paced && { paced }), ...(soft && { soft }), ...(down !== undefined && { down }),
  }
}

function readPoints(points, key) {
  if (!Array.isArray(points)) throw new Error(`${key} must be a list of {time, volume}`)
  const list = points.map((p, i) => {
    const { time, volume } = p ?? {}
    if (!Number.isFinite(time) || time < 0) throw new Error(`${key}[${i}].time must be seconds into the sound file, 0 or more`)
    if (i && time <= points[i - 1].time) throw new Error(`${key}[${i}].time must be after the point before it`)
    if (!Number.isFinite(volume) || volume < 0 || volume > MAX_VOLUME) throw new Error(`${key}[${i}].volume must be 0 to ${MAX_VOLUME}`)
    return { time, volume }
  })
  return list.length ? { points: list } : {}
}

const pathOf = (file) => file.split('/').filter((p) => p && p !== '.').join('/')
/** 53 bits out of a text, another one for each: two sounds with one of them are not to be met. */
function markOf(text) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < text.length; i++) [a, b] = [Math.imul(a ^ text.charCodeAt(i), 2654435761), Math.imul(b ^ text.charCodeAt(i), 1597334677)]
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
/** Where KapeCut keeps a voice at another speed: under what a file name can take of its own, and a mark of all of it, so that no other sound has the same. */
export const pacedFile = (file, speed) => `.kapecut/paced/${[...pathOf(file).replace(/[^\p{L}\p{N}.-]/gu, '_')].slice(0, 40).join('')}-${markOf(pathOf(file))}@${speed}.voice.flac`
/** Whether a sound is the voice of a clip that the Scene `file` shows (ADR 0017). */
export const isVoiceOf = (sound, file) => sound.scene !== undefined && pathOf(sound.scene) === pathOf(file)

/** Where KapeCut puts its own soft sounds (ADR 0039), and whether a sound is one of them that belongs to a Scene. */
export const SOFT_FOLDER = 'soft-sounds'
export const isSoftSound = (sound) => sound.scene !== undefined && pathOf(sound.file).startsWith(`${SOFT_FOLDER}/`)
/** Whether somebody is heard in a sound that goes with a Scene, `file` or any: all of them but the soft sounds. */
export const isSpoken = (sound, file = sound.scene) => isVoiceOf(sound, file) && !isSoftSound(sound)

const bare = (path) => path.replace(/.*[\\/]/, '').replace(/(\.voice|\.cut-out[^.]*)?\.\w+$/, '')
/**
 * What is wrong when a Scene draws a clip at another second than its voice has at Scene time t. asked: what it drew, as [url, seconds].
 * length: seconds the voice's file is long, when that is known.
 */
export function outOfStep(voice, t, asked, fps, length = Infinity) {
  const { from = 0, to = length } = voice
  const second = from + t - voice.start
  if (second < from || second > Math.min(to, length)) return
  const drew = asked.filter(([url]) => bare(decodeURIComponent(new URL(url).pathname)) === bare(voice.file)).map(([, at]) => at)
  // The last picture of a clip holds, and a Scene may show something else while the voice goes on.
  const off = Math.min(...drew.map((at) => Math.abs(at - second)))
  if (drew.length && off > 1 / fps + 1e-6) return `the voice ${voice.file} is not in step: at ${t.toFixed(2)}s the Scene draws second ${drew[0].toFixed(2)} of the clip, and the voice is at second ${second.toFixed(2)}`
}

/**
 * The sounds of a film as they are heard, each with its `start` in Project time. A clip's voice, one with a `scene`, has its
 * start in Scene time: it plays wherever a Strip shows that Scene, the very seconds the picture is of, so no edit of the Strips
 * can part the two. It is silent on a hold, and at another speed unless it is `paced`: then it is a copy of the file at that speed, as high as
 * before, whose times are those of the copy (pace: that speed, of: the file it is a copy of). `soft`: an end where nothing of it goes on takes a moment to come and go. strips: { file, start, play } in the film's order, `play` as
 * playStrip gives it, left out for one that has no Frames. lengthOf: seconds a sound file is long, undefined while not known.
 * entry: the place in `audio` a piece is of. One of KapeCut's soft sounds begins with its beat and then rings out, past a cut too, and is the same at any speed.
 */
export function placedSounds(audio, strips, lengthOf = () => undefined) {
  return audio.flatMap((sound, entry) => {
    if (sound.scene === undefined) return [{ ...sound, entry }]
    const { scene: _, part: __, paced, soft, start, from = 0, to = Infinity, fadeIn, fadeOut, ...rest } = sound
    const end = start + Math.min(to, lengthOf(sound.file) ?? Infinity) - from
    if (isSoftSound(sound))
      return strips.flatMap(({ file, start: at, play }) =>
        isVoiceOf(sound, file) && play?.speed > 0 && start >= play.from - EPS && start < play.end - EPS ? [{ ...rest, entry, start: at + Math.max(0, start - play.from) / play.speed, from, to: from + (end < Infinity ? end : play.end) - start, ...(fadeIn && { fadeIn }), ...(fadeOut && { fadeOut }) }] : [])
    const pieces = strips.flatMap(({ file, start: at, play }) => {
      if (!isVoiceOf(sound, file) || !(play?.speed === 1 || (paced && play?.speed > 0))) return []
      const { speed } = play
      const [a, b] = [Math.max(start, play.from), Math.min(end, play.end)]
      if (b - a < EPS) return []
      const [first, last] = [a - start < EPS, end - b < EPS]
      const piece = { ...rest, entry, start: at + a - play.from, from: from + a - start, to: from + b - start, ...(first && fadeIn && { fadeIn }), ...(last && fadeOut && { fadeOut }) }
      if (speed === 1) return [piece]
      const { points, length } = piece
      return [{
        ...piece, file: pacedFile(sound.file, speed), of: sound.file, pace: speed, start: at + (a - play.from) / speed, from: piece.from / speed, to: piece.to / speed,
        ...(points && { points: points.map((p) => ({ ...p, time: p.time / speed })) }), ...(length !== undefined && { length: length / speed }),
      }]
    })
    if (!soft) return pieces
    const end_ = (p) => p.start + p.to - p.from
    const goesOn = (p, q) => p.pace === q.pace && Math.abs(q.from - p.to) < 1e-4 && Math.abs(q.start - end_(p)) < 1e-4
    return pieces.map((p) => ({ ...p, ...(!pieces.some((q) => goesOn(q, p)) && { fadeIn: Math.max(SOFT, p.fadeIn ?? 0) }), ...(p.to < Infinity && !pieces.some((q) => goesOn(p, q)) && { fadeOut: Math.max(SOFT, p.fadeOut ?? 0) }) }))
  })
}

/**
 * The piece of a sound file `duration` seconds long that plays. from: seconds into the file. len: seconds it plays, 0 when
 * there is nothing to play. fadeIn, fadeOut: as they are heard: two that do not both fit get shorter alike. problem: what is
 * wrong for the user, when the file got shorter than the cut. duration: Infinity when it is not known.
 */
export function playSound(sound, duration) {
  const { file, from = 0, to, fadeIn = 0, fadeOut = 0 } = sound
  const len = Math.max(0, Math.min(to ?? duration, duration) - from)
  const fit = fadeIn + fadeOut > len ? len / (fadeIn + fadeOut) : 1
  const s = (n) => `${n.toFixed(2)}s`
  const but = `but ${file} is only ${s(duration)} long now, so`
  const problem = len < EPS ? `It should start at ${s(from)} of the file, ${but} nothing plays` : to > duration + 0.05 ? `It should play until ${s(to)} of the file, ${but} it ends there` : undefined
  return { from, len: len < EPS ? 0 : len, fadeIn: fadeIn * fit, fadeOut: fadeOut * fit, problem }
}

/**
 * The volume the user set over the piece that plays, before its fades: points { time, gain } in order, time in seconds from its
 * start, a straight line between two. The volume points are at moments of the file, so they stay with what is heard there
 * when the sound is trimmed, slipped or split. Without them it is `volume` all through.
 */
export function volumeLine({ volume = 1, points }, { from, len }) {
  if (!points?.length) return [{ time: 0, gain: volume }]
  const line = points.map((p) => ({ time: p.time - from, gain: p.volume }))
  const inside = line.filter((p) => p.time > EPS && p.time < len - EPS)
  const ends = len > EPS && line.at(-1).time >= len - EPS
  return [{ time: 0, gain: gainAt(line, 0) }, ...inside, ...(ends ? [{ time: len, gain: gainAt(line, len) }] : [])]
}

const STEPS = 8 // straight pieces for a fade over a slope, which is a curve: at most 0.004 off

/**
 * How loud a sound is over the piece that plays: volumeLine with its fades, silent when it is muted. One point: it is as loud
 * all through.
 */
export function gainPoints(sound, play) {
  if (sound.muted) return [{ time: 0, gain: 0 }]
  const line = volumeLine(sound, play)
  const { len, fadeIn } = play
  const fadeOut = len < Infinity ? play.fadeOut : 0
  if (!(fadeIn > 0) && !(fadeOut > 0)) return line
  const fade = (time) => Math.max(0, Math.min(1, fadeIn > 0 ? time / fadeIn : 1, fadeOut > 0 ? (len - time) / fadeOut : 1))
  const times = [0, ...line.map((p) => p.time), ...(fadeIn > 0 ? [fadeIn] : []), ...(fadeOut > 0 ? [len - fadeOut, len] : [])].sort((a, b) => a - b)
  const all = times.flatMap((time, i) => {
    const next = times[i + 1]
    const curved = next - time > EPS && gainAt(line, time) !== gainAt(line, next) && fade((time + next) / 2) < 1
    return curved ? Array.from({ length: STEPS }, (_, n) => time + ((next - time) * n) / STEPS) : [time]
  })
  const kept = []
  for (const time of all) if (!kept.length || time > kept.at(-1).time + EPS) kept.push({ time, gain: gainAt(line, time) * fade(time) })
  return kept
}

/** How loud it is `time` seconds after its start. */
export function gainAt(points, time) {
  const next = points.findIndex((p) => p.time > time)
  if (next < 0) return points.at(-1).gain
  if (next === 0) return points[0].gain
  const [a, b] = [points[next - 1], points[next]]
  return a.gain + ((b.gain - a.gain) * (time - a.time)) / (b.time - a.time)
}
