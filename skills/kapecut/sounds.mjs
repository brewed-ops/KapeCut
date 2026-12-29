// What an entry of project.json's `audio` may say about its cut, its fades and its volume over time, which piece of the file
// plays, and how loud it is at any moment. The Timeline, playback, the Export and check-scenes.mjs all run this file, so what is heard is the same
// everywhere. No imports here. Its types are in src/renderer/viewer/sounds.ts.

const EPS = 1e-6

/** The cut, the fades, the volume points, mute and lock of an entry, only those it has. key: what a message calls the entry. Throws a message for the user. */
export function readCut(entry, key) {
  const seconds = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const { from, to, fadeIn, fadeOut, points, muted, locked } = entry
  if (from !== undefined && !seconds(from)) throw new Error(`${key}.from must be seconds into the sound file, 0 or more`)
  if (to !== undefined && !(seconds(to) && to > (from ?? 0))) throw new Error(`${key}.to must be seconds into the sound file, after "from"`)
  if (fadeIn !== undefined && !seconds(fadeIn)) throw new Error(`${key}.fadeIn must be seconds, 0 or more`)
  if (fadeOut !== undefined && !seconds(fadeOut)) throw new Error(`${key}.fadeOut must be seconds, 0 or more`)
  for (const [name, value] of Object.entries({ muted, locked })) if (value !== undefined && typeof value !== 'boolean') throw new Error(`${key}.${name} must be true or false`)
  return {
    ...(from !== undefined && { from }), ...(to !== undefined && { to }), ...(fadeIn !== undefined && { fadeIn }), ...(fadeOut !== undefined && { fadeOut }),
    ...(points !== undefined && readPoints(points, `${key}.points`)), ...(muted && { muted }), ...(locked && { locked }),
  }
}

function readPoints(points, key) {
  if (!Array.isArray(points)) throw new Error(`${key} must be a list of {time, volume}`)
  const list = points.map((p, i) => {
    const { time, volume } = p ?? {}
    if (!Number.isFinite(time) || time < 0) throw new Error(`${key}[${i}].time must be seconds into the sound file, 0 or more`)
    if (i && time <= points[i - 1].time) throw new Error(`${key}[${i}].time must be after the point before it`)
    if (!Number.isFinite(volume) || volume < 0 || volume > 1) throw new Error(`${key}[${i}].volume must be 0 to 1`)
    return { time, volume }
  })
  return list.length ? { points: list } : {}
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
