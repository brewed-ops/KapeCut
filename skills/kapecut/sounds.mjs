// What an entry of project.json's `audio` may say about its cut and its fades, which piece of the file plays, and how loud it
// is at any moment. The Timeline, playback, the Export and check-scenes.mjs all run this file, so what is heard is the same
// everywhere. No imports here. Its types are in src/renderer/viewer/sounds.ts.

const EPS = 1e-6

/** The cut and the fades of an entry, only those it has. key: what a message calls the entry. Throws a message for the user. */
export function readCut(entry, key) {
  const seconds = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const { from, to, fadeIn, fadeOut } = entry
  if (from !== undefined && !seconds(from)) throw new Error(`${key}.from must be seconds into the sound file, 0 or more`)
  if (to !== undefined && !(seconds(to) && to > (from ?? 0))) throw new Error(`${key}.to must be seconds into the sound file, after "from"`)
  if (fadeIn !== undefined && !seconds(fadeIn)) throw new Error(`${key}.fadeIn must be seconds, 0 or more`)
  if (fadeOut !== undefined && !seconds(fadeOut)) throw new Error(`${key}.fadeOut must be seconds, 0 or more`)
  return { ...(from !== undefined && { from }), ...(to !== undefined && { to }), ...(fadeIn !== undefined && { fadeIn }), ...(fadeOut !== undefined && { fadeOut }) }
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
 * How loud a sound is over the piece that plays: points { time, gain } in order, time in seconds from its start, a straight line
 * between two. One point: it is as loud all through.
 */
export function gainPoints({ volume = 1 }, { len, fadeIn, fadeOut }) {
  const points = fadeIn > 0 ? [{ time: 0, gain: 0 }, { time: fadeIn, gain: volume }] : [{ time: 0, gain: volume }]
  if (!(fadeOut > 0) || len === Infinity) return points
  if (len - fadeOut > points.at(-1).time + EPS) points.push({ time: len - fadeOut, gain: volume })
  return [...points, { time: len, gain: 0 }]
}

/** How loud it is `time` seconds after its start. */
export function gainAt(points, time) {
  const next = points.findIndex((p) => p.time > time)
  if (next < 0) return points.at(-1).gain
  if (next === 0) return points[0].gain
  const [a, b] = [points[next - 1], points[next]]
  return a.gain + ((b.gain - a.gain) * (time - a.time)) / (b.time - a.time)
}
