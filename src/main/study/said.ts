import { CAMERA, KINDS, type CameraWord, type Facts, type Moment, type Part, type Said, type Told } from './shape'

// What the Agent says of a moment, held against what was measured (#117). It never changes a number: those are put in here, from the
// facts. Its text may repeat what somebody wrote in their video, so it is short, one line, and only ever data.

const MAX_LABEL = 40
const MAX_SAYS = 600
const NEAR = 0.075 // seconds a time in words may be off: they are rounded to a tenth

/** why: for the Agent, when it goes back. */
export type Wrong = { part: Part | 'words'; why: string }

const line = (v: unknown, most: number) => {
  if (typeof v !== 'string') return null
  const text = v.slice(0, 20_000).replace(/\p{Cf}/gu, '').replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()
  return text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text
}
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const one = <T extends string>(of: readonly T[], v: unknown) => of.find((x) => x === v)

/** The shape alone, null when it is no description. */
export function asSaid(raw: unknown): Said | null {
  const told = (v: unknown): Told | null => {
    const [label, says] = [line(obj(v).label, MAX_LABEL), line(obj(v).says, MAX_SAYS)]
    return label ? { label, says: says ?? '' } : null
  }
  const { shot, camera, type, layout, light, transition, things, happens } = obj(raw)
  const [s, c, t, move, h] = [told(shot), told(camera), told(type), one(CAMERA, obj(camera).move), line(happens, MAX_SAYS)]
  if (!s || !c || !t || !move || !h) return null
  return {
    shot: s,
    camera: { move, ...c },
    type: t,
    layout: line(layout, MAX_SAYS) ?? '',
    light: line(light, MAX_SAYS) ?? '',
    transition: line(transition, MAX_SAYS) ?? '',
    things: (Array.isArray(things) ? things.slice(0, 50) : []).map(obj).filter((x) => Number.isInteger(x.id)).map((x) => ({ id: x.id as number, is: one(KINDS, x.is) ?? 'other', what: line(x.what, MAX_SAYS) ?? '', does: line(x.does, MAX_SAYS) ?? '' })),
    happens: h,
  }
}

/** The same with each text put through f. */
const each = (s: Said, f: (text: string) => string): Said => {
  const told = <T extends Told>(t: T): T => ({ ...t, label: f(t.label), says: f(t.says) })
  return { shot: told(s.shot), camera: told(s.camera), type: told(s.type), layout: f(s.layout), light: f(s.light), transition: f(s.transition), things: s.things.map((t) => ({ ...t, what: f(t.what), does: f(t.does) })), happens: f(s.happens) }
}

const QUOTE = /"[^"]{2,}"|“[^”]{2,}”|«[^»]{2,}»/g
const TIME = /(\d+(?:\.\d+)?)\s*-?\s*(ms|milliseconds?|s|secs?|seconds?)\b/gi

function camera({ camera: { state, moves, shake } }: Facts, said: CameraWord): string | null {
  if (state === 'unsure') return null
  const real = [...new Set(moves.map((m) => m.way))]
  if (state === 'still') return said === 'still' || said === 'unsure' || (shake && said === 'handheld') ? null : `The camera was measured as still, but camera.move says "${said}". Things may move in the picture while the camera does not.`
  if (real.includes(said) || (shake && said === 'handheld') || (said === 'still' && moves.every((m) => m.small))) return null
  return `The camera was measured: ${real.join(', ')}. camera.move says "${said}".`
}
function transition({ begins: { how } }: Facts, said: string): string | null {
  const soft = /\b(cross-?)?(dissolv|fad)(e|es|ing)\b/i.test(said) && !/\b(no|not|without|never)\b/i.test(said)
  if (soft && !['dissolve', 'fade', 'fade in', 'flash'].includes(how)) return `This moment was measured to begin with: ${how}. transition speaks of a dissolve or fade.`
  if (/\b(hard|straight|plain|clean) cut\b/i.test(said) && ['dissolve', 'fade', 'fade in', 'goes on', 'start'].includes(how)) return `This moment was measured to begin with: ${how}, not with a hard cut.`
  return null
}
/** The first time in words that nothing measured has. */
function time(f: Facts, texts: string[]): string | null {
  const points = [f.from, f.to, ...f.cuts, ...f.camera.moves.flatMap((m) => [m.from, m.to]), ...f.things.flatMap((t) => [t.from, t.from + t.seconds]), ...f.rests.flatMap((r) => [r.from, r.to]), ...(f.hits ?? []).map((h) => h.at)]
  const long = f.begins.seconds
  // A point of the video, one from the start of the moment, or how long from one point to another.
  const known = (v: number) => Math.abs(v - long) <= NEAR || points.some((p) => Math.abs(p - v) <= NEAR || points.some((q) => Math.abs(p - q - v) <= NEAR))
  for (const text of texts)
    for (const [all, n, unit] of text.matchAll(TIME)) if (!known(Number(n) / (/^m/i.test(unit) ? 1000 : 1))) return `"${all}" is no time that was measured here. Leave times out, or take them from the facts.`
  return null
}

/** Holds a description against the facts. said null: it is none. With nothing wrong it can stand. */
export function checkSaid(raw: unknown, facts: Facts): { said: Said | null; wrong: Wrong[] } {
  const said = asSaid(raw)
  if (!said) return { said, wrong: [{ part: 'all', why: 'The file did not have the shape that was asked for, or a text in it was empty.' }] }
  const texts: string[] = []
  each(said, (t) => (texts.push(t), t))
  const quoted = texts.some((t) => t.search(QUOTE) >= 0)
  const found: [Wrong['part'], string | null][] = [
    ['camera', camera(facts, said.camera.move)],
    ['begins', transition(facts, said.transition)],
    ['times', time(facts, texts)],
    ['words', quoted ? 'It repeats words of the video in quotation marks. Say what kind of words they are instead: "headline, two words, heavy".' : null],
  ]
  return { said, wrong: found.flatMap(([part, why]) => (why ? [{ part, why }] : [])) }
}

const upper = (text: string) => text[0].toUpperCase() + text.slice(1)

/** The moment as it stands in the teardown. wrong: what was still wrong when it came the second time. */
export function momentOf(f: Facts, said: Said | null, wrong: Wrong['part'][]): Moment {
  const s = said && each(said, (t) => t.replace(QUOTE, 'the words'))
  const unsure = wrong.filter((p): p is Part => p !== 'words')
  if (s?.camera.move === 'unsure' && !unsure.includes('camera')) unsure.push('camera')
  // What was measured stands over words that say something else.
  const large = [...f.camera.moves].sort((a, b) => Number(a.small) - Number(b.small) || b.to - b.from - (a.to - a.from))[0]
  const move: CameraWord = f.camera.state === 'unsure' ? 'unsure' : (large?.way ?? 'still')
  const told = !s || (wrong.includes('camera') && camera(f, s.camera.move)) ? { move, label: move === 'unsure' ? 'Not clear' : upper(move), says: '' } : s.camera
  const none = { label: '', says: '' }
  const n = f.hits?.length ?? 0
  return {
    n: f.n,
    from: f.from,
    to: f.to,
    shot: s?.shot ?? none,
    camera: { ...told, ...f.camera },
    type: s?.type ?? none,
    layout: s?.layout ?? '',
    light: s?.light ?? '',
    sound: { label: !f.hits ? 'No sound' : n ? `${n} hit${n === 1 ? '' : 's'}` : 'No hits', hits: f.hits ?? [] },
    transition: { ...f.begins, says: wrong.includes('begins') ? '' : (s?.transition ?? '') },
    cuts: f.cuts,
    moves: f.things.map((t) => {
      const words = s?.things.find((x) => x.id === t.id)
      return { ...t, is: words?.is ?? 'other', what: words?.what ?? '', does: words?.does ?? '' }
    }),
    rests: f.rests,
    colors: f.colors,
    happens: s?.happens ?? '',
    unsure,
  }
}
