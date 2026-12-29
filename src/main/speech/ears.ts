import { createRequire } from 'node:module'
import { constants, setPriority } from 'node:os'
import { chunksOf, louder, missedIn, wordsOf, type Piece, type Word } from './words.ts'

// Whisper, run on this computer (#120, ADR 0023). Runs in a process of its own (hear.ts), and in plain Node for the trial.

const RATE = 16_000
export type EarsFiles = { engine: string; model: string; voice: string }

type Heard = { language?: string; segments: { noSpeechProb?: number; avgLogprob?: number; tokens?: { text: string; tDtw: number }[] }[] }
type Engine = {
  WhisperContext: new (o: object) => Promise<{ transcribeData(d: ArrayBuffer, o: object): { promise: Promise<Heard> } }>
  WhisperVadContext: new (o: object) => Promise<{ detectSpeechData(d: ArrayBuffer, o: object): Promise<{ t0: number; t1: number }[]> }>
}
const bytes = (d: Int16Array) => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer

/** gpu: only where it is known to be right (Apple's own chips). */
export async function openEars(files: EarsFiles, o: { gpu: boolean; threads: number }) {
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL) // the rest of the computer goes first
  } catch {}
  const holder = { exports: {} as Engine }
  if (files.engine.endsWith('.cjs')) holder.exports = createRequire(files.engine)(files.engine) // the tests' own
  else process.dlopen(holder, files.engine)
  const { WhisperContext, WhisperVadContext } = holder.exports
  const voice = await new WhisperVadContext({ filePath: files.voice })
  let whisper: Awaited<InstanceType<Engine['WhisperContext']>> | undefined // most of the memory: only once somebody speaks

  /** What is said in these pieces, at most half a minute together. */
  async function listen(sound: Int16Array, pieces: Piece[]): Promise<Word[]> {
    whisper ??= await new WhisperContext({ filePath: files.model, useGpu: o.gpu, useFlashAttn: false, dtwAheadsPreset: 'large-v3-turbo' })
    const from = Math.max(0, pieces[0].from - 0.2)
    const part = sound.subarray(Math.round(from * RATE), Math.round((pieces.at(-1)!.to + 0.3) * RATE))
    // It always works through 30 s, however short the sound: made to look at less (audioCtx) it says things over and over (ADR 0023).
    // The language anew each time: people change it from one sentence to the next.
    const { segments } = await whisper.transcribeData(bytes(part), { language: 'auto', includeTokens: true, suppressNst: true, maxThreads: o.threads }).promise
    const sure = segments.filter((s) => !((s.noSpeechProb ?? 0) > 0.6 && (s.avgLogprob ?? 0) < -0.7) && (s.avgLogprob ?? 0) > -1.2)
    return wordsOf(sure.flatMap((s) => s.tokens ?? []).map((t) => ({ text: t.text, end: from + t.tDtw / 1000 })), pieces)
  }

  /** The words in a sound, 16 kHz, one channel. None: nobody speaks. progress: 0 to 1. */
  return async function hear(recorded: Int16Array, progress: (done: number) => void = () => {}): Promise<Word[]> {
    const sound = louder(recorded)
    const found = await voice.detectSpeechData(bytes(sound), { minSilenceDurationMs: 100, maxSpeechDurationS: 27, speechPadMs: 30 })
    const pieces: Piece[] = found.map(({ t0, t1 }) => ({ from: t0 / 100, to: t1 / 100 }))
    const chunks = chunksOf(pieces)
    const words: Word[] = []
    for (const [i, chunk] of chunks.entries()) {
      const said = await listen(sound, chunk)
      // What it passed over, once more and alone: then it hears which language that is.
      for (const again of missedIn(said, chunk)) said.push(...(await listen(sound, again)))
      for (const w of said.sort((a, b) => a[1] - b[1])) if (w[1] >= (words.at(-1)?.[2] ?? 0) - 0.05) words.push(w)
      progress((i + 1) / chunks.length)
    }
    return words
  }
}
