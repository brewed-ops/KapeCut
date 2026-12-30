// What Whisper heard, as words with times (#120, ADR 0023). Pure. Seconds of the sound file.

/** A word as it is said, from when to when. */
export type Word = [text: string, from: number, to: number]
/** Where somebody speaks. */
export type Piece = { from: number; to: number }

const MOST = 28 // seconds heard at once: Whisper looks at 30
const PAUSE = 5 // a longer silence is not listened to
/**
 * Whisper's time of a token (DTW) is where it ends, some 60 ms early. So a word begins where the token before it ended. Measured on words whose
 * place is known: 100 of 101 within 0.15 s, and 45 of 110 when the token's own time is taken (ADR 0023).
 */
const LATE = 0.06

/** The pieces that are listened to at once. A cut is made in the longest pause that is left. */
export function chunksOf(pieces: Piece[]): Piece[][] {
  const chunks: Piece[][] = []
  let now: Piece[] = []
  const gap = (i: number) => now[i].from - now[i - 1].to
  for (const piece of pieces) {
    if (now.length && piece.from - now.at(-1)!.to > PAUSE) chunks.push(now), (now = [])
    now.push(piece)
    while (now.length > 1 && piece.to - now[0].from > MOST) {
      let at = now.length - 1
      for (let i = at; i > 0 && now[i - 1].to - now[0].from > MOST / 3; i--) if (now[i - 1].to - now[0].from <= MOST && gap(i) > gap(at)) at = i
      chunks.push(now.slice(0, at))
      now = now.slice(at)
    }
  }
  return now.length ? [...chunks, now] : chunks
}

const MISSED = 0.9 // seconds of speech without a word that count
/** Where somebody speaks in these pieces and no word was heard, together where they follow each other: Whisper passes over what is said in another language than the start. */
export function missedIn(words: Word[], pieces: Piece[]): Piece[][] {
  const groups: Piece[][] = []
  let whole = false // the last piece is without any word to its end
  for (const piece of pieces) {
    let at = piece.from
    let open = whole
    whole = false
    const add = (from: number, to: number) => {
      if (to - from < Math.min(MISSED, piece.to - piece.from)) return
      if (open && from === piece.from) groups.at(-1)!.push({ from, to })
      else groups.push([{ from, to }])
      whole = to === piece.to
      open = false
    }
    for (const [, from, to] of words) {
      if (to <= piece.from || from >= piece.to) continue
      add(at, from)
      at = Math.max(at, to)
    }
    if (at < piece.to) (whole = false), add(at, piece.to)
  }
  return groups.filter((g) => g.reduce((sum, p) => sum + p.to - p.from, 0) >= MISSED)
}

/** A voice far from the microphone, as loud as a near one: the detector passes over a quiet one. 16 bits, one channel. */
export function louder(sound: Int16Array): Int16Array {
  const counts = new Uint32Array(32_769)
  for (const v of sound) counts[Math.abs(v)]++
  let most = 32_768
  for (let left = sound.length / 1000; most > 0 && (left -= counts[most]) > 0; ) most-- // but for the loudest thousandth
  const gain = Math.min(40, 16_000 / Math.max(1, most))
  return gain <= 1 ? sound : sound.map((v) => Math.max(-32_768, Math.min(32_767, v * gain)))
}

const round = (t: number) => Math.round(t * 1000) / 1000

/** tokens: as Whisper writes them, a new word with a space before it, each with where it ends. pieces: where somebody speaks. */
export function wordsOf(tokens: { text: string; end: number }[], pieces: Piece[]): Word[] {
  const words: { text: string; from: number; to: number }[] = []
  let before: number | undefined // where the last token ended
  for (const { text, end } of tokens) {
    const to = end + LATE
    if (text.startsWith(' ') || !words.length) words.push({ text: text.trim(), from: startOf(before, to, pieces), to })
    else Object.assign(words.at(-1)!, { text: words.at(-1)!.text + text, to: Math.max(words.at(-1)!.to, to) })
    before = to
  }
  const out: Word[] = []
  for (const { text, from, to } of words) {
    if (!/[\p{L}\p{N}]/u.test(text) || /^[[(♪*]/.test(text)) continue
    const start = Math.max(from, out.at(-1)?.[2] ?? 0)
    out.push([text, round(start), round(Math.max(to, start + 0.05))])
  }
  return out
}

/** before: where the word before it ended. After a pause the word begins with the sound. */
function startOf(before: number | undefined, to: number, pieces: Piece[]) {
  const own = pieces.filter((p) => p.from < to).at(-1) ?? pieces[0]
  if (!own) return before ?? 0
  if (before === undefined) return Math.max(pieces[0].from, Math.min(own.from, to))
  const last = pieces.filter((p) => p.from <= before).at(-1)
  // Said over a short pause: only when little of it can lie before that pause.
  return before < own.from && (!last || last.to - before < 0.3) ? own.from : before
}
