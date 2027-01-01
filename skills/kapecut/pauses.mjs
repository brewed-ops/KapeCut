// Which moments of a clip's voice are a pause to cut (#134, ADR 0040). KapeCut and an Agent both run this file. No imports here.
// Its types are in src/renderer/pauses/pauses.ts.

/** How long a pause must be, and how much of it stays on either side of the speech, in seconds, for each of the three steps (ADR 0040). */
export const TIGHTNESS = { relaxed: { shortest: 1.2, stays: 0.4 }, normal: { shortest: 0.8, stays: 0.2 }, tight: { shortest: 0.65, stays: 0.12 } }

const LEAST = 0.1 // seconds that stay beside a word, whatever is asked for
const EDGE = 0.1 // the detector begins a word up to 0.06 s late and ends it as early, a quiet one or one in noise more (ADR 0040)
const TALKS = { seconds: 1, share: 0.2 } // less speech than this: the clip is not of somebody who talks, and what lies between is no pause
const GAIN = 0.2 // seconds a cut takes out at least: less is a jump of the picture that nobody hears a gain from

export const WHY = {
  nobody: 'Nobody speaks in this clip, so there are no pauses to cut.',
  little: 'There is too little speech in this clip to tell a pause from the rest.',
  close: 'There is no pause in this clip that is long enough to cut.',
}

/** Where somebody speaks: what the detector heard and what the words say, for what it missed. In no order. */
export const spokenIn = ({ speech, words = [] }) => [...speech, ...words.map(([, from, to]) => ({ from, to }))]

/**
 * speech: [{ from, to }] where the detector hears somebody. words: [[text, from, to]] as in .kapecut/words.json, for what it missed. length: of the
 * clip. All in seconds of the clip. Gives { pauses: [{ from, to }] } to cut out, in order, with `why` (a key of WHY) when there is none.
 */
export function findPauses({ speech, words, length, shortest = TIGHTNESS.normal.shortest, stays = TIGHTNESS.normal.stays }) {
  const said = spokenIn({ speech, words }).sort((a, b) => a.from - b.from)
  if (!said.length) return { pauses: [], why: 'nobody' }
  const quiet = []
  let [end, silent] = [0, 0]
  for (const { from, to } of [...said, { from: length, to: length }]) {
    if (from > end) quiet.push({ from: end, to: from }), (silent += from - end)
    end = Math.max(end, to)
  }
  const spoken = length - silent
  if (spoken < TALKS.seconds || spoken < TALKS.share * length) return { pauses: [], why: 'little' }
  const beside = Math.max(LEAST, stays) + EDGE
  const pauses = quiet
    .filter(({ from, to }) => to - from >= shortest - 1e-6)
    .map(({ from, to }) => ({ from: from > 0 ? from + beside : 0, to: to < length ? to - beside : length }))
    .filter(({ from, to }) => to - from >= GAIN - 1e-6)
  return pauses.length ? { pauses } : { pauses, why: 'close' }
}
