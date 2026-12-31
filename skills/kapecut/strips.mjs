// What an entry of project.json's `scenes` may say, and which moment of its Scene each Frame of it shows (ADR 0013).
// KapeCut and check-scenes.mjs both run this file, so the final check judges a Strip exactly as KapeCut plays it. It imports
// only effects.mjs beside it. Its types are in src/renderer/viewer/strips.ts; the app asks scene-layout.ts, which places the Strips.
import { checkColour, checkEffects, colours } from './effects.mjs'

const EPS = 1e-6 // f / fps * fps is not always exactly f in floating point

/** Frames in `len` seconds: Frame f is at f / fps, so a fractional length rounds up. The one rule Export and the viewer share. */
export const frameCount = (len, fps) => Math.max(0, Math.ceil(len * fps - EPS))
/** The Frame showing at time t. */
export const frameAt = (t, fps) => Math.floor(t * fps + EPS)

export const MIN_SPEED = 0.25
export const MAX_SPEED = 4
/** The kinds of join, each with what it takes besides its length. */
export const JOINS = {
  fade: [], dip: ['color'], push: ['side'], wipe: ['side'],
  // Those with the shaders of mixer.mjs (ADR 0032).
  slide: ['side'], whip: ['side'], zoom: [], 'zoom-out': [], spin: [], flip: ['side'], blur: [], flash: ['color'], circle: [], doors: [], clock: [], stripes: ['side'], page: ['side'], paper: [], ink: [], burn: [], glitch: [],
}
export const SIDES = ['right', 'left', 'top', 'bottom']
/** All an entry may say. */
export const FIELDS = ['file', 'from', 'to', 'speed', 'hold', 'length', 'off', 'join', 'color', 'effects']

/** Entry `i` of `scenes` as an object. Throws a message for the user that names it. */
export function readStrip(entry, i) {
  const strip = typeof entry === 'string' ? { file: entry } : entry
  if (typeof strip?.file !== 'string' || !strip.file) throw new Error(`project.json: Scene ${i + 1} must be a file name or an object with a "file"`)
  const refuse = (why) => {
    throw new Error(`project.json: Scene ${i + 1} (${strip.file}): ${why}`)
  }
  const seconds = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const { from, to, speed, hold, length, off, join, color, effects } = strip
  const odd = Object.keys(strip).find((k) => !FIELDS.includes(k))
  if (odd) refuse(`"${odd}" is not a setting KapeCut knows`)
  if (from !== undefined && !seconds(from)) refuse('"from" must be seconds, 0 or more')
  if (to !== undefined && !(seconds(to) && to > (from ?? 0))) refuse('"to" must be seconds, after "from"')
  if (speed !== undefined && !(seconds(speed) && speed >= MIN_SPEED && speed <= MAX_SPEED)) refuse(`"speed" must be from ${MIN_SPEED} to ${MAX_SPEED}`)
  if (hold !== undefined) {
    if (!seconds(hold)) refuse('"hold" must be seconds, 0 or more')
    const extra = ['from', 'to', 'speed'].find((k) => strip[k] !== undefined)
    if (extra) refuse(`"hold" shows one moment, so it takes no "${extra}"`)
    if (!(seconds(length) && length > 0)) refuse('"length" must say how many seconds it holds, more than 0')
  } else if (length !== undefined) refuse('"length" goes with "hold" only')
  if (off !== undefined && typeof off !== 'boolean') refuse('"off" must be true or false')
  if (join !== undefined) {
    if (!(join && Object.hasOwn(JOINS, join.kind) && seconds(join.length) && join.length > 0))
      refuse('"join" must be { "kind": "fade", "length": seconds }, with one of these as its kind: ' + Object.keys(JOINS).join(', '))
    const more = Object.keys(join).find((k) => k !== 'kind' && k !== 'length' && !JOINS[join.kind].includes(k))
    if (more) refuse(`"join" of the kind "${join.kind}" takes no "${more}"`)
    if (join.color !== undefined && !/^#[0-9a-f]{6}$/i.test(join.color)) refuse('"join" takes a "color" such as "#000000"')
    if (join.side !== undefined && !SIDES.includes(join.side)) refuse('"join" takes a "side" of "right", "left", "top" or "bottom"')
  }
  if (color !== undefined) checkColour(color, refuse)
  if (effects !== undefined) checkEffects(effects, refuse)
  return strip
}

/** True when a Strip plays its whole Scene as it is. */
const whole = ({ from = 0, to, speed = 1, hold }) => !from && to === undefined && speed === 1 && hold === undefined

/** The entry as it is written to project.json: a plain name when it says nothing more, else the entry itself. */
export const plainEntry = (entry) => (typeof entry === 'object' && whole(entry) && !entry.off && !entry.join && !entry.effects?.length && !colours(entry.color) ? entry.file : entry)

/**
 * How a Strip of a Scene `total` seconds long plays, whether or not it is off. from, end: the Scene time it shows, end not
 * included. speed: Scene seconds per second, 0 when it holds still on `from`. len: seconds in the film. frames: what that
 * takes. toEnd: it runs to its Scene's end. problem: what is wrong for the user, when the Scene got shorter than the Strip.
 */
export function playStrip(strip, total, fps) {
  const { file, from = 0, to, speed = 1, hold, length } = strip
  const last = Math.max(0, frameCount(total, fps) - 1) / fps
  const s = (n) => `${n.toFixed(2)}s`
  const but = `but ${file} is only ${s(total)} long now, so it`
  const still = (at, len, problem) => ({ from: at, end: at, speed: 0, len, frames: Math.max(1, frameCount(len, fps)), toEnd: false, problem })
  if (hold !== undefined) {
    if (hold < total - EPS) return still(hold, length)
    return still(last, length, hold > total + EPS ? `It should hold ${s(hold)}, ${but} holds the last Frame` : undefined)
  }
  const least = whole(strip) ? 0 : 1 // a Scene of no length has no Frames, unless someone edited its Strip
  if (least && from >= total - EPS) return still(last, 1 / fps, `It should start at ${s(from)}, ${but} shows one Frame`)
  const toEnd = to === undefined || to >= total - EPS
  const end = toEnd ? total : to
  const len = (end - from) / speed
  return { from, end, speed, len, frames: Math.max(least, frameCount(len, fps)), toEnd, problem: to > total + EPS ? `It should play until ${s(to)}, ${but} ends there` : undefined }
}

/** The Scene time a playing Strip shows `into` seconds after its start. On a Frame it is exact, however `into` was added up. */
export function momentAt({ from, end, speed, frames }, into, fps) {
  const f = Math.round(into * fps)
  const at = from + (Math.abs(into * fps - f) < EPS ? f / fps : into) * speed
  // Between the last Frame and the cut a playing film would run past the end: the last Frame stays.
  return at < end || !speed ? at : from + (Math.max(0, frames - 1) / fps) * speed
}

/** Seconds from a playing Strip's start to Scene time t, before 0 or past its length when it does not show t. */
export const intoStrip = ({ from, speed }, t) => (speed ? (t - from) / speed : 0)

/** Whether a playing Strip shows Scene time t. */
export function showsMoment(play, t, fps) {
  if (!play.speed) return Math.abs(t - play.from) < EPS
  if (t < play.from - EPS) return false
  return play.toEnd ? frameAt(intoStrip(play, t), fps) < play.frames : t < play.end - EPS
}

/**
 * The Frames a join `length` seconds long has on each side of its cut, between Strips of `out` and `into` Frames. It takes at
 * most half of each, so two joins never meet and a short Strip is still seen by itself. most: the Frames it could have here.
 */
export function joinFrames(length, out, into, fps) {
  const most = 2 * Math.min(Math.floor(out / 2), Math.floor(into / 2))
  const frames = Math.min(frameCount(length, fps), most)
  return { before: Math.floor(frames / 2), after: Math.ceil(frames / 2), most }
}

/** How far a join is `past` seconds after its cut (under 0: before it). Even steps, over 0 on its first Frame and under 1 on its last. */
export function joinProgress({ before, after }, past, fps) {
  const f = Math.round(past * fps)
  return ((Math.abs(past * fps - f) < EPS ? f : past * fps) + before + 1) / (before + after + 1)
}

/**
 * The Scene time a playing Strip shows `into` seconds after its start when a join has it play on past its ends: what was
 * trimmed off there, then its Scene's first or last Frame, held. total: its Scene's length. Inside its ends as momentAt.
 */
export function momentPast({ from, speed }, total, into, fps) {
  const f = Math.round(into * fps)
  const at = from + (Math.abs(into * fps - f) < EPS ? f / fps : into) * speed
  if (!speed || at < 0) return speed ? 0 : from
  return at < total - EPS ? at : from + (Math.max(0, frameCount((total - from) / speed, fps) - 1) / fps) * speed
}
