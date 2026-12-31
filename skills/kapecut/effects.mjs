// The effects and the colour of a Strip, and the effects over a stretch of the film (ADR 0032): what project.json may say of them, and how far
// each one is at a moment. How they look is in mixer.mjs. KapeCut and check-scenes.mjs both run this file. No imports here.
// Types: src/renderer/viewer/effects.ts.

const EPS = 1e-6
const part = (name, of = 0.5) => ({ name, of, least: 0, most: 1 })

/** Flashes a second no effect goes over: more than three can set off a seizure in some people. */
export const MOST_FLASHES = 3
const beats = (of) => ({ name: 'Beats a minute', of, least: 30, most: 170, step: 1 }) // 170 is 2.8 a second

/**
 * Every effect: its name, `amount`, its main slider, and at most two more. side, color: it takes one. grows: it goes one way from its start to
 * its end. moves: it moves the picture, so what is drawn over a Part would not lie on it. flashes: how often a second it can.
 */
export const EFFECTS = {
  'zoom-in': { name: 'Slow zoom in', amount: part('How far', 0.4), more: { x: part('Across'), y: part('Down') }, grows: true, moves: true },
  'zoom-out': { name: 'Slow zoom out', amount: part('How far', 0.4), more: { x: part('Across'), y: part('Down') }, grows: true, moves: true },
  shake: { name: 'Shake', amount: part('Strength', 0.4), more: { speed: part('Speed') }, moves: true },
  punch: { name: 'Beat pulse', amount: part('Strength', 0.4), more: { bpm: beats(120) }, moves: true },
  blur: { name: 'Blur', amount: part('Strength', 0.4) },
  backdrop: { name: 'Blurred background', amount: part('Room around', 0.35), more: { blur: part('Blur', 0.6), round: part('Corners', 0.2) }, moves: true },
  frame: { name: 'Picture frame', amount: part('Width', 0.35), more: { round: part('Corners', 0.2) }, color: '#f4ecd8', moves: true },
  hide: { name: 'Hide an area', amount: part('Size', 0.4), more: { x: part('Across'), y: part('Down', 0.35) } },
  spotlight: { name: 'Spotlight', amount: part('Size', 0.5), more: { x: part('Across'), y: part('Down') } },
  mirror: { name: 'Mirror', amount: part('Where', 0.5), side: true, moves: true },
  vignette: { name: 'Dark edges', amount: part('Strength'), more: { size: part('Size') } },
  sharpen: { name: 'Sharpen', amount: part('Strength', 0.4) },
  glow: { name: 'Soft glow', amount: part('Strength', 0.4) },
  leak: { name: 'Light leak', amount: part('Strength', 0.6), more: { speed: part('Speed', 0.4), hue: part('Colour', 0.2) } },
  grain: { name: 'Film grain', amount: part('Strength', 0.4), more: { size: part('Size', 0.3) } },
  film: { name: 'Old film', amount: part('Age', 0.6), more: { dirt: part('Dirt'), brown: part('Brown', 0.6) } },
  tape: { name: 'Old tape', amount: part('Wear'), more: { lines: part('Lines') } },
  glitch: { name: 'Glitch', amount: part('Strength'), more: { often: part('How often') } },
  split: { name: 'Colour split', amount: part('Strength', 0.4), more: { turn: part('Direction', 0) } },
  pixel: { name: 'Pixels', amount: part('Size', 0.3) },
  posterize: { name: 'Few colours', amount: part('Strength') },
  flash: { name: 'Flash on the beat', amount: part('Strength'), more: { bpm: beats(120) }, flashes: ({ bpm = 120 }) => bpm / 60 },
}
/** At most so many over one picture: each costs time to draw. */
export const MOST_EFFECTS = 8

/** The sliders of a Strip's colour. least: -1 where it goes both ways. */
export const COLOURS = {
  exposure: { name: 'Exposure', least: -1 },
  contrast: { name: 'Contrast', least: -1 },
  saturation: { name: 'Saturation', least: -1 },
  warmth: { name: 'Warmth', least: -1 },
  tint: { name: 'Tint', least: -1 },
  highlights: { name: 'Highlights', least: -1 },
  shadows: { name: 'Shadows', least: -1 },
  fade: { name: 'Fade', least: 0 },
}
/** The looks, by the name in the file. */
export const LOOKS = {
  clear: 'Clean and bright', 'warm-day': 'Warm day', golden: 'Golden hour', tasty: 'Tasty', cool: 'Cool and clear', soft: 'Soft', 'soft-film': 'Soft film', faded: 'Faded film',
  teal: 'Teal and orange', night: 'Night city', moody: 'Dark and moody', punch: 'Strong', mono: 'Black and white', silver: 'Hard black and white',
}
/** How much of a look when nothing says. */
export const LOOK_STRENGTH = 0.7

const isNumber = (n) => typeof n === 'number' && Number.isFinite(n)
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const HEX = /^#[0-9a-f]{6}$/i
const SIDES = ['right', 'left', 'top', 'bottom']

/** Checks a list of effects. refuse: throws the reason. times: the names of its start and end; needed: it must have both. */
export function checkEffects(list, refuse, [start, end] = ['from', 'to'], needed = false) {
  if (!Array.isArray(list)) refuse('"effects" must be a list')
  if (!needed && list.length > MOST_EFFECTS) refuse(`"effects" takes at most ${MOST_EFFECTS}`)
  for (const effect of list) {
    if (!isObject(effect) || !Object.hasOwn(EFFECTS, effect.kind)) refuse(`"effects" must each have a "kind": ${Object.keys(EFFECTS).join(', ')}`)
    const { amount, more = {}, side, color } = EFFECTS[effect.kind]
    const sliders = { amount, ...more }
    for (const [key, value] of Object.entries(effect)) {
      if (key === 'kind') continue
      if (needed && key === 'id') { if (typeof value !== 'string' || !value.trim()) refuse('"id" must be non-empty text') }
      else if (key === start || key === end) { if (!isNumber(value) || (needed && value < 0)) refuse(`"${key}" of the effect "${effect.kind}" must be seconds`) }
      else if (Object.hasOwn(sliders, key)) { if (!isNumber(value) || value < sliders[key].least || value > sliders[key].most) refuse(`"${key}" of the effect "${effect.kind}" must be from ${sliders[key].least} to ${sliders[key].most}`) }
      else if (key === 'side' && side) { if (!SIDES.includes(value)) refuse(`"side" of the effect "${effect.kind}" must be "right", "left", "top" or "bottom"`) }
      else if (key === 'color' && color) { if (!HEX.test(value)) refuse(`"color" of the effect "${effect.kind}" must be such as "#f4ecd8"`) }
      else refuse(`the effect "${effect.kind}" takes no "${key}"`)
    }
    if (needed && !(isNumber(effect[start]) && isNumber(effect[end]))) refuse(`the effect "${effect.kind}" needs a "${start}" and an "${end}"`)
    if (isNumber(effect[start]) && isNumber(effect[end]) && effect[end] <= effect[start]) refuse(`"${end}" of the effect "${effect.kind}" must be after its "${start}"`)
  }
  return list
}

/** Checks a Strip's colour. */
export function checkColour(color, refuse) {
  if (!isObject(color)) refuse('"color" must be an object such as { "look": "warm-day" }')
  for (const [key, value] of Object.entries(color)) {
    if (key === 'look') { if (!Object.hasOwn(LOOKS, value)) refuse(`"look" must be one of ${Object.keys(LOOKS).join(', ')}`) }
    else if (key === 'strength') { if (!isNumber(value) || value < 0 || value > 1) refuse('"strength" of a look must be from 0 to 1') }
    else if (!Object.hasOwn(COLOURS, key)) refuse(`"color" takes no "${key}"`)
    else if (!isNumber(value) || value < COLOURS[key].least || value > 1) refuse(`"${key}" of "color" must be from ${COLOURS[key].least} to 1`)
  }
  return color
}

/** Whether a colour changes anything. */
export const colours = (color) => !!color && (Object.keys(COLOURS).some((k) => color[k]) || (!!color.look && (color.strength ?? LOOK_STRENGTH) > 0))

const SIZED = ['mirror', 'hide', 'spotlight'] // whose main slider is a place or a size, so nothing is not none of it
const RAMP = 0.15 // s: one that starts or ends inside the picture comes and goes softly

/**
 * The effects that show at a moment, in order, each with all its values and: at, seconds since it started; pr, how far one that `grows` is from its
 * start (0) to its end (1); on, how much of it there is. clock: now, start, end: the moment and what the picture plays, in its own time; speed: that time per
 * second, 0 on a hold, whose time is seconds into it. times: the names of an effect's own start and end.
 */
export function placeEffects(list, { now, start, end, speed }, [first, last] = ['from', 'to']) {
  const rate = speed || 1
  return (list ?? []).flatMap((effect) => {
    const { amount, more = {}, side, color, grows } = EFFECTS[effect.kind]
    const [from, to] = [effect[first] ?? start, effect[last] ?? end]
    // One that begins with the picture is there before it too, as at a join; the same at its end.
    const [comes, goes] = [from > start + EPS, to < end - EPS]
    let [on, at] = [1, (now - from) / rate]
    const long = Math.max(EPS, (to - from) / rate)
    if (grows) at = goes && now >= to ? long : Math.max(at, comes ? 0 : -Infinity) // it stays where it got to, also when all of it was trimmed off
    else {
      if ((comes && now < from - EPS) || (goes && now >= to - EPS)) return []
      const ramp = Math.min(RAMP, long / 3)
      if (comes) on = Math.min(on, (at + 1 / 60) / ramp)
      if (goes) on = Math.min(on, (long - at) / ramp)
    }
    const has = Object.fromEntries(Object.entries({ amount, ...more }).map(([key, { of }]) => [key, effect[key] ?? of]))
    if (!has.amount && !SIZED.includes(effect.kind)) return []
    return [{ kind: effect.kind, ...has, ...(side && { side: effect.side ?? 'right' }), ...(color && { color: effect.color ?? color }), at, pr: grows ? at / long : 0, on: Math.max(0, on) }]
  })
}

/**
 * The effects of a Strip that was split, for each half, so that together they show what it did: `play` is how the whole one plays, into where it was
 * cut, both in its own time. Only one cut in the very moment it comes in or goes loses that softness. A hold counts its time from its start, so what the second half has moves back by `into`.
 * One that lies past an end the Strip was trimmed to is written as it was: it would end before it starts.
 */
export function splitEffects(list, { from, end, speed, len }, into) {
  if (!list) return [undefined, undefined]
  const back = speed ? 0 : into
  if (!speed) [from, end] = [0, len]
  return [
    list.map((e) => (e.to === undefined && EFFECTS[e.kind].grows && (e.from ?? from) < end ? { ...e, to: end } : e)),
    list.map((e) => ({ ...e, ...((e.to ?? Infinity) > (e.from ?? from) && { from: (e.from ?? from) - back }), ...(e.to !== undefined && { to: e.to - back }) })),
  ]
}

const STANDS = 1e6 // s: one that `grows` goes so slowly then that it stands still
/** The effects of a hold put in at the moment `now` of a Strip that plays as `play`: each as it is then. What moves by itself goes on from there, what grows waits. */
export function heldEffects(list, { from, end, speed }, now) {
  return list?.flatMap((e) => placeEffects([e], { now, start: from, end, speed }).map(({ at, pr, on, amount }) => {
    const { from: _, to: __, ...rest } = e
    if (EFFECTS[e.kind].grows) return { ...rest, from: -pr * STANDS, to: (1 - pr) * STANDS }
    return { ...rest, ...(at > EPS && { from: -at }), ...(on < 1 && !SIZED.includes(e.kind) && { amount: amount * on }) }
  }))
}

/** When an effect that plays from `start` to `end` flashes, in the same seconds. */
export function flashTimes(effect, start, end) {
  const rate = (effect.amount ?? 1) > 0 ? EFFECTS[effect.kind].flashes?.(effect) : undefined
  return rate ? Array.from({ length: Math.max(0, Math.ceil((end - start) * rate - EPS)) }, (_, i) => start + i / rate) : []
}
/** From when on there are more flashes within one second than MOST_FLASHES, as two effects or a join can together. undefined: never. */
export function tooManyFlashes(times) {
  const all = [...times].sort((a, b) => a - b)
  return all.find((t, i) => all[i + MOST_FLASHES] - t < 1 - EPS)
}
