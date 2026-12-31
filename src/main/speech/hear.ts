import type { UtilityProcess } from 'electron'
import { openDetector, openEars, type EarsFiles } from './ears.ts'
import type { Piece, Word } from './words.ts'

// The process that hears (#120), or only finds where somebody speaks (#134): what runs in it may take a gigabyte and all of a processor, and could crash. KapeCut starts it when there is a
// clip to hear and ends it after.

/** only: just where somebody speaks. One process does the one or the other. */
export type ToEars = { only?: 'speech'; files: EarsFiles; gpu: boolean; threads: number; sound: Uint8Array }
export type FromEars = { done: number } | { words: Word[] } | { speech: Piece[] } | { failed: string }

const port = (process as unknown as { parentPort?: { on(name: 'message', cb: (e: { data: ToEars }) => void): void; postMessage: UtilityProcess['postMessage'] } }).parentPort
let ears: ReturnType<typeof openEars> | undefined
let detector: ReturnType<typeof openDetector> | undefined
port?.on('message', async ({ data: { only, files, gpu, threads, sound } }) => {
  const tell = (news: FromEars) => port.postMessage(news)
  try {
    if (only) return tell({ speech: await (await (detector ??= openDetector(files, { gpu, threads })))(new Int16Array(sound.slice().buffer)) })
    const hear = await (ears ??= openEars(files, { gpu, threads }))
    tell({ words: await hear(new Int16Array(sound.slice().buffer), (done) => tell({ done })) })
  } catch (e) {
    tell({ failed: e instanceof Error ? e.message : String(e) })
  }
})
